/**
 * The notes in a chart of lines or areas. The library looks for a place in the plot for each of them. Where lines end close
 * to each other, that puts the notes on the lines and on each other, and in any order. So these stand beside the plot, one
 * below the other, in the order of the lines. And where several points have the highest number, one note is enough.
 */
import { areaOf, cornerOf, type Point, seen } from './chart-areas.ts'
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

/** The height of a note, and from the end of a line to its note. Both in letters. */
const TALL = 1.3
const AWAY = 1.7
/** The notes and the way to them take no more of the width than this. */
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

/**
 * Where the middles of the notes are, each as near to the end of its line as the others allow. `wanted` goes from the top
 * to the bottom, and there has to be room for all of them.
 */
export function inColumn(wanted: readonly number[], tall: number, from: number, to: number): number[] {
  // Without the height of the notes above it, all that a note has to do is to stay below them. The ones that would change
  // places meet half way.
  const heaps: { sum: number; count: number }[] = []
  for (const [i, y] of wanted.entries()) {
    let heap = { sum: y - i * tall, count: 1 }
    for (let last = heaps.at(-1); last && last.sum / last.count > heap.sum / heap.count; last = heaps.at(-1)) {
      heap = { sum: heap.sum + last.sum, count: heap.count + last.count }
      heaps.pop()
    }
    heaps.push(heap)
  }
  const [first, last] = [from + tall / 2, to - tall * (wanted.length - 0.5)]
  return heaps
    .flatMap(({ sum, count }) => Array<number>(count).fill(Math.max(first, Math.min(last, sum / count))))
    .map((y, i) => y + i * tall)
}

/** What is known about a chart before it is drawn. */
export interface Ends {
  /** The last place along the axis. Lines that end before it keep their notes in the plot. */
  last: unknown
  /** From there to the edge of the plot, as a part of its width. */
  beside: number
  /** What lies on what in a stack, from the bottom to the top. */
  layers?: readonly string[]
}

/**
 * Takes the notes at the end of the axis out of the hands of the library. Returns what has to stay free for them at the
 * right of the plot, or nothing if there are not several.
 */
export function endsBeside(options: any, about: Ends, size: Box, letter: number, wide: Ruler): number | undefined {
  const { last, beside, layers } = about
  const labels: any[] = []
  for (const part of options.children ?? [])
    for (const label of (typeof part.type === 'function' && part.labels) || []) {
      // When the legend switches off a line, the engine uses its label for another note, with all that this one does not say.
      Object.assign(label, { beside: false, annotationInside: false })
      if (part.data?.[0]?.time === last) labels.push(label)
    }
  if (labels.length < 2) return
  const away = AWAY * letter
  let widest = 0
  for (const label of labels) {
    const said = shortNote(String(label.text()), MOST * size.width - away, wide)
    widest = Math.max(widest, wide(said))
    Object.assign(label, {
      text: () => said,
      beside: true,
      annotationInside: true, // the library leaves these alone
      background: false,
      wordWrap: false,
      textAlign: 'left',
      textBaseline: 'middle',
      dy: 0,
      connectorLineWidth: Math.max(1, letter / 12),
      connectorStrokeOpacity: 0.7,
    })
  }
  if (!widest) return
  const step =
    () =>
    (all: any[], { canvas }: any) => {
      /** Nowhere, if the line is switched off. */
      const endOf = (note: any): Point | undefined => note.attributes.dependentElement?.__data__.points[0]
      const ends = all
        .filter(({ attributes }) => attributes.beside && attributes.text)
        .flatMap((note, i) => {
          const at = endOf(note)
          const { group, value } = note.attributes.datum
          // Those that end at one place go by the legend, and in a stack from the top to the bottom.
          return at ? [{ note, at, group, value, rank: layers ? -layers.indexOf(group) : i }] : []
        })
      if (!ends.length) return all
      const shapes = (name: string): any[] => canvas.document.getElementsByClassName(name)
      const areas = (...names: string[]) => names.flatMap(shapes).filter(seen).map(areaOf)
      const colors = new Map(
        shapes('element').flatMap(({ __data__: d }) => (d?.color ? [[d.data?.group, d.color]] : [])),
      )
      const [left, top] = cornerOf(ends[0].note)
      const x = Math.max(...ends.map(({ at }) => at[0])) + away
      const above = areas('g2-legend-item', 'navigator-controller').map((legend) => legend.bottom)
      const below = areas('g2-axis-label-item').filter((name) => name.right > left + x - letter / 4)
      const from = Math.max(1, ...above) - top
      const to = Math.min(size.height - 1, ...below.map((name) => name.top)) - top
      const tall = TALL * letter
      // Without room for all, the smallest ones are only in the legend and in the box at the mouse.
      const kept = [...ends].sort((a, b) => b.value - a.value).slice(0, Math.max(0, Math.floor((to - from) / tall)))
      kept.sort((a, b) => a.at[1] - b.at[1] || a.rank - b.rank)
      const wanted = kept.map(({ at }) => at[1])
      const middles = inColumn(wanted, tall, from, to)
      for (const { note } of ends.filter((end) => !kept.includes(end))) {
        note.attr({ text: '' })
        note.getElementById('connector').setAttribute('d', [])
      }
      for (const [i, { note, at, group }] of kept.entries()) {
        const y = middles[i]
        const start = [at[0] - x + 0.6 * letter, at[1] - y]
        const stop = [-0.35 * letter, 0]
        note.attr({ x, y, connector: true, connectorPoints: [stop, stop], connectorStroke: colors.get(group) })
        note.getElementById('connector').setAttribute('d', [
          ['M', ...start],
          ['L', ...stop],
        ])
      }
      return all
    }
  options.labelTransform = [...(options.labelTransform ?? []), { type: step }]
  // In whole letters, so that the plot does not tremble while a slider changes the numbers.
  const need = away + Math.ceil(widest / letter) * letter + 2
  // The numbers along the axis take some of the width, and nobody knows yet how much.
  return Math.max(8, Math.ceil((need - 0.8 * size.width * beside) / (1 - beside)))
}
