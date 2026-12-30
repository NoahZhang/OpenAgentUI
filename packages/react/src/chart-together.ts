/**
 * Rows that share one place in a picture: a slice of a pie, a stage of a funnel, a cell of a heat map, a column of a group, a
 * corner of a radar, a day of a line. Each of these stands for one number, but the library draws all rows, over each other or
 * far apart, or only the last one. So they are put together first, the way that the document should have done it: added up, or
 * averaged where a total says nothing.
 */
import { cornerOf, cornersIn } from './chart-around.ts'
import { digitsOf } from './format.ts'

type Row = Record<string, unknown>

/** What was done with several numbers. */
export type How = 'sum' | 'mean'

/** What is drawn in one place. */
export interface Item {
  value: number
  /** Which of several measures it is, counted from zero. */
  measure?: number
  /** The number of its row. The rows that are made here come after those of the data. */
  $row: number
  /** Where several rows are in it: what was done with them, and how many they are. */
  how?: How
  of?: number
}

/** So much per something, or compared with something, or marks, or what a gauge says. Two days with 80% are no day with 160%. */
const UNIT =
  /[%‰°℃℉/每倍岁]|百分|分贝|^(分|颗?星级?|points?|pts|marks?|stars?)$|\b(per|dB|mph|bpm|rpm|fps|ppm|mmHg|[hkM]Pa|[km]?V|[kMG]?Hz)\b/i
