/**
 * A heat map is a grid: columns along x, rows down the other side, and a number behind the colour of each cell. This finds
 * out which field of the data is which, and in what order the names stand.
 */
import { runsBack } from '@openagentui/core'
import { counted } from './chart-names.ts'
import { type Box, LINE, type Ruler } from './chart-room.ts'
import { addsUp, type How, type Item, together } from './chart-together.ts'

type Row = Record<string, unknown>

export const num = (v: unknown) =>
  typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN
export const text = (v: unknown) => (v === null || v === undefined ? '—' : String(v))
/** `$row` counts these. */
export const rowsIn = (data: unknown): Row[] =>
  Array.isArray(data) ? data.filter((r): r is Row => typeof r === 'object' && r !== null) : []

export interface Fields {
  type?: string
  data: unknown
  x?: string
  y?: string | string[]
  group?: string
  size?: string
  unit?: string
}

/** What rows consist of. Some leave a field out where they have nothing to say in it. */
const fieldsIn = (rows: Row[]) => [...new Set(rows.slice(0, 50).flatMap(Object.keys))]
const hasNumbers = (rows: Row[], field: string) => rows.some((r) => Number.isFinite(num(r[field])))

/**
 * What stands along the axis, and what is measured. Without `x` and `y`, the first name and the first number, or in a scatter
 * the first two numbers.
 */
export function axesOf(p: Fields): { x: string; ys: string[] } {
  if (p.x && p.y) return { x: p.x, ys: [p.y].flat().filter(Boolean) }
  const rows = rowsIn(p.data)
  const [first = {}] = rows
  const keys = fieldsIn(rows)
  const number = (not?: string) =>
    keys.find((k) => k !== not && typeof first[k] === 'number') ?? keys.find((k) => k !== not && hasNumbers(rows, k))
  const x = p.x ?? (p.type === 'scatter' ? number() : keys.find((k) => typeof first[k] === 'string')) ?? keys[0]
  const ys = p.y ? [p.y].flat() : [number(x) ?? keys[1] ?? keys[0]]
  return { x, ys: ys.filter(Boolean) }
}

/** What people call a measure. */
export const nameIn =
  (p: { names?: string[] }, field: (key: string) => { label?: string } | undefined) => (y: string, i: number) =>
    p.names?.[i] ?? field(y)?.label ?? y

export interface Cell extends Item {
  column: string
  row: string
  /** What its colour says. */
  shade: number
  /** Where every row is a measure of its own. */
  unit?: string
}

export interface Grid {
  cells: Cell[]
  columns: string[]
  rows: string[]
  /** The field with the numbers. There is none when every row is a measure of its own. */
  value?: string
  /** Rows of money and of people have nothing to compare. Then the colours only count within a row, from 0 to 1. */
  alone: boolean
  /** What cells with several rows say, if it is the same for all of them, and the rows that were made for them. */
  how?: How
  made: Row[]
}

export function gridOf(
  p: Fields,
  nameOf: (field: string, i: number) => string = (field) => field,
  unitOf: (field: string) => string | undefined = () => undefined,
): Grid {
  const data = rowsIn(p.data)
  const { x, ys } = axesOf(p)
  const numeric = (k?: string): k is string => !!k && hasNumbers(data, k)
  const named = (k: string) => data.some((r) => (r[k] ?? '') !== '')
  let value: string | undefined = ys.length === 1 ? ys[0] : undefined
  let down = p.group
  // Some write the rows as `y` and the number as `size`, as in a scatter.
  if (value && (!numeric(value) || (!down && numeric(p.size)))) {
    down = value
    // Where the group is the rows already, or nothing is in the field, it stands for numbers that are missing. Others are wrong.
    const others = p.group || !named(value) ? [] : fieldsIn(data)
    value = [p.size, p.group, ...others].find((k) => k !== x && k !== down && numeric(k))
  }
  // Without a group it is the other field with names in it.
  if (value) down ??= fieldsIn(data).find((k) => k !== x && k !== value && !/^id$/i.test(k) && !numeric(k))
  const all = data
    .flatMap((r, $row) =>
      (value ? [value] : ys).map((y, i) => ({
        column: text(r[x]),
        row: value && down ? text(r[down]) : nameOf(y, i),
        value: num(r[y]),
        ...(value ? {} : { unit: unitOf(y), measure: i }),
        $row,
      })),
    )
    .filter((c) => Number.isFinite(c.value))
  // Two numbers for one cell would be written on top of each other.
  const { items, made, how } = together(
    all,
    data,
    (c) => JSON.stringify([c.column, value && c.row]),
    (value ? [value] : ys).map((field) => ({
      field,
      adds: addsUp(p.unit ?? unitOf(field), [field, nameOf(field, ys.indexOf(field))]),
    })),
  )
  const cells: Cell[] = items.map((c) => ({ ...c, shade: c.value }))
  const rows = namesOf(cells, 'row', 'column')
  const alone = !value && rows.length > 1 && (new Set(ys.map(unitOf)).size > 1 || worldsApart(cells, rows))
  if (alone) byRow(cells, rows)
  return { cells, columns: namesOf(cells, 'column', 'row'), rows, value, alone, how, made }
}

