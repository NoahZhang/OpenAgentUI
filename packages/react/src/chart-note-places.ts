/**
 * Where all notes at the ends of lines stand. In a low chart, or with the large letters of a big screen, there is not
 * always room for them. Then they move closer together, and next their letters get smaller. What still has no place beside
 * its end stands beside the plot, with a piece of its line as in a legend. And a legend that takes the room of the notes
 * goes, because they say the same names.
 */
import type { Area, Point } from './chart-areas.ts'
import {
  type Column,
  columnNear,
  type Edge,
  inColumn,
  lineTo,
  PAD,
  TALL,
  TIGHT,
  under,
  type Way,
} from './chart-note-column.ts'
import { type Around, crosses } from './chart-notes.ts'
import { ROWS, scaleOf, TO_PLOT } from './chart-room.ts'

/** Letters become smaller step by step, but 12 pixels not smaller than 10. */
const SMALLER = [0.92, 0.84, 0.77, 0.7]
const LEAST = 10
const sizesFor = (letter: number) => [letter, ...SMALLER.map((by) => by * letter).filter((size) => size >= LEAST)]

/** The piece of a line before a note that is not beside the end of it, in letters. */
const PIECE = [1.15, 0.35]

/** The end of a line, and the note about it. */
export interface End {
  at: Point
  /** How wide the note is with letters of the full size. */
  width: number
  value: number
  /** From the right to the left. The notes of a column begin at one place. */
  column: number
}

/** What is free beside the plot. */
export interface Margin {
  /** Where the letters begin. */
  x: number
  /** Where the plot begins. The legend is above, and the names along the axis are below. */
  top: number
  /** The edges of the picture. */
  right: number
  bottom: number
}

export interface Place extends Edge {
  /** The middle of the note, its height, and the size of its letters. */
  middle: number
  tall: number
  letter: number
  /** The line to it, or only a piece of its own one if it stands beside the plot and that ends elsewhere. */
  way: Way
  apart: boolean
}

/** The size of the letters, and the height of a note in the plot. */
interface Level {
  size: number
  tall: number
}

/**
 * The places of the notes about these ends, which go from the top to the bottom. If there is a margin, the first column
 * stands there. A note is only left out if nothing else helps.
 */
