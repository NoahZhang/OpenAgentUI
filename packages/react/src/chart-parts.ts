/**
 * What stands for a row in the library, and what a pie and a funnel consist of: one part for each name, however many rows say
 * something about it.
 */
import { axesOf, type Fields, num, rowsIn, text } from './chart-grid.ts'
import { addsUp, type How, type Item, makeOneWhole, together } from './chart-together.ts'

type Row = Record<string, unknown>
type NameOf = (field: string, i: number) => string

/** One item per row and measure. `label` is what the library calls the names. */
export function itemsOf(p: Fields, label: string, nameOf: NameOf): (Item & Row)[] {
  const { x, ys } = axesOf(p)
  return rowsIn(p.data).flatMap((r, $row) =>
    ys.map((y, i) => {
      const out: Item & Row = { [label]: text(r[x]), value: num(r[y]), $row }
      if (p.group && ys.length === 1) out.group = text(r[p.group])
      else if (ys.length > 1) out.group = nameOf(y, i)
      return out
    }),
  )
}

/** `how` is what the caption has to say. That a slice of a pie is a total goes without saying. */
export function partsOf(
  p: Fields & { type?: string },
  nameOf: NameOf,
  unitOf: (field: string) => string | undefined,
): { parts: (Item & Row)[]; made: Row[]; how?: How } {
  const { ys } = axesOf(p)
  const all = itemsOf(p, 'category', nameOf).filter((d) => Number.isFinite(d.value))
  const unit = (y: string) => p.unit ?? unitOf(y)
  const pie = p.type === 'pie'
  const { items, made, how } = together(
    all,
    rowsIn(p.data),
    (d) => JSON.stringify([d.category, ys.length > 1 && d.group]),
    (d) => ys.find((y, i) => nameOf(y, i) === d.group) ?? ys[0],
    (y) => (pie ? makeOneWhole(all, unit(y)) : addsUp(unit(y), [y, nameOf(y, ys.indexOf(y))])),
  )
  return { parts: items, made, how: pie && how === 'sum' ? undefined : how }
}
