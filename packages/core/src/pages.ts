/** A page found on the web, as the model got to read it. */
export interface Page {
  /** How a document refers to it: cite(5200, 3) or [^3]. */
  n: number
  url: string
  title: string
  /** What people know the website as. */
  site?: string
  /** When it was published, where that is known: 2026-10-28. */
  date?: string
  /** What was read of it. Numbers taken from it are looked up here. Without it nothing can be checked. */
  text?: string
}

export type FoundPage = Omit<Page, 'n'>

/** Where to look things up. Any search service will do. */
export interface Search {
  find(query: string, signal: AbortSignal): Promise<FoundPage[]>
  /** The page itself, for when what was found of it is not enough. */
  open?(url: string, signal: AbortSignal): Promise<string>
}

/** Every number in a text. 5,200 and 5，200 and ５２００ are the same one. */
export function numbersIn(text: string): Set<number> {
  const plain = text.replace(/[０-９．，]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
  return new Set(
    (plain.match(/\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?/g) ?? []).map((n) => Number(n.replaceAll(',', ''))),
  )
}

/** Years and quarters are said in many ways: "this year" on the page is 2026 here. */
const YEAR = '(?:19|20)\\d\\d\\b'
const MONTH = '(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?'
const WHEN = new RegExp(
  [
    '(?:19|20)\\d\\d(?=\\s*(?:年|[-–~至到]\\s*(?:19|20)\\d\\d))',
    '[1-4](?=\\s*季度)',
    `\\bQ[1-4]\\b(?:\\s+${YEAR})?`,
    `\\b(?:in|since|until|during|early|late|mid|year|spring|summer|autumn|fall|winter)[\\s-]+${YEAR}`,
    `\\b(?:quarter|half|end|start|beginning) of ${YEAR}`,
    `\\bfrom ${YEAR} to ${YEAR}`,
    `\\b${MONTH}\\s+(?:\\d{1,2}(?:st|nd|rd|th)?,?\\s+)?${YEAR}`,
    `\\b\\d{1,2}\\s+${MONTH}(?:\\s+${YEAR})?`,
  ].join('|'),
  'gi',
)
/** Numbers in what someone says, without those that only say when. */
export const claimsIn = (said: string) => numbersIn(said.replace(WHEN, ' '))

/** Small numbers are often written as words: three areas on the page, 3 areas here. */
const SPOKEN = '零|一|[二两]|三|四|五|六|七|八|九|十'.split('|')
const SPELLED = 'zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve'.split('|')
const known = new WeakMap<Page, Set<number>>()

export function has(page: Page, n: number): boolean {
  if (page.text === undefined) return true // nobody can tell
  const text = `${page.title}\n${page.date ?? ''}\n${page.text}`
  let there = known.get(page)
  if (!there) known.set(page, (there = numbersIn(text)))
  return there.has(n) || (n in SPELLED && new RegExp(`${SPOKEN[n] ?? '$^'}|\\b${SPELLED[n]}\\b`, 'i').test(text))
}

/** Why the pages do not back up what is said to be from page n. Null when they do. */
export function unfounded(pages: Page[], n: number, said: string): string | null {
  const page = pages.find((p) => p.n === n)
  if (!page) return `There is no page ${n}`
  for (const number of claimsIn(said))
    if (!has(page, number)) return `Page [${n}] does not say ${number}${whereElse(pages, number)}`
  return null
}

/** The way out, where there is one. */
export function whereElse(pages: Page[], number: number): string {
  const there = pages.filter((p) => p.text !== undefined && has(p, number)).slice(0, 3)
  return there.length ? `. ${number} is on ${there.map((p) => `[${p.n}]`).join(', ')}` : ''
}

/** [^3] in a text. */
export const MARK = /\s*\[\^(\d{1,4})\]/g

/** What a reference vouches for: the sentence it ends, or what came after the reference before it. */
export function sentenceBefore(text: string, at: number): string {
  const said = text.slice(0, at).replace(/[。！？；.!?;\s]+$/, '')
  return said
    .slice(Math.max(...['。', '！', '？', '；', ']'].map((end) => said.lastIndexOf(end)), said.lastIndexOf('. ')) + 1)
    .trim()
}

/** Pages the way the model reads them. */
export function pagesForModel(pages: Page[], longest = 1200): string {
  return pages
    .map(
      (p) =>
        `[${p.n}] ${p.title}\n${[p.site, p.date, p.url].filter(Boolean).join(', ')}\n${(p.text ?? '').trim().slice(0, longest)}`,
    )
    .join('\n\n')
}