const farthest = (values: readonly number[]) => values.reduce((most, v) => Math.max(most, Math.abs(v)), 0)

/** As for the axes of a radar. */
function worldsApart(cells: readonly Cell[], rows: readonly string[]): boolean {
  const tops = rows.map((row) => farthest(cells.filter((c) => c.row === row).map((c) => c.value))).filter(Boolean)
  return tops.length > 1 && Math.max(...tops) / Math.min(...tops) >= 8
}

function byRow(cells: readonly Cell[], rows: readonly string[]): void {
  const below = cells.some((c) => c.value < 0)
  for (const row of rows) {
    const own = cells.filter((c) => c.row === row)
    const values = own.map((c) => c.value)
    const [low, high] = below ? [0, farthest(values)] : colorsBetween(values)
    for (const c of own) c.shade = high === low ? 0 : (c.value - low) / (high - low)
  }
}

/** The names of the columns, as they stand in each row, or those of the rows. */
function namesOf(cells: readonly Cell[], names: 'column' | 'row', lines: 'column' | 'row'): string[] {
  const each = new Map<string, string[]>()
  for (const c of cells) each.get(c[lines])?.push(c[names]) ?? each.set(c[lines], [c[names]])
  return inOrder(
    cells.map((c) => c[names]),
    [...each.values()],
  )
}

const { compare } = new Intl.Collator('en', { numeric: true })
const upwards = (a: string, b: string) => num(a) - num(b) || compare(a, b) // to a collator, -1 comes before -2

/** Whether names differ in nothing but their numbers, such as 9:30 and 10:00. In Jan 5 and Feb 3 there is more to compare. */
const numbered = (names: readonly string[]) =>
  names.every((name) => Number.isFinite(num(name))) ||
  new Set(names.map((name) => name.replace(/\d+/g, '0'))).size === 1

/**
 * Where numbers may begin again, as hours do at midnight. In 1, 2, 22, 23, one step is larger than all others, and the first
 * hour may be the one after it. No clock and no calendar counts up to 60 or below zero, but years and amounts do.
 */
function restartIn(up: readonly string[]): number | undefined {
  const first = up.map((name) => Number(/-?\d+/.exec(name)?.[0]))
  if (first[0] < 0 || first.at(-1)! >= 60) return
  const steps = first.map((n, i) => (i ? n - first[i - 1] : 0))
  const most = steps.reduce((a, b) => Math.max(a, b), 2)
  const at = steps.indexOf(most)
  return at > 0 && at === steps.lastIndexOf(most) ? at : undefined
}

/** A line without the names that come twice in a row, and from the start whenever one comes again: 1, 2, 3 and 1, 2, 3. */
function roundsOf(line: readonly string[]): string[][] {
  const rounds: Set<string>[] = []
  for (const [i, name] of line.entries()) {
    if (name === line[i - 1]) continue
    if (!rounds.length || rounds.at(-1)!.has(name)) rounds.push(new Set())
    rounds.at(-1)!.add(name)
  }
  return rounds.map((round) => [...round])
}

/** A curve that runs back, as the one of a magnet does, comes to the same number again. Else rows are only not sorted. */
export const isCurve = (line: readonly unknown[]) => runsBack(line) && new Set(line).size < line.length

/**
 * Whether a line follows an order, and goes back in it no more often than names come again. A curve turns round where its
 * numbers do, and nowhere else.
 */
