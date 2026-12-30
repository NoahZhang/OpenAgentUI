import assert from 'node:assert/strict'
import { test } from 'node:test'
import { type Area, larger, meet, type Point, within } from '../src/chart-areas.ts'
import { under } from '../src/chart-note-column.ts'
import { type End, legendGoes, type Margin, placesFor } from '../src/chart-note-places.ts'
import type { Around } from '../src/chart-notes.ts'
import { area } from './shapes.ts'

const LETTER = 12
const WIDTH = 60
/** Beside a plot that is 300 wide, and that begins at 20. */
const X = 320
const around = (height: number, more: Partial<Around> = {}): Around => ({
  room: area(0, 20, 300, height),
  numbers: [],
  names: [],
  columns: [],
  ...more,
})
const beside = (bottom: number): Margin => ({ x: X, top: 20, right: 400, bottom })
const end = (y: number, value: number, column = 0): End => ({
  at: [300 - 200 * column, y],
  width: WIDTH,
  value,
  column,
})
/** Some that end close to each other. */
const some = (count: number, column = 0, y = 60) => Array.from({ length: count }, (_, i) => end(y + i, 100 - i, column))

/** The notes for these ends. Whatever happens: they lie neither on each other nor on a word, and are in the picture. */
function find(ends: End[], picture: Around, margin?: Margin, letter = LETTER) {
  const places = placesFor(ends, picture, margin, letter)
  assert.equal(places.length, ends.length)
  const notes = places.flatMap((place, i) => {
    if (!place) return []
    const width = Math.min((ends[i].width * place.letter) / letter, margin ? margin.right - place.x : Infinity)
    return [{ ...place, end: ends[i], paper: under(place, place.middle, width, place.letter, place.tall) }]
  })
  for (const [i, { paper, way, x, middle, letter: size, apart, tall }] of notes.entries()) {
    const where = `${ends[i].value} of ${ends.length}`
    assert.ok(size >= 10 && tall >= 1.1 * size - 1e-9 && tall <= 1.3 * size + 1e-9, `${where}: ${size}, ${tall}`)
    if (x === margin?.x) assert.ok(paper.top >= 1 - 1e-6 && paper.bottom <= margin.bottom + 1e-6, `${where} runs out`)
    else assert.ok(paper.left >= 0 && paper.right <= 300 && paper.bottom <= picture.room.bottom - letter / 4 + 1e-6)
    for (const other of notes.slice(i + 1)) assert.ok(!meet(paper, other.paper, -1e-6), `${where} on another note`)
    for (const word of picture.names) {
      assert.ok(!meet(paper, word, -1e-6), `${where} on a word`)
      assert.equal(within(...way, word), 0, `the line to ${where} runs through a word`)
    }
    // In the plot are the ends of other lines, and the lines to notes that have their places already.
    if (x !== margin?.x) {
      const others = ends
        .filter(({ column }) => column !== notes[i].end.column)
        .map(({ at: [x, y] }) => area(x - 4, y - 4, 8, 8))
      assert.ok(!others.some((dot) => meet(paper, dot)), `${where} on an end`)
      const ways = notes
        .filter((other) => other.apart || other.end.column < notes[i].end.column)
        .map((other) => other.way)
      assert.ok(
        ways.every((way) => within(...way, larger(paper, -size / 4)) <= size / 4),
        `${where} on the line to another note`,
      )
    }
    // Only a piece of the line, beside the letters.
    if (!apart) continue
    assert.deepEqual([x, way[0][1], way[1][1]], [margin?.x, middle, middle])
    assert.ok(way[0][0] < way[1][0] && way[1][0] < x && way[0][0] > x - 1.5 * size)
  }
  // Beside the plot they are in the order of the ends.
  const column = notes.filter(({ x }) => x === margin?.x).map(({ middle }) => middle)
  assert.deepEqual(
    column,
    [...column].sort((a, b) => a - b),
  )
  return notes
}
const near = (is: number, wanted: number) => assert.ok(Math.abs(is - wanted) < 0.01, `${is} instead of ${wanted}`)

