import { type Catalog, type CatalogInput, compile, defineCatalog } from '@openagentui/core'

/** From when on people want to be told about a number. */
export interface Limits {
  below?: number
  above?: number
}

/**
 * The document with other limits for one of its key numbers. `labels` are those of all the numbers it draws, from the
 * first to the last, and `at` is the one that is meant. Undefined where nobody can tell what in the text has drawn it.
 *
 * This needs the compiler, so a page only loads it when somebody has set a limit.
 */
export function limited(
  source: string,
  input: CatalogInput,
  labels: readonly string[],
  at: number,
  { below, above }: Limits,
): string | undefined {
  const catalog = defineCatalog(input)
  const { tags, errors } = read(source, catalog)
  const tag = tagOf(tags, labels, at)
  if (!tag) return undefined
  const [, begin, end] = /^([\s\S]*?)(\s*\/?>)$/.exec(source.slice(tag.from, tag.to).replace(LIMIT, '')) ?? []
  if (begin === undefined) return undefined
  const said = Object.entries({ warnBelow: below, warnAbove: above })
    .map(([name, n]) => (n === undefined ? '' : ` ${name}={${n}}`))
    .join('')
  const next = `${source.slice(0, tag.from)}${begin}${said}${end}${source.slice(tag.to)}`
  // This has changed text that somebody else has written. So it only counts if it can still be read.
  const after = read(next, catalog)
  return after.errors <= errors && after.tags.length === tags.length ? next : undefined
}

const LIMIT = /\s+warn(?:Below|Above)=(?:\{[^{}]*\}|"[^"]*"|'[^']*')/g

/** The opening tag of a key number in the text. */
interface Tag {
  from: number
  to: number
  /** Undefined where it is worked out. */
  label?: string
  /** Whether it is drawn once. In an expression, that can be many times, or not at all. */
  once: boolean
}

function read(source: string, catalog: Catalog): { tags: Tag[]; errors: number } {
  const { program, diagnostics } = compile(source, catalog)
  const tags: Tag[] = []
  for (const [id, { type, attributes }] of program.elements) {
    const spot = program.spots.get(id)
    if (type !== 'Stat' || !spot) continue
    const label = attributes.find((a) => a.name === 'label')
    tags.push({ from: spot.from, to: spot.open, label: label && textOf(label), once: true })
  }
  for (const [id, node] of program.shown) {
    const { open } = program.spots.get(id)!
    for (const { start, end, attributes } of openings(node)) {
      const value = attributes.find((a) => a.name?.name === 'label')?.value
      const label = value ? textOf(value.expression ?? value) : undefined
      tags.push({ from: open + start, to: open + end, label, once: false })
    }
  }
  return { tags, errors: diagnostics.filter((d) => d.level === 'error').length }
}

const textOf = (it: object) => ('value' in it && it.value !== null ? String(it.value) : undefined)

interface Opening {
  type: string
  name: { name?: string }
  start: number
  end: number
  attributes: { name?: { name: string }; value?: { expression?: object } | null }[]
}
function* openings(node: unknown): Generator<Opening> {
  if (typeof node !== 'object' || node === null) return
  const { type, name } = node as Opening
  if (type === 'JSXOpeningElement' && name.name === 'Stat') yield node as Opening
  for (const value of Object.values(node)) yield* openings(value)
}

function tagOf(tags: readonly Tag[], labels: readonly string[], at: number): Tag | undefined {
  const label = labels[at]
  const drawn = labels.flatMap((other, i) => (other === label ? [i] : []))
  const written = tags.filter((tag) => tag.label === label)
  if (written.length === drawn.length && (drawn.length === 1 || written.every((tag) => tag.once)))
    return written[drawn.indexOf(at)]
  // Some names are worked out. When there are as many numbers as tags that always draw one, their order says which is which.
  const always = tags.filter((tag) => tag.once)
  return always.length === labels.length ? always[at] : undefined
}