function follows(line: readonly string[], at: ReadonlyMap<string, number>): boolean {
  const steps = line.slice(1).map((name, i) => at.get(name)! - at.get(line[i])!)
  if (!isCurve(line)) return steps.filter((step) => step < 0).length < roundsOf(line).length
  const ways = steps.flatMap((step, i) => Math.sign(step * (num(line[i + 1]) - num(line[i]))) || [])
  return new Set(ways).size < 2
}

/**
 * Names in an order that all lines agree with, and else in the one of the data, so that a day that one line leaves out does
 * not get to the end. Names with numbers in them go by those if every line does, also around the end of a year. They do so
 * as well where one line says otherwise than another, because out of a query that forgot to sort they come in any order.
 */
export function inOrder(names: readonly string[], lines: readonly (readonly string[])[]): string[] {
  const all = [...new Set(names)]
  const up = numbered(all) ? [...all].sort(upwards) : undefined
  if (up) {
    const restart = restartIn(up)
    const start = restart ?? up.indexOf(all[0])
    const down = [...up].reverse()
    const around = [...up.slice(start), ...up.slice(0, start)]
    // Several of these may fit, such as for one shop that closed in December and the next that opened in January. Then the
    // data knows best.
    const asGiven = (restart ? [down, around] : [down]).filter((way) => way.every((name, i) => name === all[i]))
    for (const way of [...asGiven, up, down, around]) {
      const at = new Map(way.map((name, i) => [name, i]))
      if (lines.every((line) => follows(line, at))) return way
    }
  }
  const rounds = lines.flatMap(roundsOf)
  /** What stands right before a name, in any line. */
  const before = new Map(all.map((name) => [name, new Set<string>()]))
  for (const line of rounds) for (const [i, name] of line.entries()) if (i) before.get(name)!.add(line[i - 1])
  const left = new Set(all)
  const isNext = (name: string) => ![...before.get(name)!].some((other) => left.has(other))
  const inTurn = rounds.flat()
  const order: string[] = []
  while (left.size) {
    const next = [...left].find(isNext)
    if (next === undefined && up) return up
    // Where lines contradict each other, the first one counts.
    order.push(next ?? inTurn.find((name) => left.has(name))!)
    left.delete(order.at(-1)!)
  }
  return order
}

/**
 * From which number to which the colours run. At one end is zero, so that twice the colour is about twice as much. But
 * numbers that are all far from it, such as 82 to 96 percent, would look the same: there the colours run between them.
 */
export function colorsBetween(values: readonly number[]): [number, number] {
  let [low, high] = [Infinity, -Infinity]
  for (const v of values) {
    low = Math.min(low, v)
    high = Math.max(high, v)
  }
  const [near, far] = Math.abs(low) < Math.abs(high) ? [low, high] : [high, low]
  const apart = near !== far && near * far > 0 && near / far > 0.4
  return [apart ? low : Math.min(low, 0), apart ? high : Math.max(high, 0)]
}

/** Where the colour of the data itself stands on its way from the palest to the deepest. */
const HUE_AT = 0.68

type Rgb = readonly [number, number, number]
const rgb = (color: string): Rgb => (color.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number) as unknown as Rgb
const mixed = (a: Rgb, b: Rgb, part: number) => a.map((v, i) => Math.round(v + (b[i] - v) * part)) as unknown as Rgb
const css = (c: Rgb) => `rgb(${c.join(', ')})`

export interface Paints {
  /** The colours of the data: for what is above zero, and for what is below it. */
  above: string
  below: string
  paper: string
  ink: string
}

export interface Colors {
  domain: number[]
  range: string[]
  /** The colour of a letter that can be read on the cell of a number. */
  inkOn(value: number): string
}

/**
 * One colour from pale to deep, so that more is always deeper. Numbers on both sides of zero get two, equally strong at the
 * same distance from it. The style sheet draws the same colours under the title.
 */
