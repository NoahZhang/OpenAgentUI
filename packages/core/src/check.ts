import type { Catalog } from './catalog.ts'
import { type Limits, loadEngine, loadLayout } from './engine.ts'
import { claimsIn, has, numbersIn, type Page, whereElse } from './pages.ts'
import { Runtime } from './runtime.ts'
import { compile } from './session.ts'
import { UiStore } from './store.ts'
import { type Diagnostic, type Json, type PropMeta, ROOT, type UiNode } from './types.ts'

export interface CheckOptions {
  catalog: Catalog
  read: (source: string, params: Json) => Promise<unknown>
  /** The web pages the document may refer to. */
  pages?: Page[]
  /** What people asked for. Numbers from there are theirs and need no other source. */
  asked?: string
  /** The same as the surface has, if it has its own. */
  limits?: Partial<Limits>
}

export interface CheckResult {
  /** What went wrong, in words a model can act on. Empty is good. */
  problems: string[]
  /** The finished picture, as data. */
  store: UiStore
}

/** Tries a document out and says what goes wrong. checkDocument() is one. */
export type Check = (source: string, options: CheckOptions) => Promise<Pick<CheckResult, 'problems'>>

/**
 * Runs a document once with its data, away from any screen, and says what goes wrong.
 * Conversations do this after every answer. It is just as useful in tests, and for finding
 * out how well a model does.
 */
export async function checkDocument(source: string, options: CheckOptions): Promise<CheckResult> {
  const { ops, diagnostics } = compile(source, options.catalog)
  if (/\blayout\(/.test(source)) await loadLayout()
  const store = new UiStore()
  const waiting: Promise<void>[] = []
  let last: Diagnostic[] = []
  const runtime = new Runtime({
    catalog: options.catalog,
    engine: await loadEngine(),
    limits: options.limits,
    onUi: (ui) => store.apply(ui),
    defer: () => {},
    onDiagnostics: (list) => (last = list),
    onNeedData: (key, name, params) => {
      waiting.push(
        Promise.resolve()
          .then(() => options.read(name, params))
          .then(
            (value) => runtime.setData(key, { value }),
            (err) => runtime.setData(key, { error: err instanceof Error ? err.message : String(err) }),
          ),
      )
    },
  })
  runtime.setPages(options.pages ?? [])
  runtime.apply(ops)
  // A request may depend on the answer to another one.
  for (let i = 0; i < 5; i++) {
    runtime.flush()
    if (waiting.length === 0) break
    await Promise.all(waiting.splice(0))
  }
  runtime.flush()
  runtime.dispose()
  const asked = numbersIn(options.asked ?? '')
  const wrong = (d: Diagnostic) =>
    d.level === 'error' || (d.code === 'unsourced' && !(d.value as number[]).every((n) => isIn(asked, n)))
  const written = diagnostics.filter((d) => d.level === 'error').map((d) => d.message)
  // What the compiler refused fails again when it runs. Once is enough.
  const ran = last.filter((d) => wrong(d) && !written.some((m) => d.message.endsWith(m))).map((d) => d.message)
  return { problems: [...new Set([...written, ...ran, ...unmarked(store, options.pages ?? [], asked)])], store }
}

/** "5 million" may have become 5000000, 500 万 as well, and 5% may have become 0.05. */
const isIn = (asked: Set<number>, n: number) =>
  [1, 1e3, 1e4, 1e6, 1e8, 1e9, 0.01].some((unit) => asked.has(Number((n / unit).toPrecision(12))))

const BLOCKS = new Set(['h1', 'h2', 'h3', 'h4', 'p', 'li', 'tr'])

/** Sentences that repeat a number from a web page without saying so. Once per number is enough: a heading may repeat what the text below it explains. */
function unmarked(store: UiStore, pages: Page[], asked: Set<number>): string[] {
  if (pages.length === 0) return []
  const said: string[] = []
  const vouched = new Set<number>()
  const read = (id: string): { text: string; cites: boolean } => {
    const n = store.get(id) as UiNode
    const from = Object.values((n.props.$meta ?? {}) as Record<string, PropMeta>).flatMap((m) => m.from ?? [])
    if (from.some((k) => k.startsWith('web:')))
      for (const x of numbersIn(JSON.stringify([n.text, n.props]))) vouched.add(x)
    if (n.type === 'cite') return { text: '', cites: true }
    // What was worked out has its source already.
    if (n.text !== undefined) return { text: from.length || n.props.$meta ? ' ' : n.text, cites: false }
    const inner = n.kids.map(read)
    const all = { text: inner.map((i) => i.text).join(''), cites: inner.some((i) => i.cites) }
    if (!BLOCKS.has(n.type)) return all
    if (all.cites) for (const x of numbersIn(all.text)) vouched.add(x)
    else said.push(all.text)
    return { text: '', cites: all.cites }
  }
  read(ROOT)
  const out: string[] = []
  for (const text of said)
    for (const x of claimsIn(text)) {
      // Small round numbers are on every page.
      if (
        (x < 100 && Number.isInteger(x)) ||
        vouched.has(x) ||
        isIn(asked, x) ||
        !pages.some((p) => p.text !== undefined && has(p, x))
      )
        continue
      out.push(`"${text.trim().slice(0, 40)}" gives no source for ${x}${whereElse(pages, x)}`)
    }
  return out
}
