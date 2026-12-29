/**
 * Where the numbers of a chart of columns stand. The library writes each into the middle of its column, whether it fits
 * there or not. So in narrow columns they lie on each other, and in very short bars on the names beside those. They go to
 * the ends of their columns instead, a little aside where that helps. The parts of a stack have no free ends, so there they
 * only move into the plot, or get smaller letters. If its parts make a total, that one has the end. What is still too much
 * is left out: half a number is a wrong one, and the box at the mouse says it too.
 */
import { type Area, areaOf, between, around as both, cornerOf, meet, type Point, seen } from './chart-areas.ts'
import { type Box, TO_NAMES } from './chart-room.ts'

/** A column that stands upright, and its number. */
export interface Column extends Area {
  /** Whether it hangs down from zero. */
  down: boolean
  wide: number
  tall: number
  /** The marked ones come first, and then the longer ones. */
  marked: boolean
}

export interface Around {
  /** Where numbers may be. */
  room: Area
  /** From a column to the number at its end. */
  tip: number
  /** Between two numbers next to each other, and between two on top of each other. */
  beside: number
  above: number
}

/** The middle of a number may be anywhere between two ends. */
interface Lane {
  from: number
  to: number
  top: number
}

interface Spot extends Lane {
  i: number
  own: number
  wide: number
  tall: number
}

const middle = (c: Area) => (c.left + c.right) / 2
const long = (a: Area) => a.bottom - a.top

/** The middles of the numbers. Some have none, because there is no room for them. */
export function atEnds(columns: readonly Column[], around: Around): (Point | undefined)[] {
  const { room, tip, beside, above } = around
  const end = (c: Column) => (c.down ? c.bottom : c.top)

  /** Where the number of a column may be, if there is room for it at all. */
  function lane(c: Column): Lane | undefined {
    const own = middle(c)
    const top = c.down ? c.bottom + tip : c.top - tip - c.tall
    let from = Math.max(own - c.wide / 2, room.left + c.wide / 2)
    let to = Math.min(own + c.wide / 2, room.right - c.wide / 2)
    for (const other of columns) {
      const away = middle(other) - own
      if (!away) continue
      // A number is about the column that it is nearest to. That is how the box at the mouse takes it, and people do as well.
      // Between two that end at about the same height, it has to be much nearer to its own.
      let most = Math.abs(away) * (Math.abs(end(other) - end(c)) < tip + c.tall + above ? 0.33 : 0.49)
      if (other.top < top + c.tall && other.bottom > top)
        most = Math.min(most, Math.abs(away) - (other.right - other.left + c.wide) / 2 - beside / 3)
      if (away > 0) to = Math.min(to, own + most)
      else from = Math.max(from, own - most)
    }
    if (from <= to && top >= room.top && top + c.tall <= room.bottom) return { from, to, top }
  }

  const widest = Math.max(...columns.map((c) => c.wide))
  /** From left to right: each where it wants to be, or as far to the right of that as the ones before it need. */
  function sweep(spots: readonly Spot[], want: (i: number) => number): number[] {
    const at: number[] = []
    spots.forEach((s, i) => {
      let x = Math.max(s.from, want(i))
      for (let j = i - 1; j >= 0 && s.own - spots[j].own < 2 * widest + beside; j--) {
        const o = spots[j]
        if (o.top < s.top + s.tall + above && s.top < o.top + o.tall + above)
          x = Math.max(x, at[j] + (o.wide + s.wide) / 2 + beside)
      }
      at.push(x)
    })
    return at
  }
  const mirrored = (spots: readonly Spot[]) =>
    spots.map((s) => ({ ...s, from: -s.to, to: -s.from, own: -s.own })).reverse()

  let spots: Spot[] = []
  const order = columns
    .map((c, i) => ({ c, i }))
    .sort((a, b) => Number(b.c.marked) - Number(a.c.marked) || long(b.c) - long(a.c))
  for (const { c, i } of order) {
    const free = lane(c)
    if (!free) continue
    const next = [...spots, { ...free, i, own: middle(c), wide: c.wide, tall: c.tall }].sort((a, b) => a.own - b.own)
    if (sweep(next, () => -Infinity).every((x, at) => x <= next[at].to)) spots = next
  }

  // Once pushed from the left and once from the right. Half way between the two there is room as well, and nobody gives way alone.
  const back = mirrored(spots)
  const last = spots.length - 1
  const least = sweep(spots, () => -Infinity)
  const most = sweep(back, () => -Infinity)
  const right = sweep(spots, (i) => Math.min(spots[i].own, -most[last - i]))
  const left = sweep(back, (i) => Math.min(back[i].own, -least[last - i]))
  const places: (Point | undefined)[] = columns.map(() => undefined)
  spots.forEach((s, i) => {
    places[s.i] = [(right[i] - left[last - i]) / 2, s.top + s.tall / 2]
  })
  return places
}