test('without room, notes first move closer together, and then their letters get smaller', () => {
  // Ten of them, beside a plot that is high enough for them or not.
  const inMargin = (bottom: number) => find(some(10), around(200), beside(bottom))
  for (const [bottom, letter, tall] of [
    [200, 12, 15.6],
    [141, 12, 14],
    [133.1, 12, 13.2],
    [132.9, 11.04, 13.19],
    [115, 10.08, 11.4],
  ]) {
    const notes = inMargin(bottom)
    assert.equal(notes.length, 10)
    for (const note of notes) {
      near(note.letter, letter)
      near(note.tall, tall)
    }
  }
  // The same in the plot, where the line along the axis takes a bit of the room.
  const inPlot = (height: number) => find(some(6, 1, 40), around(height))
  for (const [height, letter, tall] of [
    [100, 12, 15.6],
    [83, 12, 13.2],
    [78, 11.04, 12.14],
    [71, 10.08, 11.09],
  ]) {
    const notes = inPlot(height)
    assert.equal(notes.length, 6)
    for (const note of notes) {
      near(note.letter, letter)
      near(note.tall, tall)
    }
  }
  // Letters of 28 pixels may become much smaller, and those of 10 stay as they are.
  const sizes = (letter: number, bottom: number) => find(some(10), around(200), beside(bottom), letter)[0].letter
  near(sizes(28, 217), 19.6)
  near(sizes(28, 330), 28)
  near(sizes(10, 60), 10)
})

test('only without any other place a note is left out, and then that of the smallest number', () => {
  const left = (notes: { end: End }[]) => notes.map((note) => note.end.value)
  // Nine rows with letters of 10 pixels.
  const mixed = [60, 95, 70, 99, 65, 90, 75, 85, 80, 97, 50].map((value, i) => end(60 + i, value))
  assert.deepEqual(
    left(find(mixed, around(200), beside(101.5))),
    [60, 95, 70, 99, 65, 90, 75, 85, 80, 97, 50].filter((n) => n > 60),
  )
  assert.deepEqual(find(some(3), around(200), beside(10)), [])
  // Without a margin there is only the plot.
  assert.equal(find(some(9, 1, 40), around(60)).length, 5)
  assert.deepEqual(find(some(3, 1), around(200, { names: [area(0, 20, 300, 200)] })), [])
})

test('what finds nothing free in the plot stands beside it, with a piece of its line', () => {
  const ends = [end(40, 90, 1), end(80, 60), end(90, 70, 1), end(120, 50, 1)]
  const wall = { names: [area(0, 20, 300, 200)] }
  const apart = (notes: { end: End; apart: boolean }[]) => notes.filter((n) => n.apart).map((n) => n.end.value)
  // It keeps the size of its letters.
  const notes = find(ends, around(200, wall), beside(250))
  assert.deepEqual([notes.length, apart(notes), notes[0].letter], [4, [90, 70, 50], LETTER])
  for (const { x } of notes) assert.equal(x, X)
  // The one that belongs there has the line to its end.
  near(notes[1].way[0][0], 300 + 0.6 * LETTER)
  // With places in the plot, all of them stay there, even with smaller letters.
  assert.deepEqual(apart(find(ends, around(200), beside(250))), [])
  const low = find([...some(6, 1, 40), end(60, 60)], around(71), beside(120))
  assert.deepEqual([low.length, apart(low), Math.round(low[0].letter)], [7, [], 10])
  // Six have room in the plot, and the others only beside it. Then the letters are as large as they can be.
  const many = find([...some(8, 1, 40), end(60, 60)], around(71), beside(120))
  assert.deepEqual([many.length, many[0].letter], [9, LETTER])
  assert.ok(apart(many).length > 1 && apart(many).length < 8)
  // Without room for all of them beside the plot, that of the smallest number is left out, wherever its line ends.
  const three = find(ends, around(200, wall), beside(36))
  assert.deepEqual([three.length, apart(three)], [3, [90, 70]])
  // If that does not bring more notes, it is better to have them beside their ends.
  const two = [end(40, 90, 1), end(80, 60), end(90, 70, 1), end(120, 50)]
  assert.deepEqual(apart(find(two, around(200, wall), beside(24))), [])
  // After some have moved, others may find nothing free any more, and move as well.
  const five = [
    [100, 20],
    [110, 25],
    [300, 30],
    [110, 35],
    [130, 55],
  ].map(([x, y], i): End => ({ at: [x, y], width: 60, value: i, column: x < 300 ? 1 : 0 }))
  assert.equal(find(five, around(40, { names: [area(40, 30, 100, 50)] }), { ...beside(90), right: 460 }).length, 5)
  // A line that is switched off has no end. If all in the first column are, the others still have the room there.
  assert.equal(
    find(
      ends.filter((e) => e.column),
      around(200, wall),
      beside(250),
    ).length,
    3,
  )
})

