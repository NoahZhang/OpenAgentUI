import { type FoundPage, type Search, WriterError } from '@openagentui/core'
import { post, type Trouble } from './http.ts'
import { serviceWords } from './words.ts'

export interface DeepSeekSearchOptions {
  /** The same key that writes. Reads DEEPSEEK_API_KEY from the environment unless you pass your own. */
  key?: string
  /** Pages per search. The price is the same for any number, but the model has to read them. */
  count?: number
  /** Another address, such as a gateway of your company. */
  baseURL?: string
  /** Of the messages people get when something goes wrong. "en" by default. */
  language?: string
}

const PATIENCE = 20_000

/**
 * Web search by DeepSeek, for any model. Billed per search, apart from the model. It returns
 * what is on the pages, so that every number taken from there can be checked.
 */
export function deepseekSearch(options: DeepSeekSearchOptions = {}): Search {
  const base = (options.baseURL ?? 'https://api.deepseek.com').replace(/\/+$/, '').replace(/\/v1$/, '')
  const words = serviceWords(options.language)
  const trouble: Trouble = { ...words.search, balance: words.balance('DeepSeek') }
  const ask = async (path: string, body: object, signal: AbortSignal, trouble: Trouble): Promise<any> => {
    try {
      const response = await post(`${base}/v1/tools/${path}`, {
        key: options.key ?? process.env.DEEPSEEK_API_KEY,
        body,
        trouble,
        signal: AbortSignal.any([signal, AbortSignal.timeout(PATIENCE)]),
      })
      return await response.json()
    } catch (err) {
      throw signal.aborted || err instanceof WriterError ? err : new WriterError(trouble.busy, { cause: err }) // took too long
    }
  }
  return {
    async find(query, signal) {
      const { results } = await ask('search', { query, count: options.count ?? 8 }, signal, trouble)
      return (results as Result[]).map((r): FoundPage => {
        const date = r.date ? new Date(r.date) : null
        return {
          url: r.url,
          title: r.title,
          ...(r.site_name ? { site: r.site_name } : {}),
          ...(date && !Number.isNaN(date.getTime()) ? { date: date.toLocaleDateString('sv-SE') } : {}), // 2026-10-28, where the server is
          text: r.summary.includes(r.snippet) ? r.summary : `${r.snippet}\n${r.summary}`,
        }
      })
    },
    async open(url, signal) {
      // Sites may refuse, and some pages hold no text. That is about the page, not about the key.
      const { closed } = words.search
      const { content } = await ask('fetch', { url }, signal, { ...trouble, key: closed, request: closed })
      return String(content)
    },
  }
}

interface Result {
  title: string
  url: string
  /** 100 to 200 characters, made for people. */
  snippet: string
  /** 600 to 800 characters, made for models. */
  summary: string
  site_name: string | null
  date: string | null
}
