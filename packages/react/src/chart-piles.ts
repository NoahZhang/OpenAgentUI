/**
 * Columns that have more than one row, and no group that tells these apart: a shop with a row for every day, for example.
 * The library draws all of them in one place, so the longest hides the others, and their numbers run into each other. Here
 * they lie on top of each other, each a part of one column, and the total stands at its end. Nothing is hidden, and every
 * part still knows its row. Shares, rates and averages make no total. They stand next to each other instead.
 */
import type { Box } from './chart-room.ts'
import { exact } from './chart-together.ts'
import { areYears, type Format } from './format.ts'
import type { Words } from './words/index.ts'

export interface Total {
  category: string
  value: number
}

export interface Bar extends Total {
  /** The number of its row. */
  $row: number
  /** The library stacks by this one, or puts next to each other what differs in it. */
  group?: string
  /** What its row is called, such as its day, where that tells the rows of every column apart. */
  part?: string
}

export interface Piles {
  several: 'piled' | 'beside'
  data: Bar[]
  /** One for each column, in the order along the axis. */
  totals: Total[]
  /** The words of the library for the two. */
  stack?: true
  group?: true
}

const columnsOf = (data: readonly Bar[]) => {
  const columns = new Map<string, Bar[]>()
  for (const d of data) columns.get(d.category)?.push(d) ?? columns.set(d.category, [d])
  return columns
}

/** From zero to the end of a column, in the order of the engine. What is zero has no length, unless there is nothing else. */
const outwards = (column: readonly Bar[]) => {
  const parts = column.filter((d) => d.value !== 0)
  if (!parts.length) return column.slice(0, 1)
  return parts[0].value < 0 ? parts.reverse() : parts
}

/** The first field with another name for every row of a column. */
function namedBy(data: readonly Bar[], rows: readonly Record<string, unknown>[], known: readonly string[]) {
  const fields = Object.keys(rows[data[0].$row]).filter((f) => !known.includes(f) && !/^id$/i.test(f))
  return fields.find((f) => {
    const names = data.map((d) => rows[d.$row][f])
    const all = new Set(data.map((d, i) => JSON.stringify([d.category, names[i]])))
    return all.size === data.length && (names.every((n) => typeof n === 'string' && n) || areYears(names))
  })
}

/**
 * What to draw where a column has several rows, and undefined where none has. `known` are the fields that the chart is
 * about, and `adds` says whether their numbers make a total.
 */
export function pilesOf(
  data: readonly Bar[],
  rows: readonly Record<string, unknown>[],
  known: readonly string[],
  adds: boolean,
): Piles | undefined {
  const columns = [...columnsOf(data)]
  if (columns.length === data.length) return
  const field = namedBy(data, rows, known)
  const named = (d: Bar, group: string): Bar =>
    field ? { ...d, group, part: String(rows[d.$row][field]) } : { ...d, group }
  const totals = columns.map(([category, own]) => ({
    category,
    value: exact(own.reduce((sum, d) => sum + d.value, 0)),
  }))
  // A column with gains and losses has two ends, and at neither of them is the total.
  const both = columns.some(([, own]) => own.some((d) => d.value < 0) && own.some((d) => d.value > 0))
  if (both || !adds) {
    const at = new Map(columns.flatMap(([, own]) => own.map((d, i) => [d, String(i)])))
    return { several: 'beside', data: data.map((d) => named(d, at.get(d)!)), totals, group: true }
  }
  return { several: 'piled', data: data.map((d) => named(d, '')), totals, stack: true }
}

/** Notes about whole columns if they are piles. Those of the library would be about one part. */
export function notesOnPiles(
  mark: 'mean' | 'max' | 'min' | 'last' | undefined,
  { several, data, totals }: Piles,
  { note }: Pick<Words, 'note'>,
  format: Format,
): Record<string, unknown>[] | undefined {
  if (!mark) return
  const all: (Total & { $row?: number })[] = several === 'piled' ? totals : data
  const values = all.map((d) => d.value)
  if (mark === 'mean') {
    const value = values.reduce((a, b) => a + b) / values.length
    return [{ type: 'path', data: { value }, label: note(mark, format.number(value)), style: { lineDash: [4, 4] } }]
  }
  const last = totals.at(-1)!.category
  const most = values.reduce((a, b) => (mark === 'max' ? Math.max(a, b) : Math.min(a, b)))
  const chosen = mark === 'last' ? [all.findLast((d) => d.category === last)!] : all.filter((d) => d.value === most)
  return chosen.flatMap(({ category, value, $row }): Record<string, unknown>[] => {
    const label = note(mark, format.number(value))
    if (several === 'beside') return [{ type: 'highlight', data: { $row }, label }]
    // All parts keep their colour, and the note hangs on the outermost one.
    const end = outwards(data.filter((d) => d.category === category)).at(-1)!
    return [
      { type: 'highlight', data: { category } },
      { type: 'highlight', data: { $row: end.$row }, label },
    ]
  })
}

