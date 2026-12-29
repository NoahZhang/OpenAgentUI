/**
 * What stands for a row in the library, and what charts consist of that have one number for each name: one part for each of
 * them, however many rows say something about it.
 */
import { belowZero } from '@openagentui/core'
import { axesOf, type Fields, inOrder, isCurve, num, rowsIn, text } from './chart-grid.ts'
import { addsUp, type How, type Item, makeOneWhole, together } from './chart-together.ts'

type Row = Record<string, unknown>
type Part = Item & Row & { group?: string }
type NameOf = (field: string, i: number) => string
type UnitOf = (field: string) => string | undefined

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

/**
 * Whether there is anything to draw. Where no row has a number, the library leaves the chart blank, or makes one large tile of
 * a treemap. Nor can it do anything with shares of nothing, with flows that go nowhere, or with a radar without a radius.
 */
export function anythingIn(p: Fields): boolean {
  const rows = rowsIn(p.data)
  const { x, ys } = axesOf(p)
  const some = (is: (value: number) => boolean) => rows.some((r) => ys.some((y) => is(num(r[y]))))
  switch (p.type) {
    case 'scatter':
      return rows.some((r) => Number.isFinite(num(r[x])) && Number.isFinite(num(r[ys[0]])))
    case 'sankey':
      return rows.some((r) => text(r.source) !== text(r.target) && !(num(r.value) <= 0))
    case 'pie':
    case 'treemap':
    case 'radar':
      return some((value) => value > 0)
    default:
      return some(Number.isFinite)
  }
}

/** The numbers that something is as large as: a slice, a stage, a tile or a flow. A corner of a radar is as far out. */
function sizesIn(p: Fields, nameOf: NameOf, unitOf: UnitOf): number[] {
  switch (p.type) {
    case 'pie':
    case 'funnel':
    case 'radar':
      // What was lost in one month may have come back in the next one.
      return partsOf(p, nameOf, unitOf).parts.map((d) => d.value)
    case 'treemap':
      return itemsOf(p, 'name', nameOf).map((d) => d.value)
    case 'sankey':
      return rowsIn(p.data).map((r) => num(r.value))
    default:
      return []
  }
}

/**
 * The chart that is drawn. Nothing can be smaller than nothing, and the library leaves a gap for a number below zero, or draws
 * it on the other side, as if it were above. So there are columns instead, and `low` says that they are not what was asked for.
 * Nothing stands in for flows.
 */
export function withRoom<P extends Fields>(p: P, nameOf: NameOf, unitOf: UnitOf): P & { low?: boolean } {
  if (belowZero(sizesIn(p, nameOf, unitOf)) === undefined) return p
  // Of all that have no room, only a radar has series.
  const columns = { type: 'column', group: p.type === 'radar' ? p.group : undefined }
  return { ...p, ...(p.type === 'sankey' ? {} : columns), low: true }
}

/** Whether there is a series for each group, or for each of several measures. */
export const hasSeries = (p: Fields) => axesOf(p).ys.length > 1 || !!p.group

function seriesOf<T extends Row>(items: readonly T[], by: 'group' | 'time' = 'group'): T[][] {
  const each = new Map<unknown, T[]>()
  for (const d of items) each.get(d[by])?.push(d) ?? each.set(d[by], [d])
  return [...each.values()]
}

/** What the library calls the names. */
const LABELS: Record<string, string> = { radar: 'name', line: 'time', area: 'time' }

/** All that has a number, and the groups whose line runs back. It comes to the same time again, and is at another point there. */
function drawn(p: Fields, nameOf: NameOf): { items: Part[]; all: Part[]; label: string; back: Set<unknown> } {
  const label = LABELS[p.type ?? ''] ?? 'category'
  const items = itemsOf(p, label, nameOf)
  const back = seriesOf(items).filter((line) => isCurve(line.map((d) => d.time)))
  return { label, items, back: new Set(back.map(([d]) => d.group)), all: items.filter((d) => Number.isFinite(d.value)) }
}

