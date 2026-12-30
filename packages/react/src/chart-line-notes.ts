/**
 * The notes in a chart of lines or areas. The library looks for a place in the plot for each of them. Where lines end close
 * to each other, that puts the notes on the lines and on each other, and in any order. So these stand beside the ends, one
 * below the other, in the order of the lines. And where several points have the highest number, one note is enough.
 */
import { cornerOf, type Point } from './chart-areas.ts'
import { type Off, someOff } from './chart-legend.ts'
import { AWAY, PAD, TALL } from './chart-note-column.ts'
import { legendGoes, type Margin, placesFor } from './chart-note-places.ts'
import { pictureOf } from './chart-notes.ts'
import { notes } from './chart-numbers.ts'
import { type Box, cut, LETTERS, legendRows, type Ruler } from './chart-room.ts'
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

/**
 * A note turns the layers of a stack pale that it is not about. The library asks every shape for the row of the note, but a
 * layer can have several of them, and all go with it.
 */
export function noteOnLayer(part: any, rows: readonly Record<string, unknown>[]): void {
  const { opacity } = part.style ?? {}
  if (typeof opacity !== 'function') return
  const layers = new Map<unknown, unknown[]>()
  for (const d of rows) layers.get(d.group)?.push(d) ?? layers.set(d.group, [d])
  // A line comes with all of its rows, and a dot with its own.
  const layerOf = (d: any) => layers.get([d].flat()[0].group)
  part.style = { ...part.style, opacity: (d: unknown, ...rest: unknown[]) => opacity(layerOf(d), ...rest) }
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
  off?: Off
}

/**
 * Takes the notes at the ends of several lines out of the hands of the library. Each stands beside its end, and shares a
 * column with those of ends close to it. At the end of the axis, that column is beside the plot. Returns what has to stay
 * free for the notes at the right of the plot, or nothing if there are not several. Without room for both, it also takes
 * away the legend.
 */
export function endsBeside(options: any, about: Ends, size: Box, letter: number, wide: Ruler): number | undefined {
  const { times, beside, layers, behind, off } = about
  const notes: { label: any; group: string; at: number }[] = (options.children ?? [])
    .filter((part: any) => typeof part.type === 'function' && part.labels?.length)
    .map(({ labels, data: [{ group, time }] }: any) => ({ label: labels[0], group, at: times.indexOf(time) }))
  if (notes.length < 2) return
  const names = notes.map(({ group }) => group)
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
  /** What has to be free at the right for notes beside this place. */
  const marginFor = (at: number, widest: number) => {
    const free = (end - at + beside) / places
    // In whole letters, so that the plot does not tremble while a slider changes the numbers.
    const need = away + Math.ceil(widest / letter) * letter + 2
    return widest ? Math.max(8, free < 1 ? Math.ceil((need - free * width) / (1 - free)) : 0) : 0
  }
  let margin = 0
  let widest = 0
  let whole = true
  for (const [column, { at, labels }] of columns.entries()) {
    const free = (end - at + beside) / places
    const most = Math.max(MOST * size.width, free * width) - away
    const widths = labels.map((label) => {
      const text = String(label.text())
      const said = shortNote(text, most, wide)
      whole &&= said === text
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
        fontSize: letter,
        lineHeight: TALL * letter,
        wordWrap: false,
        textAlign: 'left',
        textBaseline: 'middle',
        dy: 0,
        connectorLineWidth: Math.max(1, letter / 12),
        connectorStrokeOpacity: 0.7,
      })
      return wide(said)
    })
    margin = Math.max(margin, marginFor(at, Math.max(...widths)))
    widest = Math.max(widest, ...widths)
  }
  if (!margin) return

  const legends = [options, ...options.children].filter((part) => part.legend?.color)
  const atEnd = columns[0].at === end
  // Half a name needs the whole one in the legend.
  if (legends.length && atEnd && whole && !(off && someOff(names, off))) {
    const counts = columns.map(({ labels }) => labels.length)
    const long = beside > 0 && wide(String(times[end])) / 2 > away
    const x = size.width - margin + away
    const { rows } = legendRows(names, size.width, letter, wide)
    if (legendGoes(counts, rows, { x, height: size.height, long }, letter)) {
      for (const part of legends) part.legend = false
      margin = Math.max(margin, marginFor(end, widest))
    }
  }

  const step = () => (all: any[], context: any) => {
    const shown = all.filter(({ attributes }) => attributes.column !== undefined && attributes.text)
    if (!shown.length) return all
    const corner = cornerOf(shown[0])
    const [left, top] = corner
    const shapes: any[] = context.canvas.document.getElementsByClassName('element')
    const colors = new Map(shapes.flatMap(({ __data__: d }) => (d?.color ? [[d.data?.group, d.color]] : [])))
    const ends = shown.flatMap((note, i) => {
      const { text, column, datum, dependentElement } = note.attributes
      // Nowhere, if the line is switched off.
      const at: Point | undefined = dependentElement?.__data__.points[0]
      const { group, value } = datum
      // Those that end at one place go by the legend, and in a stack from the top to the bottom.
      const rank = layers ? -layers.indexOf(group) : i
      return at
        ? [{ note, at: [at[0] + left, at[1] + top] as const, group, value, rank, column, width: wide(text) }]
        : []
    })
    if (!ends.length) return all
    ends.sort((a, b) => a.at[1] - b.at[1] || a.rank - b.rank)
    const x = left + context.coordinate.getSize()[0] * (1 - beside / places) + away
    const free: Margin | undefined = atEnd ? { x, top, right: size.width - 1, bottom: size.height - 1 } : undefined
    const found = placesFor(ends, pictureOf(context, corner, size, letter), free, letter)
    for (const [i, { note, group }] of ends.entries()) {
      const place = found[i]
      const line = note.getElementById('connector')
      const { text } = note.attributes
      const said = place?.apart ? shortNote(text, ((size.width - 1 - place.x) * letter) / place.letter, wide) : text
      if (!place || !said) {
        note.attr({ text: '' })
        line.setAttribute('d', [])
        continue
      }
      const { side, x, middle, tall, letter: own, way, apart } = place
      const [start, stop] = way.map((p) => [p[0] - x, p[1] - middle])
      note.attr({ text: said, x: x - left, y: middle - top, textAlign: side > 0 ? 'left' : 'right' })
      note.attr({ fontSize: own, lineHeight: TALL * own, backgroundPadding: [(tall - TALL * own) / 2, PAD * own] })
      note.attr({ connector: true, connectorPoints: [stop, stop], connectorStroke: colors.get(group) })
      // As thick as the line that it is a piece of.
      if (apart) note.attr({ connectorLineWidth: 2.5 * Math.max(1, letter / LETTERS), connectorStrokeOpacity: 1 })
      line.setAttribute('d', [
        ['M', ...start],
        ['L', ...stop],
      ])
    }
    return all
  }
  options.labelTransform = [...(options.labelTransform ?? []), { type: step }]
  return margin
}
