/**
 * Where the notes stand in a chart of columns: "Highest 3,100" on a piece of paper, with a line to its column. The library
 * looks for a place between the axes only, and to it a number is worth no more than the column around it. So in a small
 * chart its notes lie on numbers and on each other. Those get the nearest free place in the whole picture. Without one
 * they are left out, because the number is in the column too. In a chart of lines, they keep away from the lines as well.
 */
import {
  type Area,
  areaOf,
  between,
  cornerOf,
  cross,
  larger,
  lettersOf,
  meet,
  type Point,
  seen,
  span,
  within,
} from './chart-areas.ts'
import type { Said } from './chart-columns.ts'
import type { Box } from './chart-room.ts'

/** Something a note could lie on, and how much further away is still better than that. */
interface Taken extends Area {
  price: number
}

export interface Note {
  paper: Area
  /** What it is about: the end of a column, or of the line of a mean. */
  at: Point
  /** The line of a mean. Its note belongs right beside it. */
  line?: readonly [Point, Point]
  /** From there to the note. */
  way: readonly Point[]
  /** Where its number would stand, if that is hidden because the note says it. */
  number?: Area
  /** What it says, if it can be left out where another one says the same. */
  text?: string
}

/** What else is in the picture. */
export interface Around {
  /** Where notes may be. */
  room: Area
  numbers: readonly Area[]
  /** Along the axes, and in the legend. */
  names: readonly Area[]
  columns: readonly (Area & { pale: boolean })[]
  /** The points of each line, in a chart of lines. */
  lines?: readonly (readonly Point[])[]
}

/** Whether a straight line runs through an area. */
export function crosses(from: Point, to: Point, area: Area): boolean {
  if (!meet(span(from, to), area)) return false
  // A slanted line may still pass by. Then all corners are on the same side of it.
  const side = (x: number, y: number) => (to[0] - from[0]) * (y - from[1]) > (to[1] - from[1]) * (x - from[0])
  const { left, right, top, bottom } = area
  const first = side(left, top)
  return side(right, top) !== first || side(left, bottom) !== first || side(right, bottom) !== first
}

const runsThrough = (way: readonly Point[], area: Area) => way.some((to, i) => i > 0 && crosses(way[i - 1], to, area))

/** Whether two places are the same end of a column. */
const same = (a: Point, b: Point) => meet(span(a, a), span(b, b), 1)

/** The straight pieces of a line. Nobody can see what is smaller than `least`. */
export function piecesOf(line: readonly Point[], least: number): (Area & { from: Point; to: Point })[] {
  const kept = line.slice(0, 1)
  for (const [i, to] of line.entries()) {
    const from = kept[kept.length - 1]
    if (Math.hypot(to[0] - from[0], to[1] - from[1]) >= least || (i && i === line.length - 1)) kept.push(to)
  }
  return kept.slice(1).map((to, i) => ({ from: kept[i], to, ...span(kept[i], to) }))
}

