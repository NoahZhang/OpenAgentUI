/**
 * Whether rows have the fields that a component wants to draw. The component can only say that there is nothing to draw.
 * Which field was meant is something that only the model knows, so it gets to read what is wrong.
 */
import { belowZero, type NeededFields } from './catalog.ts'

type Row = Record<string, unknown>

export interface Lack {
  what: string
  /** The data may be like this without anybody having made a mistake. */
  minor: boolean
}

/**
 * What the rows lack for a rule of the catalog. `typed` are the props that the model wrote as they are and did not work
 * out, and `silent` finds the fields in which the source of the rows has nothing to say.
 */
export function lacking(
  rule: NeededFields,
  props: Row,
  typed: ReadonlySet<string>,
  silent: () => readonly string[],
): Lack[] {
  const list = props[rule.rows]
  if (!Array.isArray(list) || !list.length || !applies(rule.when, props)) return []
  const rows: Row[] = list.filter((row) => typeof row === 'object' && row !== null)
  if (!rows.length) return [{ what: `${rule.rows} needs rows with fields, not ${short(list)}`, minor: false }]

  const { names = [], numbers = [], either = [], fixed } = rule
  const keys = [...new Set(rows.slice(0, 50).flatMap(Object.keys))].filter((key) => !key.startsWith('$'))
  const has = (field: string, fits: (v: unknown) => boolean) =>
    rows.some((row) => Object.hasOwn(row, field) && fits(row[field]))
  const numeric = (field: string) => has(field, isNumeric)
  const namedBy = (prop: string) => fieldsOf(rule, prop, props)
  const out: Lack[] = []

  const say = (prop: string, field: string, minor = false) => {
    const there = rows.filter((row) => Object.hasOwn(row, field))
    const other = there.find((row) => isSomething(row[field]))?.[field]
    const empty = silent().includes(field)
    let why = `is not in ${rule.rows}. ${fieldsAre(keys)}`
    if (there.length || empty) why = `is empty in every row of ${rule.rows}`
    if (other !== undefined)
      why = `has no numbers in ${rule.rows}, but values like ${short(other)}. Turn them into numbers first${fixed ? '' : ', or name another field'}`
    out.push({
      what: `${about(rule, prop, field)}, which ${why}`,
      minor: other === undefined && (minor || empty),
    })
  }

  for (const prop of new Set([...names, ...numbers])) {
    const fields = namedBy(prop)
    const missing = fields.filter((field) => !(numbers.includes(prop) ? numeric(field) : has(field, isSomething)))
    // Names that were worked out go by the data as well, such as those of shops. One of them may have no row today.
    for (const field of missing) say(prop, field, missing.length < fields.length && !typed.has(prop))
  }

  // Where nobody says which field has the numbers, the component looks for one that has no other use.
  const taken = names.flatMap(namedBy)
  const others = () => keys.some((key) => !taken.includes(key) && numeric(key))
  const chosen = either.flatMap((prop) => namedBy(prop).map((field) => [prop, field] as const))
  if (chosen.length) {
    // One of them may be names. With two, there is nothing left to look for.
    if (!chosen.some(([, field]) => numeric(field)) && (chosen.length > 1 || !others())) say(...chosen[0])
  } else if (numbers.length + either.length && !numbers.flatMap(namedBy).length && !others())
    out.push({ what: `finds no numbers in ${rule.rows}. ${fieldsAre(keys)}`, minor: silent().length > 0 })
  return out
}

/** What there is to say about numbers below zero, where a rule of the catalog has no room for them. */
export function tooLow(rule: NeededFields, props: Row): string | undefined {
  const list = props[rule.rows]
  if (!rule.belowZero || !Array.isArray(list) || !applies(rule.when, props)) return
  for (const prop of rule.numbers ?? [])
    for (const field of fieldsOf(rule, prop, props)) {
      const low = belowZero(list.flatMap((row) => (isNumeric(row?.[field]) ? Number(row[field]) : [])))
      if (low === undefined) continue
      const kind = Object.keys(rule.when ?? {}).map((name) => `${name}="${props[name]}"`)
      return `${about(rule, prop, field)}, which has ${low} in ${rule.rows}. ${kind.join(' ') || 'This'} cannot show numbers below zero. ${rule.belowZero}`
    }
}

const fieldsOf = (rule: NeededFields, prop: string, props: Row) =>
  rule.fixed ? [prop] : [props[prop]].flat().filter(isSomething).map(String)

const about = (rule: NeededFields, prop: string, field: string) =>
  `${rule.fixed ? 'needs' : `${prop} names`} "${field}"`

/** Whether a rule of the catalog goes for a component with these props. */
export const applies = (when: Record<string, string[]> | undefined, props: Row) =>
  Object.entries(when ?? {}).every(([name, values]) => values.includes(String(props[name])))

/** Also a number that is written as text. */
export const isNumeric = (v: unknown) =>
  (typeof v === 'number' || (typeof v === 'string' && v.trim() !== '')) && Number.isFinite(Number(v))

export const isSomething = (v: unknown) => v !== null && v !== undefined && v !== ''

/** The first dozen of them. There may be hundreds. */
const fieldsAre = (keys: readonly string[]) =>
  keys.length
    ? `Its fields are ${keys.slice(0, 12).join(', ')}${keys.length > 12 ? ' and more' : ''}`
    : 'Its rows are empty'

export function short(v: unknown): string {
  const s = JSON.stringify(v) ?? String(v)
  return s.length > 40 ? s.slice(0, 40) + '…' : s
}
