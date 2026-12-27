/**
 * The notes in a chart of lines or areas. The library looks for a place in the plot for each of them. Where lines end close
 * to each other, that puts the notes on the lines and on each other, and in any order. So these stand beside the ends, one
 * below the other, in the order of the lines. And where several points have the highest number, one note is enough.
 */
import { type Area, cornerOf, type Point } from './chart-areas.ts'
import { AWAY, type Column, columnNear, inColumn, lineTo, PAD, TALL, under, type Way } from './chart-note-column.ts'
import { pictureOf } from './chart-notes.ts'
import { notes } from './chart-numbers.ts'
import { type Box, cut, type Ruler } from './chart-room.ts'
import type { Item } from './chart-together.ts'
import type { Format } from './format.ts'
import type { Words } from './words/index.ts'

type Dot = Item & { time?: unknown; group?: string }

/** More dots than this are a mess, and along an axis with more places, those of neighbours run into each other. */
const FEW = 30

/**
 * What the notes are about, in the form that the library wants it. By itself it writes one beside every point with the
 * highest number: ten times "Lowest 0" for ten days without rain. All of these have dots here, but those that follow each
 * other share a note, and so does what lies within a quarter of the axis from there. `times` is the order along the axis.
 */
export function notesOnLines(
  mark: 'mean' | 'max' | 'min' | 'last' | undefined,
  points: readonly Dot[],
  times: readonly unknown[],
  words: Pick<Words, 'note'>,
  format: Format,
): Record<string, unknown>[] | undefined {
  const all = notes(mark, points, words, format)
  if (!all || (mark !== 'max' && mark !== 'min')) return all
  const most = points.map((d) => d.value).reduce((a, b) => (mark === 'max' ? Math.max(a, b) : Math.min(a, b)))
  /** Points with this number, as long as a line stays there. */
  const runs: Dot[][] = []
  const open = new Map<unknown, Dot[] | undefined>()
  for (const d of points) {
    const run = d.value === most ? (open.get(d.group) ?? []) : undefined
    if (run && !run.length) runs.push(run)
    run?.push(d)
    open.set(d.group, run)
  }
  const few = times.length <= FEW
  /** The library hangs a note in the middle of its points. Of an even number, that is between two of them. */
  const middleOf = (run: Dot[]) => run.slice((run.length - 1) >> 1, few ? (run.length >> 1) + 1 : (run.length + 1) >> 1)
  const places = new Map(times.map((time, i) => [time, i]))
  const placeOf = (run: Dot[]) => places.get(middleOf(run)[0].time) ?? 0
  const noted: Dot[][] = []
  let next = Number.NEGATIVE_INFINITY
  for (const run of runs.sort((a, b) => placeOf(a) - placeOf(b))) {
    if (placeOf(run) < next) continue
    noted.push(middleOf(run))
    next = placeOf(run) + times.length / 4
  }
  const dots = new Set(runs.flatMap((run) => (few ? run : [run[0], run[run.length - 1]])))
  if (dots.size > FEW) dots.clear()
  for (const d of noted.flat()) dots.delete(d)
  const about = (some: Iterable<Dot>) => ({
    type: 'highlight',
    data: Array.from(some, ({ $row, group }) => ({ $row, ...(group === undefined ? {} : { group }) })),
  })
  return [...(dots.size ? [about(dots)] : []), ...noted.map((some) => ({ ...about(some), label: all[0].label }))]
}

/** Lines that end closer to each other than this have their notes in the same column. In letters. */
const CLOSE = 3
/** The notes and the way to them take no more of the width than this, unless the lines end far from the right. */
const MOST = 0.4

/** "A very long na…: 60". The number stays whole. It stands alone where a name has no room, and else there is no note. */
export function shortNote(note: string, room: number, wide: Ruler): string {
  if (wide(note) <= room) return note
  const at = note.lastIndexOf(': ')
  const [name, number] = [note.slice(0, at), note.slice(at + 2)]
  const left = room - wide(`: ${number}`)
  if (left >= 2 * wide('…')) return `${cut(name, left, wide)}: ${number}`
  return wide(number) <= room ? number : ''
}

/** What is known about a chart before it is drawn. */
export interface Ends {
  /** The places along the axis. */
  times: readonly unknown[]
  /** From the edge of the plot to the first and the last of them, where the next one is 1 further. */
  beside: number
  /** What lies on what in a stack, from the bottom to the top. */
  layers?: readonly string[]
  /** The colour behind the chart. */
  behind: string
}

/**
 * Takes the notes at the ends of several lines out of the hands of the library. Each stands beside its end, and shares a
 * column with those of ends close to it. At the end of the axis, that column is beside the plot. Returns what has to stay
 * free for the notes at the right of the plot, or nothing if there are not several.
 */
