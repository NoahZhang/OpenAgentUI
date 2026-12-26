import type { Catalog, FieldSpec } from './catalog.ts'
import type { Page } from './pages.ts'
import { ROOT } from './types.ts'
import { type PromptWords, wordsIn } from './words/index.ts'

/**
 * screen - one interface that every request changes or replaces, such as a big screen or a dashboard
 * chat   - a thread of answers, mostly text, with an interface where it helps
 */
export type Mode = 'screen' | 'chat'

export interface PromptOptions {
  catalog: Catalog
  mode?: Mode
  /** What this app is and who uses it, in your own words. */
  purpose?: string
  /** Rules of this app, added to the general ones. */
  rules?: string[]
  /** Worked examples teach the format better than any description. */
  examples?: { ask: string; answer: string }[]
  /** Said before the examples, e.g. that they use other data than what is listed above. */
  examplesNote?: string
}

/** The system prompt. Made from the catalog, so it cannot drift from what the runtime accepts. */
export function systemPrompt(o: PromptOptions): string {
  const { catalog, mode = 'screen' } = o
  const say = wordsIn(catalog.language).prompt
  const parts = [
    [say.opening[mode], o.purpose].filter(Boolean).join('\n'),
    say.format,
    ...(catalog.drawings ? [say.drawing] : []),
    ...(catalog.frames ? [say.frames] : []),
    // On a screen the request itself says this, together with what is there.
    ...(mode === 'chat' ? [say.changes] : []),
    `${say.sections.rules}\n${[...say.rules[mode], ...(o.rules ?? [])].map((r, i) => `${i + 1}. ${r}`).join('\n')}`,
    `${say.sections.components}\n\n${[...catalog.components.values()]
      .filter((c) => !c.internal)
      .map((c) => describeComponent(c, say))
      .join('\n')}`,
  ]
  if (catalog.sources.size) {
    const list = [...catalog.sources].map(([name, s]) => {
      const lines = [`- ${name}: ${s.desc}`, `  ${say.row}: ${describeFields(s.fields, say)}`]
      if (s.params) lines.push(`  ${say.params}: { ${s.params} }`)
      return lines.join('\n')
    })
    parts.push(`${say.sections.sources}\n\n${list.join('\n')}`)
  }
  if (catalog.actions.size) {
    const list = [...catalog.actions].map(
      ([name, a]) => `- ${name}: ${a.desc}${a.params ? ` ${say.params}: { ${a.params} }` : ''}`,
    )
    parts.push(`${say.sections.actions}\n\n${list.join('\n')}`)
  }
  if (o.examples?.length) {
    const list = o.examples.map((e) => `${say.ask}: ${e.ask}\n\n${e.answer.trim()}`).join('\n\n---\n\n')
    parts.push([say.sections.examples, o.examplesNote, list].filter(Boolean).join('\n\n'))
  }
  return parts.join('\n\n')
}

function describeFields(fields: Record<string, FieldSpec<string>>, say: PromptWords): string {
  return Object.entries(fields)
    .map(([name, f]) => {
      const type = f.values ? f.values.map((v) => `'${v}'`).join(' | ') : f.type
      const note = [f.label, f.unit && `${say.unit} ${f.unit}`].filter(Boolean).join(', ')
      return `${name}: ${type}${note ? ` (${note})` : ''}`
    })
    .join('; ')
}

interface Described {
  name: string
  props?: string
  desc: string
  children: string
  only?: string[]
  parents?: string[]
  example?: string
}

function describeComponent(c: Described, say: PromptWords): string {
  const props = (c.props ?? '').replace(/\s+/g, ' ').trim()
  return [
    `- <${c.name}>${props ? ` { ${props} }` : ''}`,
    `  ${[c.desc, insideOf(c, say), placeOf(c, say)].filter(Boolean).join(' ')}`,
    ...(c.example ? [`  ${say.example}: ${c.example}`] : []),
  ].join('\n')
}

const tags = (names: string[]) => names.map((name) => `<${name}>`).join(', ')

/** What goes between its tags. */
function insideOf({ only, children }: Described, say: PromptWords): string {
  if (only) return fill(say.only, { names: tags(only) })
  return children === 'none' ? '' : children === 'inline' ? say.inline : say.flow
}

/** Where it has to stand itself, when that matters. */
function placeOf({ parents }: Described, say: PromptWords): string {
  if (!parents) return ''
  const others = parents.filter((name) => name !== ROOT)
  if (others.length === 0) return say.top
  return fill(others.length < parents.length ? say.topOrWithin : say.within, { names: tags(others) })
}

/** The instructions for one answer. The first part never changes, so that model services can cache it. */
export function withWeb(system: string, language: string, o: { search: boolean; pages: boolean }): string {
  const say = wordsIn(language).prompt
  return [system, ...(o.search ? [say.searching] : []), ...(o.search || o.pages ? [say.citing] : [])].join('\n\n')
}

export interface RequestContext {
  language?: string
  /** What people have set in the interface, by variable. */
  state?: Record<string, unknown>
  /** Web pages the interface quotes. */
  pages?: Page[]
}

const fill = (text: string, values: Record<string, unknown>) =>
  text.replace(/\{(\w+)\}/g, (all, name: string) => (name in values ? String(values[name]) : all))
const titles = (pages: Page[]) => pages.map((p) => `[${p.n}] ${p.title}`).join('\n')

function around({ state, pages = [] }: RequestContext, say: PromptWords): string[] {
  return [
    ...(state && Object.keys(state).length ? [fill(say.state, { state: JSON.stringify(state) })] : []),
    ...(pages.length ? [fill(say.cited, { pages: titles(pages) })] : []),
  ]
}

/** On a screen: the user turn for changing the interface that is there. */
export function editRequest(source: string, ask: string, context: RequestContext = {}): string {
  const say = wordsIn(context.language ?? 'en').prompt
  const parts = [
    say.current,
    source.trim(),
    ...around(context, say),
    fill(say.request, { ask }),
    say.changes,
    say.orNew,
  ]
  return parts.join('\n\n')
}

/** In a chat: the question, with what has been set in the last answer. */
export function nextQuestion(ask: string, context: RequestContext = {}): string {
  return [...around(context, wordsIn(context.language ?? 'en').prompt), ask].join('\n\n')
}

/** What people search for is often about "today", which the model does not know by itself. */
export function withDate(turn: string, language: string, date = new Date()): string {
  const day = date.toLocaleDateString(language, { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' })
  return `${fill(wordsIn(language).prompt.today, { date: day })}\n\n${turn}`
}

/** The user turn that asks for a repair, with what went wrong. */
export function repairRequest(problems: string[], pages: Page[] = [], language = 'en'): string {
  const say = wordsIn(language).prompt
  const text = (p: Page) => `[${p.n}] ${p.title}\n${(p.text ?? '').trim().slice(0, 1500)}`
  return [
    `${say.problems}\n${problems.map((p) => `- ${p}`).join('\n')}`,
    ...(pages.length ? [say.pages, ...pages.map(text)] : []),
    [say.fix, ...(pages.length ? [say.drop] : [])].join(' '),
  ].join('\n\n')
}