interface Look {
  fontSize: number
  category10: readonly string[]
}

/** Changes what the library made of it for its engine. `mouse` knows the row that a press would pick, if there is one. */
export function drawPiles(
  options: any,
  { several, data, totals }: Piles,
  lying: boolean,
  look: Look,
  size: Box,
  words: { series?: string; unit?: string; total: string },
  format: Format,
  mouse: { row?: number },
): void {
  const views: any[] = [options, ...(options.children ?? [])]
  const mark = views.find((view) => view.type === 'interval')
  if (!mark) return
  const total = new Map(totals.map((t) => [t.category, t.value]))
  const columns = new Map([...columnsOf(data)].map(([category, own]) => [category, outwards(own)]))
  /** Whether it is one of several parts. */
  const shares = (d: Bar) => several === 'piled' && columns.get(d.category)!.length > 1

  const say = (value: unknown) => format.unit(value, words.unit)
  const items = [
    (d: Bar) => ({ name: d.part ?? words.series ?? d.category, value: say(d.value) }),
    (d: Bar) => ({ name: words.total, value: shares(d) ? say(total.get(d.category)) : '', color: 'transparent' }),
  ]
  mark.tooltip = { ...mark.tooltip, items }
  // Next to a column, the engine takes any part of it. Where the mouse is on none of them, only the total is left.
  const filter = (item: { value: string }, i: number, [, sum]: { value: string }[]) =>
    i ? item.value !== '' : mouse.row !== undefined || sum.value === ''
  for (const view of views) {
    // All rows are of one kind. So they have one colour, and there is nothing to explain.
    view.legend = false
    const color = view.scale?.color
    if (color?.range) view.scale = { ...view.scale, color: { ...color, range: [look.category10[0]] } }
    if (view.interaction?.tooltip) view.interaction = { ...view.interaction, tooltip: { filter } }
  }
  if (several === 'beside') return

  const ends = new Set([...columns.values()].map((own) => own.at(-1)!.$row))
  const atEnd = (d: Bar) => ends.has(d.$row)
  const [theirs] = mark.labels ?? []
  mark.labels = [{ ...theirs, transform: [], text: (d: Bar) => (atEnd(d) ? total.get(d.category) : ''), whole: shares }]

  // The axis is a little longer than the longest column, and has its names beside it.
  const longest = Math.max(...totals.map((t) => Math.abs(t.value))) || 1
  const pixels = (d: Bar) => (Math.abs(d.value) / longest) * 0.7 * (lying ? size.width : size.height)
  const parts = data.filter(shares)
  if (parts.reduce((sum, d) => sum + pixels(d), 0) / parts.length < (lying ? 2 : 1.2) * look.fontSize) {
    // They have no room for a number, and the edges between them would look like a bar code. So the outermost becomes as
    // long as the column and lies below the others. Nobody sees those any more, but the mouse still finds them.
    const wholeColumn = () => (rows: number[], m: any) => {
      const from = m.encode.y1.value.map((v: number, i: number) => (atEnd(m.data[i]) ? 0 : v))
      return [rows, { ...m, encode: { ...m.encode, y1: { ...m.encode.y1, value: from } } }]
    }
    mark.transform = [...mark.transform, { type: wholeColumn }]
    mark.style = {
      ...mark.style,
      fillOpacity: (d: Bar) => (atEnd(d) ? undefined : 0), // that of the theme, or none
      zIndex: (d: Bar) => (atEnd(d) ? -1 : 0),
      first: true, // both ends are round
      last: true,
    }
    return
  }
  mark.labels = [{ ...theirs, text: (d: Bar) => (shares(d) ? d.value : '') }, ...mark.labels]
  // The paper shows between two parts. Next to one that is thinner than that, it would only look torn.
  const gap = 0.15 * look.fontSize
  const open = new Set<number>()
  for (const own of columns.values())
    own.forEach((d, i) => {
      const next = own[i + 1]
      if (next && pixels(d) > 2 * gap && pixels(next) > gap) open.add(d.$row)
    })
  const inset = (down: boolean) => (d: Bar) => (d.value < 0 === down && open.has(d.$row) ? gap : 0)
  mark.style = {
    ...mark.style,
    [lying ? 'insetRight' : 'insetTop']: inset(false),
    [lying ? 'insetLeft' : 'insetBottom']: inset(true),
    minHeight: 0,
  }
}
