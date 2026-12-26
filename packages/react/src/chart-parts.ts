/**
 * What stands for a row in the library, and what charts consist of that have one number for each name: one part for each of
 * them, however many rows say something about it.
 */
import { runsBack } from '@openagentui/core'
import { axesOf, type Fields, inOrder, num, rowsIn, text } from './chart-grid.ts'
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

function seriesOf(items: readonly Part[]): Part[][] {
  const each = new Map<unknown, Part[]>()
  for (const d of items) each.get(d.group)?.push(d) ?? each.set(d.group, [d])
  return [...each.values()]
}

/** What the library calls the names. */
const LABELS: Record<string, string> = { radar: 'name', line: 'time', area: 'time' }

/** All that has a number, and the groups whose line runs back. It comes to the same time again, and is at another point there. */
function drawn(p: Asked, nameOf: NameOf): { all: Part[]; label: string; back: Set<unknown> } {
  const label = LABELS[p.type ?? ''] ?? 'category'
  const items = itemsOf(p, label, nameOf)
  const back = seriesOf(items).filter((line) => runsBack(line.map((d) => d.time)))
  return { label, back: new Set(back.map(([d]) => d.group)), all: items.filter((d) => Number.isFinite(d.value)) }
}

/** Rows with the same name are one part, and in columns, lines and a radar those of the same series. */
export function partsOf(p: Asked, nameOf: NameOf, unitOf: UnitOf): { parts: Part[]; made: Row[]; how?: How } {
  const { ys } = axesOf(p)
  const { all, label, back } = drawn(p, nameOf)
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
    (d) => JSON.stringify([d[label], apart && d.group, back.has(d.group) && d.$row]),
    measures,
  )
  return { parts: items, made, how }
}

/**
 * What lines and areas go through. Where rows are put together, `times` is the order along the axis, and every line follows
 * it. By itself, a point would stand where the first of its rows is, and a day that one shop leaves out would be the last.
 */
export function pointsOf(p: Asked, nameOf: NameOf, unitOf: UnitOf): { points: Part[]; made: Row[]; times?: string[] } {
  const { parts, made } = partsOf(p, nameOf, unitOf)
  if (!made.length) return { points: parts, made }
  const { all, back } = drawn(p, nameOf)
  const timesOf = (line: readonly Part[]) => line.map((d) => String(d.time))
  const times = inOrder(timesOf(all), seriesOf(all).map(timesOf))
  const at = new Map<unknown, number>(times.map((time, i) => [time, i]))
  const along = (a: Part, b: Part) => at.get(a.time)! - at.get(b.time)!
  const lines = new Map(seriesOf(parts).map((line) => [line[0].group, line]))
  for (const [group, line] of lines) if (!back.has(group)) line.sort(along)
  // Every line keeps its places among the others, because colours are given out in this order.
  return { points: parts.map((d) => lines.get(d.group)!.shift()!), made, times }
}

/** What the caption has to say about the numbers, if anything. That a slice of a pie is a total goes without saying. */
export function howIn(p: Asked, nameOf: NameOf, unitOf: UnitOf): How | undefined {
  const { type = '' } = p
  // Columns without series show all of their rows. See chart-piles.ts.
  const kinds = ['pie', 'funnel', 'radar', 'line', 'area', ...(hasSeries(p) ? ['column', 'bar'] : [])]
  if (!kinds.includes(type)) return
  const { how } = partsOf(p, nameOf, unitOf)
  return type === 'pie' && how === 'sum' ? undefined : how
}