export function placesFor(
  ends: readonly End[],
  picture: Around,
  margin: Margin | undefined,
  letter: number,
): (Place | undefined)[] {
  const { room, names } = picture
  // The line along the axis stays whole.
  const plot = { ...room, bottom: room.bottom - letter / 4 }
  const furthest = Math.max(...ends.map((end) => end.column))

  /** The line to a note. Those in `apart` stand beside the plot, although their lines end elsewhere. */
  const wayTo = (end: End, edge: Edge, middle: number, size: number, apart: ReadonlySet<End>): Way => {
    const [from, to] = PIECE.map((by): Point => [edge.x - by * size, middle])
    return apart.has(end) ? [from, to] : lineTo(end.at, edge, middle, size)
  }

  /** Below the legend, and above the names along the axis, if those reach that far. */
  function besidePlot(here: readonly End[], { x, top, bottom }: Margin, size: number, apart: ReadonlySet<End>): Column {
    const inTheWay = new Set(names.filter((name) => name.right > x - PAD * size))
    const byValue = [...here].sort((a, b) => b.value - a.value)
    for (;;) {
      const [above, below] = [true, false].map((is) => [...inTheWay].filter((name) => name.bottom <= top === is))
      const first = Math.max(1, ...above.map((name) => name.bottom))
      const last = Math.min(bottom, ...below.map((name) => name.top))
      const tall = Math.max(TIGHT * size, Math.min(TALL * size, (last - first) / here.length))
      // Without room for all, the smallest ones are only in the legend and in the box at the mouse.
      const kept = new Set(byValue.slice(0, Math.max(0, Math.floor((last - first) / tall + 1e-6))))
      const wanted = here.filter((end) => kept.has(end)).map((end) => end.at[1])
      const places = inColumn(wanted, tall, first, last)
      const middles = here.map((end) => (kept.has(end) ? places.shift() : undefined))
      const column: Column = { side: 1, x, tall, middles }
      // Nor may the lines to them run through a name.
      const ways = here.flatMap((end, i) => {
        const middle = middles[i]
        return middle === undefined ? [] : [wayTo(end, column, middle, size, apart)]
      })
      const hit = names.filter((name) => !inTheWay.has(name) && ways.some((way) => crosses(...way, name)))
      if (!hit.length) return column
      for (const name of hit) inTheWay.add(name)
    }
  }

  /** As many as there are places for. */
  function find(level: Level, apart: ReadonlySet<End>): Map<End, Place> {
    const { size } = level
    const found = new Map<End, Place>()
    // The next notes keep away from these, and from the lines to them.
    const papers: Area[] = []
    const ways: Way[] = []
    for (let k = 0; k <= furthest; k++) {
      const beside = k === 0 ? margin : undefined
      const here = ends.filter((end) => (apart.has(end) ? beside : end.column === k))
      if (!here.length) continue
      const widths = here.map((end) => (end.width * size) / letter)
      const points = here.map((end) => end.at)
      const others = ends.filter((end) => !here.includes(end)).map((end) => end.at)
      const around = { ...picture, numbers: papers, room: plot }
      const { side, x, tall, middles } = beside
        ? besidePlot(here, beside, size, apart)
        : columnNear(points, widths, around, { others, ways }, size, level.tall)
      for (const [i, end] of here.entries()) {
        const middle = middles[i]
        if (middle === undefined) continue
        const way = wayTo(end, { side, x }, middle, size, apart)
        const width = beside ? Math.min(widths[i], beside.right - x) : widths[i]
        found.set(end, { side, x, middle, tall, letter: size, way, apart: apart.has(end) })
        papers.push(under({ side, x }, middle, width, size, tall))
        ways.push(way)
      }
    }
    return found
  }

  const levels: Level[] = [{ size: letter, tall: TALL * letter }]
  for (const size of sizesFor(letter)) levels.push({ size, tall: TIGHT * size })
  const counts = Array.from({ length: furthest + 1 }, (_, k) => ends.filter((end) => end.column === k).length)
  /** Whether all of them could have a place. To look for the best places takes much longer. */
  const possible = ({ size, tall }: Level, move: boolean) => {
    const most = Math.floor((plot.bottom - plot.top) / tall)
    const over = counts.slice(margin ? 1 : 0).reduce((sum, count) => sum + Math.max(0, count - most), 0)
    return margin && move ? (counts[0] + over) * TIGHT * size <= margin.bottom : !over
  }

  const smallest = levels[levels.length - 1]
  let best = new Map<End, Place>()
  // First all of them beside their ends, and only then somewhere else.
  for (const move of margin ? [false, true] : [false])
    for (const level of levels) {
      if (level !== smallest && !possible(level, move)) continue
      const apart = new Set<End>()
      let found = find(level, apart)
      // Beside the plot they need room as well, so that others may lose their place.
      for (let lost = ends; move && lost.length; ) {
        lost = ends.filter((end) => end.column && !apart.has(end) && !found.has(end))
        for (const end of lost) apart.add(end)
        if (lost.length) found = find(level, apart)
      }
      if (found.size > best.size) best = found
      if (best.size === ends.length) return ends.map((end) => best.get(end))
    }
  return ends.map((end) => best.get(end))
}

/**
 * Whether a legend takes the room of the notes, and all of them have places without it. `counts` is how many there are in
 * each column, the first of them beside the plot, where letters begin at `x`. `rows` is how wide the rows of the legend
 * are, and `long` whether the last name along the axis reaches below the notes beside the plot.
 */
export function legendGoes(
  counts: readonly number[],
  rows: readonly number[],
  { x, height, long }: { x: number; height: number; long: boolean },
  letter: number,
): boolean {
  // As the library measures them: the air above everything, a row of the legend, and the names along the axis.
  const air = Math.max(8, letter / 2)
  const row = TALL * letter + 8
  const below = 1.2 * letter + 8
  /** So many rows are above the notes beside the plot. */
  const reach = Math.min(ROWS, rows.findLastIndex((width) => width > x - letter) + 1)
  const beside = height - (long ? below : 0) - air - reach * row + 8
  const inPlot = height - below - air - Math.min(ROWS, rows.length) * row + 8 - TO_PLOT * scaleOf(letter)
  // Nobody sees that letters are one step smaller.
  const sizes = sizesFor(letter)
  const need = TIGHT * (sizes[1] ?? letter)
  if (!counts.some((count, k) => (k || reach) && count * need > (k ? inPlot : beside))) return false
  // Those that find nothing free in the plot come to the ones beside it.
  const all = counts.reduce((a, b) => a + b, 0)
  const free = height - (long || counts.length > 1 ? below : 0)
  return all * TIGHT * sizes[sizes.length - 1] <= free
}