/** Everything here is measured in letters: one of them is so many pixels. */
export function arrange(
  notes: readonly Note[],
  picture: Around,
  letter: number,
): (Pick<Note, 'paper' | 'way'> | undefined)[] {
  const { room, numbers, names, columns, lines = [] } = picture
  const GAP = letter / 4
  /** From a note to what it is about. */
  const NEAR = 0.4 * letter
  /** On a line that is a dot, and a larger one. */
  const DOT = lines.length ? 0.85 * letter : 0
  /** Nobody follows a line that is longer than this. */
  const FAR = 20 * letter
  const words = [...numbers, ...names]
  const papers: (Area | undefined)[] = notes.map(() => undefined)
  const others = (i: number) => papers.flatMap((p, j) => (p && j !== i ? [p] : []))
  /** What the other notes are about. */
  const ends = (i: number) => notes.flatMap(({ at }, j) => (j === i ? [] : [larger(span(at, at), DOT / 2)]))
  const pieces = lines.flatMap((line) => piecesOf(line, letter / 4))
  /** What it costs to lie on lines, or to touch them. */
  const onLines = (paper: Area, most = Infinity) => {
    const all = larger(paper, GAP)
    let price = 0
    for (const p of pieces) {
      if (price >= most) break
      if (meet(p, all)) price += 1.5 * within(p.from, p.to, all)
    }
    return price
  }
  const priced = (areas: readonly Area[], price: number): Taken[] => areas.map((a) => ({ ...a, price }))

  /** The marked ones. A line may run along their edge, as that is where it begins. */
  const marked = columns.filter((c) => !c.pale).map((c) => larger(c, -0.5))
  /** What the line of a note should not run through. Through the dot of another one, it would seem to belong there. */
  const inTheWay = (i: number) => [
    ...priced(others(i), 15 * letter),
    ...priced([...words, ...marked], 5 * letter),
    ...priced(lines.length ? ends(i) : [], 2 * letter),
  ]

  /** The best line from a point to a note, and its price: its length, and more for each corner and for all that it runs through. */
  function wayTo(note: Area, at: Point, taken: readonly Taken[], most = Infinity): { way: Point[]; price: number } {
    // To one of its sides, but not to a corner of it.
    const [x, y] = at
    const middle = larger(note, -letter / 2)
    const [nextX, nextY] = [between(middle.left, middle.right, x), between(middle.top, middle.bottom, y)]
    let best = { way: [at], price: most }
    const look = (...corners: Point[]) => {
      const way = corners.filter((p, i) => !i || p[0] !== corners[i - 1][0] || p[1] !== corners[i - 1][1])
      const parts = way.slice(1).map((to, i) => span(way[i], to))
      let price = parts.reduce((sum, p) => sum + p.right - p.left + p.bottom - p.top, (way.length * letter) / 4)
      for (const t of taken) {
        if (price >= best.price) return
        if (runsThrough(way, t)) price += t.price
      }
      for (const p of pieces) {
        if (price >= best.price) return
        if (parts.some((part, i) => meet(p, part, 0.1) && cross(way[i], way[i + 1], p.from, p.to))) price += letter
      }
      // Of two that are equally long, the first. If rounding decided that, lines would jump from side to side.
      if (price < best.price - 0.01) best = { way, price }
    }
    // Lines run in all directions, so among them a straight one is easier to follow than one with corners.
    if (lines.length) {
      if (x < note.left || x > note.right) look(at, [between(note.left, note.right, x), nextY])
      if (y < note.top || y > note.bottom) look(at, [nextX, between(note.top, note.bottom, y)])
      return best
    }
    const near = taken.filter((t) => meet(t, span(at, [nextX, nextY]), letter))
    // Up or down beside a word, or along above or below it.
    for (const lane of new Set([nextX, ...near.flatMap((t) => [t.left - GAP, t.right + GAP])])) {
      const side = between(note.left, note.right, lane)
      const end: Point = [side, side === lane ? between(note.top, note.bottom, y) : nextY]
      look(at, [lane, y], [lane, end[1]], end)
    }
    for (const lane of new Set([nextY, ...near.flatMap((t) => [t.top - GAP, t.bottom + GAP])])) {
      const side = between(note.top, note.bottom, lane)
      const end: Point = [side === lane ? between(note.left, note.right, x) : nextX, side]
      look(at, [x, lane], [end[0], lane], end)
    }
    return best
  }

  function placeFor(i: number, gap: number): Area | undefined {
    const { paper, at, line } = notes[i]
    const [width, height] = [paper.right - paper.left, paper.bottom - paper.top]
    const obstacles = inTheWay(i)
    // A number in a column is still there without its note. On a line it would be lost.
    let best: { place?: Area; price: number } = { price: line || lines.length ? Infinity : FAR }

    /** Tries places in the order of their distance. In the best one, something keeps the note from being any nearer. */
    function search(
      lefts: number[],
      tops: number[],
      [x, y]: Point,
      taken: Taken[],
      more = (_: Area, _most: number) => 0,
      aside = 1,
    ) {
      const sorted = (from: number[], price: (from: number) => number) =>
        [...new Set(from)].map((f) => [f, price(f)]).sort((a, b) => a[1] - b[1])
      const away = (from: number, long: number, to: number) => Math.max(from - to, to - from - long, 0)
      // In the middle above it, if there is nothing against it.
      const across = sorted(lefts, (f) => aside * away(f, width, x) + Math.abs(f + width / 2 - x) / 20)
      const down = sorted(tops, (f) => away(f, height, y) + (f > y ? 1 : 0))
      for (const [left, beside] of across) {
        if (left < room.left || left + width > room.right) continue
        for (const [top, below] of down) {
          let price = beside + below
          if (price >= best.price) break
          if (top < room.top || top + height > room.bottom) continue
          const place = { left, right: left + width, top, bottom: top + height }
          for (const t of taken) {
            if (meet(place, t, gap - 0.01)) price += t.price
            if (price >= best.price) break
          }
          if (price < best.price) price += onLines(place, best.price - price)
          if (price < best.price) price += more(place, best.price - price)
          if (price < best.price) best = { place, price }
        }
      }
    }
    /** Lines run anywhere, so there are no edges to go by. */
    const grid = lines.length ? Array.from({ length: 81 }, (_, k) => (k / 2 - 20) * letter) : []
    const stops = (taken: Taken[]): [number[], number[]] => [
      [
        ...grid.map((by) => at[0] - width / 2 + by),
        at[0] - width / 2,
        room.left,
        room.right - width,
        ...taken.flatMap((t) => [t.left - gap - width, t.right + gap]),
      ],
      [
        ...grid.map((by) => at[1] - height / 2 + by),
        at[1] - height / 2,
        room.top,
        room.bottom - height,
        ...taken.flatMap((t) => [t.top - gap - height, t.bottom + gap]),
      ],
    ]
    const never = priced([...others(i), ...names, ...ends(i)], Infinity)
    if (line) {
      // Right beside its line it may lie on columns.
      const taken = [...never, ...priced(numbers, Infinity)]
      const [lefts, tops] = stops(taken)
      const [x, y] = at
      // Lines end there. Farther along, it is as good.
      const aside = lines.length ? 0.1 : 1
      if (line[0][1] === line[1][1])
        search(lefts, [y - NEAR - height, y + NEAR], [x - width / 2, y], taken, undefined, aside)
      else search([x + NEAR, x - NEAR - width], tops, [x, y + height / 2], taken)
      if (lines.length && best.place) return best.place
    }
    const itself = larger(span(...(line ?? [at, at])), line ? NEAR : Math.max(NEAR, DOT))
    const taken = [
      ...never,
      ...priced([itself], Infinity),
      ...priced(numbers, line ? 10 * letter : Infinity),
      ...columns.map((c) => ({ ...c, price: (c.pale ? 0.7 : 2.5) * letter })),
    ]
    search(...stops(taken), at, taken, (place, most) => {
      const [x, y] = [between(place.left, place.right, at[0]), between(place.top, place.bottom, at[1])]
      const away = Math.abs(x - at[0]) + Math.abs(y - at[1])
      return wayTo(place, at, obstacles, most + away).price - away
    })
    return best.place
  }

  // First those whose number is hidden. The others still have theirs in the column.
  const later = (i: number) => Number(!notes[i].number)
  const order = notes.map((_, i) => i).sort((a, b) => later(a) - later(b))
  // The ones that lie on nothing stay where they are.
  for (const i of order) {
    const { paper, way } = notes[i]
    const onSomething = [...words, ...others(i), ...ends(i)].some((t) => meet(paper, t)) || onLines(paper) > 0
    const through = lines.length > 0 && [...others(i), ...ends(i)].some((t) => runsThrough(way, t))
    if (!onSomething && !through) papers[i] = paper
  }
  const isSaid = ({ text }: Note) => text !== undefined && notes.some((n, j) => papers[j] && n.text === text)
  // Close to something is better than nowhere. What the mean is, only its note says, so it stays in any case.
  for (const i of order)
    if (!papers[i] && !isSaid(notes[i]))
      papers[i] = placeFor(i, GAP) ?? placeFor(i, 0.5) ?? (notes[i].line && notes[i].paper)
  // What no note says, the number has to. Then the others keep away from it.
  const lost = notes.findIndex((n) => n.number && !notes.some(({ at }, i) => papers[i] && same(at, n.at)))
  const back = notes[lost]?.number
  if (back) {
    const rest = notes.filter((_, i) => i !== lost)
    const places = arrange(rest, { ...picture, numbers: [...numbers, back] }, letter)
    return [...places.slice(0, lost), undefined, ...places.slice(lost)]
  }
  return notes.map((note, i) => {
    const paper = papers[i]
    if (!paper) return undefined
    const { at, line, way } = note
    // The library draws some lines around corners, and even out of the picture.
    const bent = lines.length > 0 && way.length > 2
    if (paper === note.paper && !bent && ![...words, ...others(i)].some((t) => runsThrough(way, t))) return note
    return { paper, way: line && meet(paper, span(...line), letter / 2) ? [] : wayTo(paper, at, inTheWay(i)).way }
  })
}

