/**
 * What stands for a row in the library, and what charts consist of that have one number for each name: one part for each of
 * them, however many rows say something about it.
 */
import { axesOf, type Fields, num, rowsIn, text } from './chart-grid.ts'
import { addsUp, type How, type Item, makeOneWhole, together } from './chart-together.ts'

type Row = Record<string, unknown>
type Part = Item & Row & { group?: string }
type NameOf = (field: string, i: number) => string
type UnitOf = (field: string) => string | undefined
type Asked = Fields & { type?: string }

/** One item per row and measure. `label` is what the library calls the names. */
export function itemsOf(p: Fields, label: string, nameOf: NameOf): Part[] {
  const { x, ys } = axesOf(p)
  return rowsIn(p.data).flatMap((r, $row) =>
    ys.map((y, i) => {
      const out: Part = { [label]: text(r[x]), value: num(r[y]), $row }
      if (p.group && ys.length === 1) out.group = text(r[p.group])
      else if (ys.length > 1) Object.assign(out, { group: nameOf(y, i), measure: i })
      return out
    }),
  )
}

/** Whether there is a series for each group, or for each of several measures. */
export const hasSeries = (p: Fields) => axesOf(p).ys.length > 1 || !!p.group

/** Rows with the same name are one part, and in columns and a radar those of the same series. */
export function partsOf(p: Asked, nameOf: NameOf, unitOf: UnitOf): { parts: Part[]; made: Row[]; how?: How } {
  const { ys } = axesOf(p)
  const label = p.type === 'radar' ? 'name' : 'category'
  const all = itemsOf(p, label, nameOf).filter((d) => Number.isFinite(d.value))
  const pie = p.type === 'pie'
  const measures = ys.map((field, i) => {
    const unit = p.unit ?? unitOf(field)
    // Around a radar stand marks, mostly. They have no unit, or one that says so. Only amounts have another.
    const amounts = (p.type !== 'radar' || !!unit) && addsUp(unit, [field, nameOf(field, i)])
    return { field, adds: pie ? makeOneWhole(all, unit) : amounts }
  })
  // In a pie and a funnel, groups are no series. There would only be several parts with one name.
  const apart = !pie && p.type !== 'funnel' && ys.length < 2
  const { items, made, how } = together(
    all,
    rowsIn(p.data),
    (d) => JSON.stringify([d[label], apart && d.group]),
    measures,
  )
  return { parts: items, made, how }
}

/** What the caption has to say about the numbers, if anything. That a slice of a pie is a total goes without saying. */
export function howIn(p: Asked, nameOf: NameOf, unitOf: UnitOf): How | undefined {
  const { type = '' } = p
  // Columns without series show all of their rows. See chart-piles.ts.
  const kinds = hasSeries(p) ? ['pie', 'funnel', 'radar', 'column', 'bar'] : ['pie', 'funnel', 'radar']
  if (!kinds.includes(type)) return
  const { how } = partsOf(p, nameOf, unitOf)
  return type === 'pie' && how === 'sum' ? undefined : how
}
