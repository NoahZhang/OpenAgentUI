import { type FoundPage, type Page, pagesForModel, type Search } from './pages.ts'
import type { Json } from './types.ts'
import { wordsIn } from './words/index.ts'

/** Something the model may call before it writes. */
export interface Tool {
  name: string
  /** For the model: what it does and when to use it. */
  description: string
  /** What it takes, as JSON Schema. */
  input: { type: 'object'; properties: Record<string, Json>; required?: string[] }
  /** What it is doing, for the people who wait. */
  say?: (input: any) => string | undefined
  /** What the model gets to read. */
  run(input: any, signal: AbortSignal): Promise<string>
}

/**
 * Does what a model asked for. For writers: hand the result back as it is. A call that
 * makes no sense gets an answer as well, so the model can do better.
 */
export async function runTool(tools: Tool[], name: string, input: unknown, signal: AbortSignal): Promise<string> {
  const tool = tools.find((t) => t.name === name)
  if (!tool) return `There is no tool called ${name}`
  let given = input
  if (typeof input === 'string') {
    try {
      given = JSON.parse(input || '{}')
    } catch {
      return 'The arguments are not complete JSON. Call it again.'
    }
  }
  if (typeof given !== 'object' || given === null) given = {}
  const missing = tool.input.required?.filter(
    (k) => (given as Record<string, unknown>)[k] === undefined || (given as Record<string, unknown>)[k] === '',
  )
  return missing?.length ? `Missing: ${missing.join(', ')}` : tool.run(given, signal)
}

/** Pages read so far, numbered. A page keeps its number, so what already refers to it stays right. */
export class Shelf {
  pages: Page[]
  private next: number
  constructor(pages: Page[]) {
    this.pages = [...pages]
    this.next = Math.max(0, ...pages.map((p) => p.n)) + 1
  }

  add(found: FoundPage[]): Page[] {
    const out: Page[] = []
    for (const f of found) {
      const host = /^https?:\/\/([^/?#\s]+)/.exec(f.url)?.[1]
      if (!host || out.some((p) => p.url === f.url)) continue
      const old = this.pages.find((p) => p.url === f.url)
      // Found again with other words: keep all that was read of it.
      if (old)
        out.push({
          ...old,
          text: old.text?.includes(f.text ?? '') ? old.text : [old.text, f.text].filter(Boolean).join('\n'),
        })
      else out.push({ ...f, title: f.title.trim() || host, site: f.site || host.replace(/^www\./, ''), n: this.next++ })
    }
    this.pages = [...this.pages.filter((p) => !out.some((o) => o.n === p.n)), ...out].sort((a, b) => a.n - b.n)
    return out
  }
}

const brief = (s: unknown) => (String(s).length > 30 ? `${String(s).slice(0, 30)}…` : String(s))

/** Search, and opening what was found. Nothing else can be opened: an address could carry something out. */
export function webTools(search: Search, shelf: Shelf, changed: () => void, language = 'en'): Tool[] {
  const { talk, prompt } = wordsIn(language)
  const say = prompt.tools
  const tools: Tool[] = [
    {
      name: 'web_search',
      description: say.search,
      input: {
        type: 'object',
        properties: { query: { type: 'string', description: say.query } },
        required: ['query'],
      },
      say: ({ query }) => talk.searching(brief(query)),
      async run({ query }, signal) {
        const pages = shelf.add(await search.find(String(query), signal))
        changed()
        return pages.length ? `${say.notice}\n\n${pagesForModel(pages)}` : say.nothing
      },
    },
  ]
  if (search.open)
    tools.push({
      name: 'open_page',
      description: say.open,
      input: {
        type: 'object',
        properties: { page: { type: 'integer', description: say.page } },
        required: ['page'],
      },
      say: ({ page }) => talk.opening(brief(shelf.pages.find((p) => p.n === Number(page))?.title ?? page)),
      async run({ page }, signal) {
        const there = shelf.pages.find((p) => p.n === Number(page))
        if (!there) return say.noPage.replace('{page}', () => String(page))
        const text = (await search.open!(there.url, signal)).slice(0, 8000)
        shelf.add([{ url: there.url, title: there.title, text }])
        changed()
        return `${say.notice}\n\n[${there.n}] ${there.title}\n${text}`
      },
    })
  return tools
}
