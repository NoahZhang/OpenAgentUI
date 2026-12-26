/**
 * Rows that share one place in a picture: a slice of a pie, a stage of a funnel, a cell of a heat map. Each of these stands
 * for one number, but the library draws all rows, over each other or far apart. So they are put together first, the way that
 * the document should have done it: added up, or averaged where a total says nothing.
 */
import { digitsOf } from './format.ts'

type Row = Record<string, unknown>

/** What was done with several numbers. */
export type How = 'sum' | 'mean'

/** What is drawn in one place. */
export interface Item {
  value: number
  /** The number of its row. The rows that are made here come after those of the data. */
  $row: number
  /** Where several rows are in it: what was done with them, and how many they are. */
  how?: How
  of?: number
}

/** So much per something, or compared with something. Two days with 80% are no day with 160%. */
const UNIT = /[%‰°℃℉/每倍岁]|百分|分贝|\b(per|dB|mph|bpm|rpm|fps|ppm|hPa)\b/i
/** At the end of a name, or with nothing but a unit behind it. So a thermometer (温度计) has no temperature. */
const END = '(?=$|[\\s(（])'
const NAME = new RegExp(
  [
    '率|均|中位|指数|评分|排名|等级|百分|价格|单价|[占同环]比|比[例重]|增速|[增涨跌降]幅',
    // All prices but the total, and all degrees but lengths and amounts. Reviews (评价) are no prices.
    `(^|[^总评代造差])价${END}|[^长额季年月]度${END}|[比速温龄]${END}`,
    '\\b(average|avg|mean|median|rate|ratio|share|percent|percentage|pct|price|rating|score|rank|level|index|growth|age)\\b',
    '\\b(temperature|temp|humidity|density|speed|latency|occupancy|utili[sz]ation|efficiency|satisfaction)\\b',
    '\\b(ctr|cvr|cpc|cpm|cpa|roi|roas|arpu|nps|bmi|ph|aqi)\\b',
  ].join('|'),
  'i',
)

/** Whether numbers of this kind make a total. `names` are all that we know about them. */
export function addsUp(unit: string | undefined, names: readonly string[]): boolean {
  // avgPrice and avg_price are two words each. A total price is no price for one thing.
  const apart = (name: string) =>
    name
      .replace(/([a-z\d])([A-Z])/g, '$1 $2')
      .replaceAll('_', ' ')
      .replace(/total price/i, 'total')
  return !UNIT.test(unit ?? '') && !names.some((name) => NAME.test(apart(name)))
}

/**
 * Whoever draws a pie says that its numbers make a whole. But 300% are several of them, such as one for every year. Those
 * are averaged if every slice is in all of them. A slice that only one year has would get too much of the pie.
 */
export function makeOneWhole(slices: readonly (Item & { category?: unknown })[], unit?: string): boolean {
  if (!unit?.includes('%') || slices.reduce((sum, d) => sum + d.value, 0) <= 101) return true
  const rows = new Map<unknown, number>()
  for (const { category } of slices) rows.set(category, (rows.get(category) ?? 0) + 1)
  return new Set(rows.values()).size > 1
}

/** 0.1 + 0.2 is 0.3. */
export const exact = (sum: number) => Number(sum.toPrecision(12))

/** What several rows have in common. The year may be a number in one of them, and text in the next. */
function common([first, ...others]: readonly Row[]): Row {
  const said = (v: unknown) => (typeof v === 'object' ? JSON.stringify(v) : String(v))
  return Object.fromEntries(Object.entries(first).filter(([key, v]) => others.every((r) => said(r[key]) === said(v))))
}

/**
 * One item for each place, in the order in which they come first. `made` has a row for each of those that several rows are
 * in: all that these have in common, and their number as it is drawn. That is what a press on it picks. `how` is what was
 * done with their numbers, if it is the same for all of them.
 */
export function together<T extends Item>(
  items: readonly T[],
  rows: readonly Row[],
  placeOf: (item: T) => string,
  fieldOf: (item: T) => string,
  adds: (field: string) => boolean,
): { items: T[]; made: Row[]; how?: How } {
  const places = new Map<string, T[]>()
  for (const item of items) {
    const place = placeOf(item)
    places.get(place)?.push(item) ?? places.set(place, [item])
  }
  const made: Row[] = []
  const all = [...places.values()].map((own) => {
    const [first] = own
    if (own.length === 1) return first
    const field = fieldOf(first)
    const how: How = adds(field) ? 'sum' : 'mean'
    const sum = own.reduce((so, d) => so + d.value, 0)
    const mean = sum / own.length
    // An average has no end of digits. It has as many as are written.
    const value = how === 'sum' ? exact(sum) : Number(mean.toFixed(digitsOf(mean)))
    made.push({ ...common(own.map((d) => rows[d.$row])), [field]: value })
    return { ...first, value, $row: rows.length + made.length - 1, how, of: own.length }
  })
  const hows = new Set(all.flatMap((d) => d.how ?? []))
  return { items: all, made, how: hows.size === 1 ? [...hows][0] : undefined }
}

/** The box at the mouse says so where a number is about several rows. The first line in it is the one with the number. */
export function sayHow(options: any, say: (how: How, of: number) => string): void {
  for (const part of [options, ...(options.children ?? [])]) {
    const [first, ...others] = part.tooltip?.items ?? []
    if (typeof first !== 'function') continue
    const named = (d: Item, ...rest: unknown[]) => {
      const line = first(d, ...rest)
      return d.how ? { ...line, name: [line.name, say(d.how, d.of!)].filter(Boolean).join(' · ') } : line
    }
    part.tooltip = { ...part.tooltip, items: [named, ...others] }
  }
}