/** All that is in a picture, without its notes. `corner` is where the plot begins, and the engine calls the rest its context. */
export function pictureOf({ canvas, coordinate }: any, [left, top]: Point, size: Box, letter: number): Around {
  const all = (name: string): any[] => canvas.document.getElementsByClassName(name).filter(seen)
  const bottom = top + coordinate.getSize()[1]
  return {
    room: { left: left - letter / 4, right: size.width - 1, top: 1, bottom: bottom + letter / 4 },
    numbers: [],
    // The arrows are in a legend with more than one page.
    names: [
      ...all('g2-axis-label-item').map(lettersOf),
      ...['g2-legend-item', 'navigator-controller'].flatMap(all).map(areaOf),
    ],
    columns: all('element')
      .filter((e) => e.markType === 'interval')
      .map((column) => ({ ...areaOf(column), pale: column.attributes.opacity < 1 })),
    // Loops have more of them, which nobody sees. The box at the mouse goes by those.
    lines: all('element')
      .filter((e) => e.markType === 'line' && e.attributes.strokeOpacity !== 0 && !e.__removed__)
      .map((e): Point[] => e.__data__.points.map(([x, y]: Point) => [x + left, y + top])),
  }
}

/**
 * Puts this around the step of the library that places its notes. Half a number is a wrong one, so what is still covered is
 * left out, until the numbers get their places the next time. The ones in `said` are hidden because a note says them.
 */