test('beside the plot, only words that reach that far are in the way', () => {
  const ends = [end(22, 90), end(24, 80)]
  const first = (...names: Area[]) => find(ends, around(200, { names }), beside(250))[0].paper.top
  near(first(), 23 - 1.3 * LETTER)
  // A legend above them, and one that ends before.
  near(first(area(0, 0, 330, 18)), 18)
  near(first(area(0, 0, 200, 18)), 23 - 1.3 * LETTER)
  // Of one with several rows, the last one may be shorter.
  const high = ends.map((e) => ({ ...e, at: [300, e.at[1] + 40] as const }))
  const rows = [area(0, 0, 330, 20), area(0, 25, 200, 20)]
  const [note] = find(high, around(160, { room: area(0, 60, 300, 160), names: rows }), { ...beside(250), top: 60 })
  near(note.paper.top, 63 - 1.3 * LETTER)
  // This one ends before the letters, but the line to the first note would run through it.
  near(first(area(0, 0, 314, 18)), 18)
  // The same below: the last name along the axis reaches under the notes, or only under the lines to them.
  const low = [end(212, 90), end(216, 80), end(218, 70)]
  const last = (...names: Area[]) => find(low, around(200, { names }), beside(260)).at(-1)?.paper.bottom ?? 0
  assert.ok(last() > 230 && last(area(200, 226, 50, 20)) === last())
  near(last(area(280, 226, 50, 20)), 226)
  near(last(area(270, 226, 45, 20)), 226)
})

test('in hundreds of pictures, all notes have places as long as there is room', () => {
  let seed = 3
  const random = (to: number) => {
    seed = (seed * 16807) % 2147483647
    return seed % to
  }
  let [missing, moved, smaller] = [0, 0, 0]
  for (let i = 0; i < 200; i++) {
    const letter = [12, 20, 28][random(3)]
    const height = 60 + random(200)
    const lines = Array.from({ length: 2 + random(10) }, (_, n) => {
      let y = 20 + random(height)
      return Array.from({ length: [8, 5, 3][n % 3] }, (_, k): Point => {
        y = Math.max(20, Math.min(20 + height, y + random(40) - 20))
        return [5 + k * 42, y]
      })
    })
    const ends = lines
      .map(
        (line, n): End => ({
          at: line.at(-1) as Point,
          width: 2 * letter + random(60),
          value: n,
          column: n % 3,
        }),
      )
      .sort((a, b) => a.at[1] - b.at[1])
    const names = [area(0, 0, 100 + random(300), 16), area(250, 24 + height, 40 + random(60), 16)]
    const margin = { ...beside(50 + height), right: 460 }
    const notes = find(ends, around(height, { lines, names }), margin, letter)
    // With the smallest letters, all of them would have room between the names.
    const room = names[1].top - names[0].bottom
    const enough = ends.length * 1.1 * Math.max(10, 0.7 * letter) * 1.1 < room
    assert.ok(!enough || notes.length === ends.length, `${notes.length} of ${ends.length}, ${letter} in ${room}`)
    missing += ends.length - notes.length
    moved += notes.filter((note) => note.apart).length
    smaller += notes[0].letter < letter ? 1 : 0
    // All have the same size.
    assert.equal(new Set(notes.map((note) => note.letter)).size, 1)
  }
  assert.ok(moved > 20 && smaller > 20 && missing > 0, `${moved} moved, ${smaller} smaller, ${missing} missing`)
})

test('a legend goes if it takes the room of the notes', () => {
  const place = { x: 700, height: 321, long: false }
  const goes = (counts: number[], rows = [800, 800], more: Partial<typeof place> = {}, letter = 28) =>
    legendGoes(counts, rows, { ...place, ...more }, letter)
  // Two rows leave room for seven notes beside the plot, with letters one step smaller. That is good enough.
  assert.deepEqual([goes([7]), goes([8])], [false, true])
  // For so many, it would not help.
  assert.deepEqual([goes([14]), goes([15])], [true, false])
  // A legend that is not above them takes nothing from them, however many there are.
  assert.equal(goes([12], [600, 500]), false)
  // Of three rows, only those that reach that far count, and more of them are on further pages.
  assert.deepEqual([goes([7], [800, 800, 800]), goes([7], [800, 800, 500])], [true, false])
  assert.equal(goes([6], [800, 800, 800, 800, 800]), false)
  // The last name along the axis may reach below them.
  const long = { long: true }
  assert.deepEqual([goes([6], undefined, long), goes([7], undefined, long)], [false, true])
  assert.deepEqual([goes([12], undefined, long), goes([13], undefined, long)], [true, false])
  // In the plot, there is always the whole legend above the notes, and the names below. All may have to move beside it.
  const inPlot = (...counts: number[]) => goes(counts, [500, 500])
  assert.deepEqual([inPlot(1, 5), inPlot(1, 6), inPlot(1, 11), inPlot(1, 12)], [false, true, true, false])
  const further = (count: number) => goes([1, count], [500, 500, 500, 500, 500])
  assert.deepEqual([further(4), further(5)], [false, true])
  // Letters of a usual size have room.
  assert.deepEqual(
    [goes([12], [400, 400], { x: 300, height: 240 }, 12), goes([12], [400, 400], { x: 300, height: 180 }, 12)],
    [false, true],
  )
})