/** For each number the first of its places where it touches no other one. The ones that come first in this order count more. */
export function apart<Place extends Area>(
  places: readonly (readonly Place[])[],
  order: readonly number[],
  beside: number,
  above: number,
): (Place | undefined)[] {
  const taken: (Place | undefined)[] = places.map(() => undefined)
  for (const i of order)
    taken[i] = places[i].find(({ left, right, top, bottom }) => {
      const wider = { left: left - beside, right: right + beside, top: top - above, bottom: bottom + above }
      return !taken.some((t) => t && meet(t, wider))
    })
  return taken
}

/** How much of a line a text takes, and how much above and below its middle. */
export type Pen = (text: string, letter: number) => { wide: number; up: number; down: number }

/** A number that a note says already, and the end of its column. */
export interface Said {
  number: any
  at: Point
}

const turned = (a: Area): Area => ({ left: a.top, right: a.bottom, top: a.left, bottom: a.right })

/**
 * `lying` ones are bars. For them, everything here is turned. Returns the numbers that are hidden because a note says them,
 * and fills that list anew at every painting.
 */
export function numbersApart(
  options: any,
  lying: boolean,
  size: Box,
  look: { letter: number; ink: string; behind: string },
  pen: Pen,
): readonly Said[] {
  const { letter, ink, behind } = look
  const small = Math.max(Math.round(letter * 0.8), Math.min(letter, 11))
  const turn = lying ? turned : (a: Area) => a
  const point = ([x, y]: Point): Point => (lying ? [y, x] : [x, y])
  /** Between two numbers next to each other, and between two on top of each other. Those need less. */
  const air = (letters: number, part = 1) => point([part * 0.2 * letters, part * 0.05 * letters])
  const columnOf = (number: any) => number.attributes.dependentElement
  const areasOf = (numbers: any[]) => numbers.map((n) => turn(areaOf(columnOf(n))))
  const written = (number: any, letters: number) => pen(String(number.attributes.text), letters)
  /** How much of the width and of the height a number takes, as if its column stood upright. */
  const inkOf = (number: any, letters: number): Point => {
    const { wide, up, down } = written(number, letters)
    return point([wide, up + down])
  }

  /** Whether numbers touch if their columns are equally long. With the real lengths, they would jump while a slider moves. */
  function tooNarrow(numbers: any[], grouped: boolean): boolean {
    const widest = new Map<number, number>()
    for (const [i, column] of areasOf(numbers).entries()) {
      const thin = grouped && column.right - column.left < letter
      // In such columns the library writes 11 pixels, however large the other letters are. On a wall nobody could read that.
      if (thin && small > 11) return true
      const letters = thin ? small : letter
      const at = Math.round(middle(column) * 10) / 10
      widest.set(at, Math.max(widest.get(at) ?? 0, inkOf(numbers[i], letters)[0] + air(letters)[0]))
    }
    const all = [...widest].sort(([a], [b]) => a - b)
    return all.some(([at, wide], i) => i > 0 && (wide + all[i - 1][1]) / 2 > at - all[i - 1][0])
  }

  /** From a column to the number at its end. Inside, half of that is enough. */
  const tip = (letters: number) => point([0.4 * letters, 0.25 * letters])[1]
  const around = (room: Area, letters: number): Around => {
    const [beside, above] = air(letters, 1.5)
    return { room, tip: tip(letters), beside, above }
  }

  /**
   * The parts of a pile have one colour. So nobody could tell which one a number is about that is larger than its part.
   * Where most of them are, the few that fit would look like notes.
   */
  function inParts(columns: Column[], letters: number): (Point | undefined)[] {
    const fits = (c: Column) => c.wide + tip(letters) <= c.right - c.left && c.tall + tip(letters) <= long(c)
    const places = columns.map((c): Point | undefined => (fits(c) ? [middle(c), (c.top + c.bottom) / 2] : undefined))
    return places.filter(Boolean).length < columns.length / 2 ? [] : places
  }

  /** The whole columns, for numbers that say how much all of their parts are together. */
  function wholes(numbers: any[], parts: any[]): Area[] {
    const all = new Map<unknown, Area>()
    for (const [i, part] of areasOf(parts).entries()) {
      const { category } = parts[i].attributes.datum
      const so = all.get(category)
      all.set(category, so ? both(so, part) : part)
    }
    return numbers.map((n) => all.get(n.attributes.datum.category)!)
  }

  /** In the middle of its column. Where it is longer than that, not beyond the room: there are the names, or the picture ends. */
  function inside(c: Column, room: Area, letters: number): Point {
    const half = (c.tall + tip(letters)) / 2
    const at = (c.top + c.bottom) / 2
    return [middle(c), c.tall > long(c) ? between(room.top + half, room.bottom - half, at) : at]
  }

  /** Of the numbers in a stack, those that fit into their part count most, then the marked ones, then those of longer parts. */
  function inStack(columns: Column[], rooms: Area[], letters: number): (Point | undefined)[] {
    const places = columns.map((c) =>
      rooms.map((room) => {
        const at = inside(c, room, letters)
        const [x, y] = at
        return { at, left: x - c.wide / 2, right: x + c.wide / 2, top: y - c.tall / 2, bottom: y + c.tall / 2 }
      }),
    )
    const worth = columns.map((c) => (c.tall <= long(c) ? 2e6 : 0) + (c.marked ? 1e6 : 0) + long(c))
    const order = columns.map((_, i) => i).sort((a, b) => worth[b] - worth[a])
    return apart(places, order, ...air(letters)).map((p) => p?.at)
  }

  /** At the ends of columns, but only the ones that do not fit into theirs. The others are not in their way. */
  const tooLong = (columns: Column[], room: Area, letters: number) =>
    columns.map((c) => (long(c) < c.tall + tip(letters) ? atEnds([c], around(room, letters))[0] : undefined))

  /** At the ends of columns, all of them, and in smaller letters where the others have no room. */
  function outside(numbers: any[], sized: (letters: number) => Column[], room: Area) {
    const places = (letters: number) => atEnds(sized(letters), around(room, letters))
    // Next to each other, all numbers of one name.
    const rows = new Map<unknown, number>()
    for (const n of numbers) {
      const { category } = n.attributes.datum
      rows.set(category, (rows.get(category) ?? 0) + inkOf(n, letter)[0] + air(letter, 1.5)[0])
    }
    const large = Math.max(...rows.values()) * rows.size <= room.right - room.left ? places(letter) : []
    if (large.length && !large.includes(undefined)) return { letters: letter, ends: large }
    const ends = places(small)
    const count = (all: typeof ends) => all.filter(Boolean).length
    return count(large) < count(ends) ? { letters: small, ends } : { letters: letter, ends: large }
  }

  const said: Said[] = []
  for (const part of [options, ...(options.children ?? [])]) {
    // Numbers are above the line of the mean. The library does that only for lines.
    if (typeof part.type === 'function' && part.zIndex > 0) part.zIndex = 0
    if (part.type !== 'interval') continue
    const does = (name: string) => !!part.transform?.some((t: any) => t.type === name)
    const stacked = does('stackY')
    const piled = part.labels?.some((label: any) => label.whole)
    let narrow = false
    const first = () => (numbers: any[]) => {
      said.length = 0
      for (const n of numbers) if (!seen(n)) n.attr('visibility', 'visible')
      narrow = tooNarrow(numbers, does('dodgeX'))
      if (narrow && stacked) for (const n of numbers) n.attr('fontSize', small)
      return numbers
    }
    const last =
      (whole: boolean) =>
      () =>
      (labels: any[], { canvas, coordinate }: any) => {
        const numbers = labels.filter((l) => l.attributes.text)
        if (!numbers.length) return labels
        const all = (name: string): any[] => canvas.document.getElementsByClassName(name).filter(seen)
        const [left, top] = cornerOf(numbers[0])
        const legend = ['g2-legend-item', 'navigator-controller'].flatMap(all).map((l) => areaOf(l).bottom)
        const bottom = top + coordinate.getSize()[1]
        const plot = { left, right: size.width - 1, top: Math.max(0, ...legend) + 1, bottom }
        const room = turn(plot)
        const areas = whole ? wholes(numbers, labels) : areasOf(numbers)
        const full = numbers.map((n) => !(columnOf(n).attributes.opacity < 1))
        const values = numbers.map((n) => n.attributes.datum.value)
        // Where all others hang down, the line of zero is at the top, and there is no room for a zero above it.
        const below = values.some((v) => v < 0) && !values.some((v) => v > 0)
        const sized = (letters: number) =>
          numbers.map((n, i): Column => {
            const [wide, tall] = inkOf(n, letters)
            const down = (values[i] < 0 || below) !== lying
            return { ...areas[i], down, wide, tall, marked: full[i] && full.includes(false) }
          })
        let letters = Number(numbers[0].attributes.fontSize)
        const columns = sized(letters)
        let ends: (Point | undefined)[] = []
        let middles: (Point | undefined)[] = []
        // Without room for it in the plot, a number in a stack may come close to the names.
        const upToNames = turn({ ...plot, left: left - TO_NAMES, bottom: bottom + TO_NAMES })
        if (whole || (narrow && !stacked)) ({ letters, ends } = outside(numbers, sized, room))
        else if (piled) middles = inParts(columns, letters)
        else if (stacked) middles = inStack(columns, [room, upToNames], letters)
        else {
          ends = tooLong(columns, room, letters)
          middles = columns.map((c) => inside(c, room, letters))
        }
        const mean = all('label').find((l) => l.attributes.annotationPath)?.attributes.annotationPath[0]
        const line = mean && point([mean[0] + left, mean[1] + top])[1]
        numbers.forEach((number, i) => {
          const at = ends[i] ?? middles[i]
          if (!at) return number.attr('visibility', 'hidden')
          const { marked, down, ...c } = columns[i]
          if (ends[i] || at[1] !== (c.top + c.bottom) / 2) {
            const [x, y] = point(at)
            const text = written(number, letters)
            number.attr({ x: x - left, y: y - top + (text.up - text.down) / 2, fontSize: letters })
          }
          if (ends[i]) number.attr({ fill: ink, stroke: 'none' })
          // An edge keeps the line of the mean away from it.
          if (mean && Math.abs(at[1] - line) < inkOf(number, letters)[1] / 2 + letters / 5)
            number.attr({ stroke: ends[i] ? behind : columnOf(number).attributes.fill, lineWidth: letters / 5 })
          if (!ends[i] || !marked) return
          said.push({ number, at: point([middle(c), down ? c.bottom : c.top]) })
          number.attr('visibility', 'hidden')
        })
        return labels
      }
    for (const label of part.labels ?? [])
      label.transform = [{ type: first }, ...(label.transform ?? []), { type: last(!!label.whole) }]
  }
  return said
}