export function endsBeside(options: any, about: Ends, size: Box, letter: number, wide: Ruler): number | undefined {
  const { times, beside, layers, behind } = about
  const notes: { label: any; at: number }[] = (options.children ?? [])
    .filter((part: any) => typeof part.type === 'function' && part.labels?.length)
    .map((part: any) => ({ label: part.labels[0], at: times.indexOf(part.data[0].time) }))
  if (notes.length < 2) return
  const end = times.length - 1
  // The numbers along the axis take some of the width, and nobody knows yet how much.
  const width = 0.8 * size.width
  const places = end + 2 * beside || 1
  /** From the right to the left, each with the last of its ends. */
  const columns: { at: number; labels: any[] }[] = []
  for (const { label, at } of notes.sort((a, b) => b.at - a.at)) {
    const before = columns.at(-1)
    if (before && ((before.at - at) / places) * width < CLOSE * letter) before.labels.push(label)
    else columns.push({ at, labels: [label] })
  }
  const away = AWAY * letter
  let margin = 0
  for (const [column, { at, labels }] of columns.entries()) {
    const free = (end - at + beside) / places
    const most = Math.max(MOST * size.width, free * width) - away
    let widest = 0
    for (const label of labels) {
      const said = shortNote(String(label.text()), most, wide)
      widest = Math.max(widest, wide(said))
      // When the legend switches off a line, the engine uses its label for another note, with all that this one does not say.
      Object.assign(label, {
        text: () => said,
        column,
        annotationInside: true, // the library leaves these alone
        background: at < end, // other lines may be behind it
        backgroundFill: behind,
        backgroundFillOpacity: 0.9,
        backgroundStroke: 'none',
        backgroundPadding: [0, PAD * letter],
        lineHeight: TALL * letter,
        wordWrap: false,
        textAlign: 'left',
        textBaseline: 'middle',
        dy: 0,
        connectorLineWidth: Math.max(1, letter / 12),
        connectorStrokeOpacity: 0.7,
      })
    }
    // In whole letters, so that the plot does not tremble while a slider changes the numbers.
    const need = away + Math.ceil(widest / letter) * letter + 2
    if (widest) margin = Math.max(margin, 8, free < 1 ? Math.ceil((need - free * width) / (1 - free)) : 0)
  }
  if (!margin) return

  const step = () => (all: any[], context: any) => {
    const shown = all.filter(({ attributes }) => attributes.column !== undefined && attributes.text)
    if (!shown.length) return all
    const corner = cornerOf(shown[0])
    const [left, top] = corner
    const picture = pictureOf(context, corner, size, letter)
    const { room, names } = picture
    const shapes: any[] = context.canvas.document.getElementsByClassName('element')
    const colors = new Map(shapes.flatMap(({ __data__: d }) => (d?.color ? [[d.data?.group, d.color]] : [])))
    const ends = shown.flatMap((note, i) => {
      // Nowhere, if the line is switched off.
      const at: Point | undefined = note.attributes.dependentElement?.__data__.points[0]
      const { group, value } = note.attributes.datum
      // Those that end at one place go by the legend, and in a stack from the top to the bottom.
      const rank = layers ? -layers.indexOf(group) : i
      const width = wide(note.attributes.text)
      return at ? [{ note, at: [at[0] + left, at[1] + top] as const, group, value, rank, width }] : []
    })
    // The next notes keep away from these, and from the lines to them.
    const papers: Area[] = []
    const ways: Way[] = []
    // The line along the axis stays whole.
    const plot = { ...picture, numbers: papers, room: { ...room, bottom: room.bottom - letter / 4 } }

    /** Below the legend, and above the names along the axis that reach that far. */
    function besidePlot(here: typeof ends): Column {
      const x = Math.max(...here.map((end) => end.at[0])) + away
      const from = Math.max(1, ...names.filter((name) => name.bottom <= top).map((name) => name.bottom))
      const below = names.filter((name) => name.top > top && name.right > x - letter / 4)
      const to = Math.min(size.height - 1, ...below.map((name) => name.top))
      const tall = TALL * letter
      // Without room for all, the smallest ones are only in the legend and in the box at the mouse.
      const most = Math.max(0, Math.floor((to - from) / tall))
      const kept = new Set([...here].sort((a, b) => b.value - a.value).slice(0, most))
      const wanted = here.filter((end) => kept.has(end)).map((end) => end.at[1])
      const middles = inColumn(wanted, tall, from, to)
      return { side: 1, x, middles: here.map((end) => (kept.has(end) ? middles.shift() : undefined)) }
    }

    for (const [k, { at }] of columns.entries()) {
      const here = ends.filter(({ note }) => note.attributes.column === k)
      if (!here.length) continue
      here.sort((a, b) => a.at[1] - b.at[1] || a.rank - b.rank)
      const others = ends.filter((end) => !here.includes(end)).map((other) => other.at)
      const widths = here.map((one) => one.width)
      const points = here.map((one) => one.at)
      const column = at === end ? besidePlot(here) : columnNear(points, widths, plot, { others, ways }, letter)
      const { x, side } = column
      for (const [i, { note, at, group, width }] of here.entries()) {
        const y = column.middles[i]
        if (y === undefined) {
          note.attr({ text: '' })
          note.getElementById('connector').setAttribute('d', [])
          continue
        }
        const way = lineTo(at, column, y, letter)
        const [start, stop] = way.map((p) => [p[0] - x, p[1] - y])
        note.attr({ x: x - left, y: y - top, textAlign: side > 0 ? 'left' : 'right' })
        note.attr({ connector: true, connectorPoints: [stop, stop], connectorStroke: colors.get(group) })
        note.getElementById('connector').setAttribute('d', [
          ['M', ...start],
          ['L', ...stop],
        ])
        papers.push(under(column, y, width, letter))
        ways.push(way)
      }
    }
    return all
  }
  options.labelTransform = [...(options.labelTransform ?? []), { type: step }]
  return margin
}
