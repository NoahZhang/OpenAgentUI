/**
 * Notes in a column beside the ends of lines. If each looked for a place by itself, those of lines that end close to each
 * other would stand in any order, and the lines to them would run in loops. To a column they are all straight.
 */
import { type Area, cross, larger, type Point, span, within } from './chart-areas.ts'
import { type Around, crosses, piecesOf } from './chart-notes.ts'

/** All of these are in letters. The height of a note, and from the ends to the notes. */
export const TALL = 1.3
/** Closer together than this, one line of letters would touch the next. */
export const TIGHT = 1.1
export const AWAY = 1.7
/** Farther away, nobody sees what a note belongs to. */
const FAR = 7
/** The line to a note touches neither the dot at the end nor the letters. */
const FROM = 0.6
const TO = 0.35
/** Beside the letters, and between a note and the lines of the chart. */
export const PAD = 0.25
const AIR = 0.12
/** Half of the dot at an end. */
const DOT = 0.45
/** So many heights to choose from in the height of one note. */
const FINE = 16

export interface Edge {
  /** On the right (1) or on the left (-1) of the ends. */
  side: 1 | -1
  /** Where the letters begin. On the left side they end there. */
  x: number
}

export interface Column extends Edge {
  /** The middle of each note, from the top to the bottom. Without a place for it, a note is left out. */
  middles: (number | undefined)[]
  /** The height of each of them. */
  tall: number
}

/** The places for some of the notes, and what they cost. */
interface Found extends Pick<Column, 'middles'> {
  price: number
}

/** From an end to its note. */
export type Way = readonly [Point, Point]
export const lineTo = ([x, y]: Point, edge: Edge, middle: number, letter: number): Way => [
  [x + edge.side * FROM * letter, y],
  [edge.x - edge.side * TO * letter, middle],
]

/** What lies under a note. */
export function under({ side, x }: Edge, middle: number, width: number, letter: number, tall = TALL * letter): Area {
  const half = tall / 2
  return span([x - side * PAD * letter, middle - half], [x + side * (width + PAD * letter), middle + half])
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

/**
 * The best place for a column in the plot, where other lines go on. It covers as little of them as it can, and the lines to
 * its notes stay short. `ends` goes from the top to the bottom, and `others` are ends with their notes elsewhere. Some of
 * those have their places already: they are the `numbers` in the picture, and `ways` are the lines to them. `tall` is the
 * height of a note in pixels.
 */
export function columnNear(
  ends: readonly Point[],
  widths: readonly number[],
  { room, numbers, names, lines = [] }: Around,
  { others, ways }: { others: readonly Point[]; ways: readonly Way[] },
  letter: number,
  tall = TALL * letter,
): Column {
  const step = tall / FINE
  // One of the heights is where the first line ends.
  const top = room.top + tall / 2 + ((((ends[0][1] - room.top - tall / 2) % step) + step) % step)
  const count = Math.max(0, Math.floor((room.bottom - tall / 2 - top) / step) + 1)
  const heights = Array.from({ length: count }, (_, k) => top + k * step)
  const pieces = lines.flatMap((line) => piecesOf(line, letter / 4))
  const dotAt = (at: Point) => larger(span(at, at), DOT * letter)
  const words = [...numbers, ...names]
  const lanes = ways.map((way) => ({ ...span(...way), way }))
  const taken: (Area & { way?: Way })[] = [...words, ...others.map(dotAt), ...lanes]

  /** For each of the heights, the sum of what a note there pays for the areas that it touches. `note` is the one at 0. */
  function sums<T extends Area>(note: Area, areas: readonly T[], price: (note: Area, area: T) => number) {
    const notes = heights.map((y) => ({ ...note, top: y + note.top, bottom: y + note.bottom }))
    const all = heights.map(() => 0)
    for (const area of areas) {
      if (area.left >= note.right || area.right <= note.left) continue
      const first = Math.max(0, Math.ceil((area.top - note.bottom - top) / step))
      for (let k = first; k < count && notes[k].top < area.bottom; k++) all[k] += price(notes[k], area)
    }
    return all
  }

  /** What it costs to put a note at each of the heights. `covered` is what it would cover of the lines there. */
  function pricesOf(end: Point, width: number, edge: Edge, covered: readonly number[]): number[] {
    const note = under(edge, 0, width, letter, tall)
    if (note.left < room.left || note.right > room.right) return heights.map(() => Number.POSITIVE_INFINITY)
    const between = span(end, [edge.x, room.top])
    const near = (area: Area) => area.left < between.right && area.right > between.left
    const [walls, close] = [words.filter(near), lanes.filter(near)]
    // Cut in two by the letters, the line to another note would seem to come from here.
    const free = sums(note, taken, (note, { way }) =>
      !way || within(...way, larger(note, -PAD * letter)) > letter / 4 ? Number.POSITIVE_INFINITY : 0,
    )
    const dots = [...ends, ...others].filter((other) => other !== end).map(dotAt)
    return heights.map((y, k) => {
      const [from, to] = lineTo(end, edge, y, letter)
      if (walls.some((word) => crosses(from, to, word)) || close.some(({ way }) => cross(from, to, ...way)))
        return Number.POSITIVE_INFINITY
      const [along, up] = [Math.abs(to[0] - from[0]), Math.abs(to[1] - from[1])]
      const long = Math.hypot(along, up)
      // One long line is worse than two short ones, and steep ones are too close to each other.
      const way = long + long ** 2 / (20 * letter) + 2 * Math.max(0, up - 3 * along)
      // Through the dot of another end, it would seem to belong there.
      const through = dots.filter((dot) => crosses(from, to, dot)).length
      return way + 2 * letter * through + 15 * covered[k] + free[k]
    })
  }

  let best: { price: number; column: Column } = {
    price: Number.POSITIVE_INFINITY,
    column: { side: 1, x: 0, tall, middles: ends.map(() => undefined) },
  }
  // It only gets worse from where the lines alone cost more.
  for (let far = AWAY; far < FAR && ends.length * (far - FROM - TO) * letter < best.price; far *= 1.3)
    for (const side of [1, -1] as const) {
      const edge = { side, x: side * (Math.max(...ends.map(([x]) => side * x)) + far * letter) }
      // As if each were as wide as the widest. To look at all of a long line for every single note takes too long.
      const widest = larger(under(edge, 0, Math.max(...widths), letter, tall), AIR * letter)
      const covered = sums(widest, pieces, (note, p) => within(p.from, p.to, note))
      let none: Found = { price: 0, middles: [] }
      // For each height, the best places for the notes so far, with the last of them there or above.
      let above = heights.map(() => none)
      for (const [i, end] of ends.entries()) {
        const prices = pricesOf(end, widths[i], edge, covered)
        // Rather no note than one on several lines. Its number is in the box at the mouse. But the first one stays.
        const out = (i ? 80 : 1000) * letter
        const without = ({ price, middles }: Found) => ({ price: price + out, middles: [...middles, undefined] })
        let least: Found = without(none)
        above = heights.map((y, k) => {
          const before = k < FINE ? none : above[k - FINE]
          if (before.price + prices[k] < least.price)
            least = { price: before.price + prices[k], middles: [...before.middles, y] }
          if (above[k].price + out < least.price) least = without(above[k])
          return least
        })
        none = without(none)
      }
      const { price, middles } = above.at(-1) ?? none
      // Rather where the line would go on. Without this, the notes jump from side to side while a slider moves.
      const all = price + (side < 0 ? 3 * letter : 0)
      if (all < best.price) best = { price: all, column: { ...edge, tall, middles } }
    }
  return best.column
}
