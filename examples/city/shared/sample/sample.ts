import { nearest } from '@openagentui/core'
import type { ObjectQuery, Ontology } from '../ontology.ts'

/** Every text of a sample comes as [English, Chinese]. */
export type Both = [en: string, zh: string]

/** Made-up data, the way an ontology platform would hand it over. */
export interface Sample {
  ontology: Ontology
  /** `at` is how many seconds it has been going on, for a sample in which something happens. */
  query(type: string, q?: ObjectQuery, at?: number): Record<string, unknown>[]
}
type Rows = Record<string, Record<string, unknown>[]>

/** `make` gets to know the language, and the way to say things in it. Everything is made once for each language. */
export function sampleOf(
  make: (language: string, say: (text: Both) => string) => { ontology: Ontology; rows: Rows | ((at: number) => Rows) },
): (language: string) => Sample {
  const made = new Map<string, Sample>()
  return (language) => {
    const code = nearest(['en', 'zh-CN'], language)!
    let sample = made.get(code)
    if (!sample) {
      const { ontology, rows } = make(code, ([en, zh]) => (code === 'en' ? en : zh))
      const now = (at: number) => (typeof rows === 'function' ? rows(at) : rows)
      made.set(code, (sample = { ontology, query: (type, q, at = 0) => find(now(at)[type], type, q, code) }))
    }
    return sample
  }
}

function find(
  all: Record<string, unknown>[] | undefined,
  type: string,
  q: ObjectQuery = {},
  language: string,
): Record<string, unknown>[] {
  if (!all) throw new Error(`There is no object type called "${type}"`)
  let list = all.filter((row) =>
    Object.entries(q.where ?? {}).every(([k, want]) => (Array.isArray(want) ? want.includes(row[k]) : row[k] === want)),
  )
  if (q.sort) {
    const down = q.sort.startsWith('-')
    const key = q.sort.replace(/^[-+]/, '')
    const order = new Intl.Collator(language)
    list = [...list].sort((a, b) => {
      const [x, y] = [a[key], b[key]]
      const d = typeof x === 'number' && typeof y === 'number' ? x - y : order.compare(String(x), String(y))
      return down ? -d : d
    })
  }
  return list.slice(0, q.limit ?? 500)
}