/** At the end of a name, or with nothing but a unit behind it. So a thermometer (温度计) has no temperature. */
const END = '(?=$|[\\s(（])'
const NAME = new RegExp(
  [
    '率|均|中位|指数|评分|排名|等级|百分|价格|单价|[占同环]比|比[例重]|增速|[增涨跌降]幅',
    // All prices but the total, and all degrees but lengths and amounts. Reviews (评价) are no prices.
    `(^|[^总评代造差])价${END}|[^长额季年月]度${END}|[比速温龄]${END}|([得打总]分|(^|[^积学])分数|成绩)${END}`,
    // What a gauge says at some moment.
    `(压力?|[水液潮油]位|体重|身高|海拔|血[糖氧]|延迟|时延|响应时间)${END}`,
    '\\b(average|avg|mean|median|rate|ratio|share|percent|percentage|pct|price|rating|score|rank|level|index|growth|age)\\b',
    '\\b(temperature|temp|humidity|density|speed|latency|occupancy|utili[sz]ation|efficiency|satisfaction)\\b',
    '\\b(pressure|voltage|altitude|elevation|height|depth|glucose|body weight|response time)\\b',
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

/** What is measured: the field with the numbers, and whether these make a total. */
export interface Measure {
  field: string
  adds: boolean
}

/**
 * One item for each measure in each place, in the order in which they come first. `made` has a row for each place where
 * several rows meet: all that these have in common, and their numbers as they are drawn. That is what a press picks there.
 * `how` is what was done with the numbers, if it is the same for all of them.
 */
export function together<T extends Item>(
  items: readonly T[],
  rows: readonly Row[],
  placeOf: (item: T) => string,
  measures: readonly Measure[],
): { items: T[]; made: Row[]; how?: How } {
  const places = new Map<string, T[]>()
  for (const item of items) {
    const place = placeOf(item)
    places.get(place)?.push(item) ?? places.set(place, [item])
  }
  const made: Row[] = []
  /** What is drawn for the first item of its kind. All others are in that one. */
  const drawn = new Map<T, T>()
  for (const own of places.values()) {
    const kinds = measures.map((_, i) => own.filter((d) => (d.measure ?? 0) === i))
    if (kinds.every((kind) => kind.length < 2)) {
      for (const d of own) drawn.set(d, d)
      continue
    }
    const row = common([...new Set(own.map((d) => rows[d.$row]))])
    const $row = rows.length + made.push(row) - 1
    kinds.forEach((kind, i) => {
      const [first] = kind
      if (!first) return
      const { field, adds } = measures[i]
      const sum = kind.reduce((so, d) => so + d.value, 0)
      const mean = sum / kind.length
      // An average has no end of digits. It has as many as are written.
      const value = adds ? exact(sum) : Number(mean.toFixed(digitsOf(mean)))
      const several = { value, how: adds ? 'sum' : 'mean', of: kind.length } as const
      const all: T = { ...first, $row, ...(kind.length > 1 ? several : {}) }
      row[field] = all.value
      drawn.set(first, all)
    })
  }
  const all = items.flatMap((d) => drawn.get(d) ?? [])
  const hows = new Set(all.flatMap((d) => d.how ?? []))
  return { items: all, made, how: hows.size === 1 ? [...hows][0] : undefined }
}

/** An average has more digits than there is room for. One after the point is enough, or as many as say something. */
export const digitsIn = ({ value, how }: Pick<Item, 'value' | 'how'>) =>
  how === 'mean' ? Math.min(digitsOf(value), Math.max(1, 1 - Math.floor(Math.log10(Math.abs(value))))) : digitsOf(value)

/** Averages next to each other have the same digits: 43.3 and 65.0. For all other numbers, these are up to the format. */
export function digitsFor(data: readonly Partial<Item>[]): (item?: Partial<Item>) => number | undefined {
  const averages = data.filter((d): d is Item => d?.how === 'mean')
  const most = averages.reduce((digits, d) => Math.max(digits, digitsIn(d)), 0)
  return (item) => (item?.how === 'mean' ? most : undefined)
}

type Say = (how: How, of: number) => string

const words = (...all: unknown[]) => all.filter(Boolean).join(' · ')

/** What there is to say about all numbers in one box, and nothing if that is not the same. */
function saidOfAll<T extends Item>(data: readonly T[], boxOf: (d: T) => unknown, say: Say) {
  const boxes = new Map<unknown, Set<string>>()
  for (const d of data) {
    const said = d.how ? say(d.how, d.of!) : ''
    boxes.get(boxOf(d))?.add(said) ?? boxes.set(boxOf(d), new Set([said]))
  }
  return (box: unknown) => {
    const [said, ...others] = boxes.get(box) ?? []
    return others.length ? undefined : said
  }
}

/**
 * The box at the mouse says so where a number is about several rows. The first line in it is the one with the number. Beside
 * `lines`, the box is about all of them at one time, and its title says so, unless they differ.
 */
export function sayHow(options: any, say: Say, lines: readonly (Item & { time?: unknown })[] = []): void {
  const ofAll = saidOfAll(lines, (d) => d.time, say)
  for (const part of [options, ...(options.children ?? [])]) {
    const [first, ...others] = part.tooltip?.items ?? []
    if (typeof first !== 'function') continue
    const named = (d: Item & { time?: unknown }, ...rest: unknown[]) => {
      const line = first(d, ...rest)
      return d.how && ofAll(d.time) === undefined ? { ...line, name: words(line.name, say(d.how, d.of!)) } : line
    }
    const title = lines.length ? { title: ({ time }: Row) => words(time, ofAll(time)) } : {}
    part.tooltip = { ...part.tooltip, ...title, items: [named, ...others] }
  }
}

/**
 * Around a radar, the box is about all corners of a line. Where they are about several rows, its title says so, or every
 * corner does if they differ. It does not list a corner that the line lacks.
 */
export function sayHowAround(
  options: any,
  data: readonly (Item & { name?: unknown; group?: unknown })[],
  say: Say,
): void {
  const ofAll = saidOfAll(data, ({ group = '' }) => group, say)
  const all = new Map(data.map((d) => [cornerOf(d), d]))
  const corner = (name: string) => (line: Row) => {
    const d = all.get(cornerOf({ group: line.group, name }))
    if (!d) return { there: false }
    const alone = d.how && ofAll(line.group) === undefined
    return { name: alone ? words(name, say(d.how!, d.of!)) : name, value: d.value, about: name, there: true }
  }
  for (const mark of options.children ?? [options]) {
    if (!Array.isArray(mark.encode?.position)) continue
    const title = ({ group }: Row) => words(group, ofAll(group))
    mark.tooltip = { ...mark.tooltip, title, items: cornersIn(mark).map(corner) }
    const tooltip = { ...mark.interaction?.tooltip, filter: ({ there }: Row) => there }
    mark.interaction = { ...mark.interaction, tooltip }
  }
}