/** Rows with the same name are one part, and in columns, lines and a radar those of the same series. */
export function partsOf(p: Fields, nameOf: NameOf, unitOf: UnitOf): { parts: Part[]; made: Row[]; how?: How } {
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

/** The names that several lines have in common, in one order for all of them. */
const orderOf = (items: readonly Part[], key: 'time' | 'group' | 'name', lines: 'time' | 'group') => {
  const names = (some: readonly Part[]) => some.map((d) => String(d[key]))
  return inOrder(names(items), seriesOf(items, lines).map(names))
}

/**
 * What lies on what in a stack: the same on all days, also if each of them begins with the best one. And all points, if a
 * layer leaves out days. By itself, it would go straight on to its next day, across the layers above it, which come down in
 * between. So beside its rows it is as thin as nothing. Farther away it has no line, because that would hide the one below.
 */
function stackOf(points: readonly Part[], times: readonly string[]): { layers: string[]; filled?: Row[] } {
  const layers = orderOf(points, 'group', 'time')
  // The library stacks numbers below zero the other way round, and nothing always goes on top.
  if (points.length === layers.length * times.length || points.some((d) => d.value < 0)) return { layers }
  const heightOf = (d: Part) => layers.indexOf(d.group!)
  const top = new Map<unknown, number>()
  for (const d of points) top.set(d.time, Math.max(top.get(d.time) ?? 0, heightOf(d)))
  const filled = seriesOf(points).flatMap((line) => {
    const { group } = line[0]
    const height = heightOf(line[0])
    const on = new Map<unknown, Row>(line.map((d) => [d.time, d]))
    const [first, last] = [line[0], line.at(-1)!].map((d) => times.indexOf(String(d.time)))
    /** With no other layer on it, it may begin and end with an upright edge. A single day would be nothing but that. */
    const thin = (i: number) => line.length < 2 || (i > first && i < last) || top.get(times[i])! > height
    const all: Row[] = []
    let part = 0
    for (let i = Math.max(first - 1, 0); i < Math.min(last + 2, times.length); i++) {
      const time = times[i]
      const [before, after] = [times[i - 1], times[i + 1]].map((next) => on.has(next))
      if (!on.has(time) && !before) part++
      const d = on.get(time) ?? ((before || after) && thin(i) && { time, value: 0, group })
      if (d) all.push(Object.assign(d, { part: `${part} ${group}` }))
    }
    return all
  })
  return { layers, filled }
}

/**
 * A curve that runs back has several numbers at one time, and the box at the mouse is to list them all. These are lines for
 * that box alone: one with the highest number at every time, one with the second one, and so on. Each comes back to where it
 * began, because the engine does not ask a line beyond its ends, unless both are at the same place.
 */
const levelsOf = (points: readonly Part[], along: (a: Part, b: Part) => number): Row[] =>
  seriesOf(points).flatMap((line) => {
    const levels: Row[][] = []
    line.sort((a, b) => along(a, b) || b.value - a.value)
    for (const place of seriesOf(line, 'time'))
      for (const [i, d] of place.entries()) (levels[i] ??= []).push({ ...d, level: `${i} ${d.group}` })
    return levels.flatMap((level) => [...level, level[0]])
  })

/**
 * What lines and areas go through. `times` is the order along the axis, and every line follows it. By itself, a day would
 * stand where its first row is, and one that the first shop leaves out would be the last: all other lines went there and
 * back again.
 */
export function pointsOf(
  p: Fields & { stack?: boolean },
  nameOf: NameOf,
  unitOf: UnitOf,
): { points: Part[]; made: Row[]; times: string[]; layers?: string[]; filled?: Row[]; levels?: Row[] } {
  const { parts, made } = partsOf(p, nameOf, unitOf)
  const { items, back } = drawn(p, nameOf)
  // A row without a number still knows its place among the days.
  const at = new Map<unknown, number>(orderOf(items, 'time', 'group').map((time, i) => [time, i]))
  const there = new Set<unknown>(parts.map((d) => d.time))
  const times = ([...at.keys()] as string[]).filter((time) => there.has(time))
  const along = (a: Part, b: Part) => at.get(a.time)! - at.get(b.time)!
  const lines = new Map(seriesOf(parts).map((line) => [line[0].group, line]))
  for (const [group, line] of lines) if (!back.has(group)) line.sort(along)
  // Every line keeps its places among the others, because colours are given out in this order.
  const points = parts.map((d) => lines.get(d.group)!.shift()!)
  const stack = p.type === 'area' && p.stack && hasSeries(p)
  if (back.size) return { points, made, times, ...(stack ? {} : { levels: levelsOf(points, along) }) }
  return { points, made, times, ...(stack ? stackOf(points, times) : {}) }
}

/** The groups with a single point, which makes no line. */
export const lonely = (points: readonly Row[]) =>
  new Set(seriesOf(points).flatMap(([first, ...others]) => (others.length ? [] : [first.group])))

/**
 * With more corners than this, all groups together, a radar stays the way that the library draws it. Nobody could read it
 * anyway, and where every row has a group and a corner of its own by mistake, the page would stand still.
 */
const CORNERS = 5000

/**
 * What goes around a radar. The library takes the corners of the first group for all of them, and draws no line that lacks
 * one, and none with a single corner. For chart-around.ts to draw those, `filled` has every corner for every group. One that
 * is made up has no `$row`, and a number from the same axis, so that its scale stays as it is.
 */
export function cornersOf(p: Fields, nameOf: NameOf, unitOf: UnitOf): { parts: Part[]; made: Row[]; filled?: Row[] } {
  const { parts, made } = partsOf(p, nameOf, unitOf)
  const there = new Map<unknown, number>(parts.map((d) => [d.name, d.value]))
  const lines = seriesOf(parts)
  const whole = there.size !== 1 && lines.every((line) => line.length === there.size)
  if (whole || lines.length * there.size > CORNERS) return { parts, made }
  const names = orderOf(drawn(p, nameOf).items, 'name', 'group').filter((name) => there.has(name))
  const filled = lines.flatMap((line) => {
    const on = new Map<unknown, Row>(line.map((d) => [d.name, d]))
    return names.map((name) => on.get(name) ?? { name, value: there.get(name), group: line[0].group })
  })
  return { parts, made, filled }
}

/** What the caption has to say about the numbers, if anything. That a slice of a pie is a total goes without saying. */
export function howIn(p: Fields, nameOf: NameOf, unitOf: UnitOf): How | undefined {
  const { type = '' } = p
  // Columns without series show all of their rows. See chart-piles.ts.
  const kinds = ['pie', 'funnel', 'radar', 'line', 'area', ...(hasSeries(p) ? ['column', 'bar'] : [])]
  if (!kinds.includes(type)) return
  const { how } = partsOf(p, nameOf, unitOf)
  return type === 'pie' && how === 'sum' ? undefined : how
}