export function notesApart(options: any, size: Box, letter: number, said: readonly Said[] = []): void {
  if (!options.children?.some((part: any) => typeof part.type === 'function')) return
  const gone = new Set<any>()
  // The letters, the paper and the line of a label each have their own.
  const show = (label: any, visibility: 'visible' | 'hidden') =>
    label.attr({ visibility, backgroundVisibility: visibility, connectorVisibility: visibility })
  const again = () => (labels: any[]) => {
    for (const label of gone) show(label, 'visible')
    gone.clear()
    return labels
  }
  const step = () => (labels: any[], context: any) => {
    const drawn = labels.filter((l) => seen(l) && l.attributes.text)
    // The ones beside the ends of lines have their places already.
    const isNote = ({ attributes }: any) => attributes.annotationLabel && attributes.column === undefined
    const notes = drawn.filter(isNote)
    if (!notes.length && !said.length) return labels
    const numbers = drawn.filter((l) => !isNote(l))
    const coverOf = (number: any) => lettersOf(number.getElementById('text'))
    const [left, top] = cornerOf(labels[0])
    const picture = pictureOf(context, [left, top], size, letter)
    const papers = notes.map((n) => areaOf(n.getElementById('background')))
    const found = notes.map((note, i): Note => {
      const { x, y, x0, y0, annotationPath, connector, text } = note.attributes
      const line = annotationPath?.map(([px, py]: Point) => [px + left, py + top])
      const way = connector ? note.getElementById('connector').getAttribute('d') : []
      const at: Point = line
        ? [Math.max(line[0][0], line[1][0]), Math.min(line[0][1], line[1][1])]
        : [x0 + left, y0 + top]
      const hidden = said.find((s) => same(s.at, at))?.number
      return {
        paper: papers[i],
        at,
        line,
        way: way.map(([, px, py]: [string, number, number]) => [px + x + left, py + y + top]),
        number: hidden && coverOf(hidden),
        text: picture.lines?.length ? String(text) : undefined, // the dots on a line stay
      }
    })
    const places = arrange(found, { ...picture, numbers: numbers.map(coverOf) }, letter)
    notes.forEach((note, i) => {
      const place = places[i]
      if (place === found[i]) return
      if (!place) {
        gone.add(note)
        return show(note, 'hidden')
      }
      const x = note.attributes.x + place.paper.left - papers[i].left
      const y = note.attributes.y + place.paper.top - papers[i].top
      const way = place.way.map(([px, py], j) => [j ? 'L' : 'M', px - left - x, py - top - y])
      const end = way.at(-1)?.slice(1) ?? [0, 0]
      note.attr({ x, y, connector: way.length > 0, connectorPoints: [end, end] })
      note.getElementById('connector').setAttribute('d', way) // the engine would draw it straight
    })
    const back = said.filter(({ at }) => !found.some((f, i) => places[i] && same(f.at, at)))
    for (const { number } of back) show(number, 'visible')
    for (const number of [...numbers, ...back.map((b) => b.number)])
      if (places.some((p) => p && meet(p.paper, coverOf(number)))) show(number, 'hidden')
    return labels
  }
  options.labelTransform = [{ type: again }, ...(options.labelTransform ?? []), { type: step }]
}