export function colorsOf(values: readonly number[], paints: Paints): Colors {
  const [above, below, paper, ink] = [paints.above, paints.below, paints.paper, paints.ink].map(rgb)
  const [low, high] = colorsBetween(values)
  const deep = (hue: Rgb) => mixed(hue, ink, 0.38)
  let domain: number[]
  let range: Rgb[]
  if (low < 0 && high > 0) {
    const most = Math.max(-low, high)
    domain = [-most, -most * HUE_AT, 0, most * HUE_AT, most]
    range = [deep(below), below, mixed(paper, ink, 0.08), above, deep(above)]
  } else {
    const at = (part: number) => low + (high - low) * part
    const down = high <= 0 && low < 0
    const way = [mixed(paper, down ? below : above, 0.14), down ? below : above, deep(down ? below : above)]
    domain = down ? [low, at(1 - HUE_AT), high] : [low, at(HUE_AT), high]
    range = down ? way.reverse() : way
  }
  // All the same number: it has to have some colour.
  if (domain[0] === domain.at(-1)) domain = domain.map((_, i) => domain[0] - 1 + i)
  const colorAt = (v: number) => {
    const next = Math.min(Math.max(1, domain.filter((d) => d < v).length), domain.length - 1)
    const part = (v - domain[next - 1]) / (domain[next] - domain[next - 1])
    return mixed(range[next - 1], range[next], Math.min(1, Math.max(0, part)))
  }
  return {
    domain,
    range: range.map(css),
    inkOn(value) {
      const cell = colorAt(value)
      // The colour of all text where that is clear enough. Of black and white, one always is.
      return css(contrast(ink, cell) >= 4.5 ? ink : contrast(WHITE, cell) >= 4.5 ? WHITE : BLACK)
    },
  }
}

const WHITE: Rgb = [255, 255, 255]
const BLACK: Rgb = [0, 0, 0]

const brightness = (c: Rgb) => {
  const [r, g, b] = c.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a: Rgb, b: Rgb) => {
  const [dark, bright] = [brightness(a), brightness(b)].sort((x, y) => x - y)
  return (bright + 0.05) / (dark + 0.05)
}

export interface GridRoom {
  /** For the names of the rows, with some space beside them, and for those of the columns. */
  left: number
  space: number
  bottom: number
  /** Names of columns may take two lines of this width. Without it they stay on one. */
  wrap?: number
  /** Which columns say their name: every one, or every second or third, so that none touches the next or is cut off. */
  named: ReadonlySet<number>
  /** On the sides of each cell, and above and below it. */
  gaps: { across: number; down: number }
  radius: number
  /** The size of the numbers. Zero where one of them has no room: it would be the largest that is missing. */
  letter: number
}

export function roomInGrid(
  { columns, rows }: Pick<Grid, 'columns' | 'rows'>,
  said: readonly string[],
  size: Box,
  letter: number,
  wide: Ruler,
): GridRoom {
  const widest = (lines: readonly string[]) => Math.max(0, ...lines.map(wide))
  const space = letter * 0.7
  const left = Math.ceil(Math.min(widest(rows), size.width * 0.34) + space) + 1
  const across = (size.width - left) / columns.length
  // Half an hour or half a date says nothing.
  const lines = !counted(columns) && widest(columns) > across - 4 && across > letter * 2.5
  const wrap = lines ? Math.floor(across - 4) : undefined
  const bottom = Math.ceil(letter * (LINE * (wrap ? 2 : 1) + 0.6))
  const down = (size.height - bottom) / rows.length
  const k = Math.max(1, letter / 13)
  // Very narrow cells overlap a little: where they only meet, half a pixel of each lets the paper through.
  const gap = (room: number) => (room > 13 ? 1 : room > 5 ? 0.5 : -0.3) * k
  const gaps = { across: gap(across), down: gap(down) }
  const longest = widest(said) / letter
  const fits = (l: number) => longest * l + 4 <= across - 2 * gaps.across && l * 1.2 <= down - 2 * gaps.down
  const sizes = [1, 0.92, 0.84].map((part) => Math.round(letter * part))
  return {
    left,
    space,
    bottom,
    wrap,
    named: wrap
      ? new Set(columns.keys())
      : namedOf(columns.map(wide), (i) => left + across * (i + 0.5), size.width, letter / 2),
    gaps,
    radius: Math.min(2 * k, Math.max(0, Math.min(across, down) / 4 - 1)),
    letter: sizes.find(fits) ?? 0,
  }
}

function namedOf(widths: readonly number[], middle: (i: number) => number, end: number, space: number): Set<number> {
  const all = [...widths.keys()]
  const touches = (each: number) =>
    all.some((i) => i % each === 0 && middle(i) + widths[i] / 2 + space > middle(i + each) - widths[i + each] / 2)
  let each = 1
  while (each < all.length && touches(each)) each++
  return new Set(
    all.filter((i) => i % each === 0 && middle(i) - widths[i] / 2 > -1 && middle(i) + widths[i] / 2 < end + 1),
  )
}
