import assert from 'node:assert/strict'
import { test } from 'node:test'
import { cross, larger, meet, type Point, within } from '../src/chart-areas.ts'
import { columnNear, inColumn, lineTo, under, type Way } from '../src/chart-note-column.ts'
import type { Around } from '../src/chart-notes.ts'
import { area } from './shapes.ts'

const LETTER = 12
const WIDTH = 60
/** The height of a note. */
const TALL = 1.3 * LETTER

const around = (more: Partial<Around> = {}): Around => ({
  room: area(0, 0, 400, 200),
  numbers: [],
  names: [],
  columns: [],
  ...more,
})
const flat = (y: number, from = 0, to = 400): Point[] => [
  [from, y],
  [to, y],
]

/** The notes at these ends. Whatever happens: they are in the picture, in the order of the ends, and lie on no word or dot. */
function check(ends: Point[], picture = around(), others: Point[] = [], letter = LETTER, ways: Way[] = []) {
  const width = (WIDTH * letter) / LETTER
  const widths = ends.map(() => width)
  const column = columnNear(ends, widths, picture, { others, ways }, letter)
  assert.equal(column.middles.length, ends.length)
  const notes = ends.flatMap((end, i) => {
    const y = column.middles[i]
    return y === undefined ? [] : [{ y, paper: under(column, y, width, letter), way: lineTo(end, column, y, letter) }]
  })
  const room = { ...picture.room, top: picture.room.top - 1e-9, bottom: picture.room.bottom + 1e-9 }
  for (const [i, { paper, way }] of notes.entries()) {
    assert.ok(paper.left >= room.left && paper.right <= room.right, 'beside the picture')
    assert.ok(paper.top >= room.top && paper.bottom <= room.bottom, 'above or below the picture')
    assert.ok(!i || paper.top > notes[i - 1].paper.bottom - 1e-9, 'on the note above it')
    for (const word of [...picture.numbers, ...picture.names]) {
      assert.ok(!meet(paper, word), 'on a word')
      assert.equal(within(...way, word), 0, 'its line runs through a word')
    }
    for (const [x, y] of others) assert.ok(!meet(paper, area(x - 5, y - 5, 10, 10)), 'on the end of another line')
  }
  const covered = notes.reduce(
    (sum, { paper }) =>
      sum +
      (picture.lines ?? [])
        .flatMap((line) => line.slice(1).map((to, i) => within(line[i], to, paper)))
        .reduce((a, b) => a + b, 0),
    0,
  )
  return { ...column, notes, covered }
}
const near = (is: number | undefined, wanted: number, by = 1) =>
  assert.ok(Math.abs((is ?? Infinity) - wanted) <= by, `${is} instead of ${wanted}`)

test('notes stand as near to the ends of their lines as the others allow', () => {
  const column = (...wanted: number[]) => inColumn(wanted, 16, 0, 200)
  assert.deepEqual(column(20, 60, 100), [20, 60, 100])
  assert.deepEqual(column(50, 50), [42, 58])
  assert.deepEqual(column(50, 50, 50), [34, 50, 66])
  assert.deepEqual(column(20, 100, 104), [20, 94, 110])
  // Not above the first place, nor below the last one.
  assert.deepEqual(column(2, 3), [8, 24])
  assert.deepEqual(column(199, 200), [176, 192])
  assert.deepEqual(inColumn([5, 5, 5], 16, 0, 48), [8, 24, 40])
  assert.deepEqual(column(), [])
})

test('in many random columns, no note could be nearer without pushing another one away', () => {
  let seed = 11
  const random = (to: number) => {
    seed = (seed * 16807) % 2147483647
    return seed % to
  }
  for (let i = 0; i < 200; i++) {
    const wanted = Array.from({ length: 1 + random(12) }, () => random(200)).sort((a, b) => a - b)
    const middles = inColumn(wanted, 16, 0, 200)
    const fits = (all: number[]) =>
      all.every((y, n) => y >= 8 - 1e-9 && y <= 192 + 1e-9 && (!n || y - all[n - 1] >= 16 - 1e-9))
    const way = (all: number[]) => all.reduce((sum, y, n) => sum + (y - wanted[n]) ** 2, 0)
    assert.ok(fits(middles), `${wanted}`)
    // Several that touch can only move together.
    for (let from = 0; from < wanted.length; from++)
      for (let to = from + 1; to <= wanted.length; to++)
        for (const by of [-1, 1]) {
          const moved = middles.map((y, n) => (n >= from && n < to ? y + by : y))
          assert.ok(!fits(moved) || way(moved) >= way(middles) - 1e-6, `${wanted}`)
        }
  }
})

test('in the plot, notes stand right beside the ends', () => {
  const apart = check([
    [100, 40],
    [100, 100],
  ])
  assert.deepEqual([apart.side, apart.x], [1, 100 + 1.7 * LETTER])
  near(apart.middles[0], 40, 0.01)
  near(apart.middles[1], 100)
  // Closer to each other than a note is high, they push each other away, and the one in the middle stays.
  const close = check([
    [100, 100],
    [100, 102],
    [100, 104],
  ])
  near(close.middles[1], 102)
  assert.equal(close.notes.length, 3)
  for (const [i, { y }] of close.notes.slice(1).entries()) near(y - close.notes[i].y, TALL, 0.01)
  // Those that do not end at one place still begin at one.
  const slanted = check([
    [80, 60],
    [100, 100],
  ])
  assert.equal(slanted.x, 100 + 1.7 * LETTER)
})

test('where notes are lower, they stand closer together', () => {
  const ends: Point[] = [
    [100, 100],
    [100, 101],
    [100, 102],
  ]
  const low = 1.1 * LETTER
  const { middles, tall, ...edge } = columnNear(ends, [60, 60, 60], around(), { others: [], ways: [] }, LETTER, low)
  assert.equal(tall, low)
  for (const [i, y = 0] of middles.slice(1).entries()) near(y - (middles[i] ?? 0), low, 0.01)
  const paper = under(edge, middles[0] ?? 0, 60, LETTER, low)
  near(paper.bottom - paper.top, low, 0.01)
  // Three of them have room where only two of the usual height do.
  const room = area(0, 80, 400, 40)
  const places = (height?: number) =>
    columnNear(ends, [60, 60, 60], around({ room }), { others: [], ways: [] }, LETTER, height).middles
  assert.deepEqual(
    [places(), places(low)].map((all) => all.filter((y) => y !== undefined).length),
    [2, 3],
  )
  // The same between two words.
  const names = [area(110, 60, 90, 33), area(110, 107, 90, 33)]
  const between = (height?: number) =>
    columnNear([[100, 100]], [60], around({ names }), { others: [], ways: [] }, LETTER, height)
  const beside = 100 + 1.7 * LETTER
  near(between(low).middles[0], 100)
  assert.deepEqual([between(low).x === beside, between().x === beside], [true, false])
})

test('from an end to its note there is one straight line, which touches neither the dot nor the letters', () => {
  const [right, left] = ([1, -1] as const).map((side) => lineTo([100, 50], { side, x: 100 + side * 20 }, 60, LETTER))
  assert.deepEqual([right[0][0] > 105, right[1][0] < 120, right[0][1], right[1][1]], [true, true, 50, 60])
  assert.deepEqual([left[0][0] < 95, left[1][0] > 80, left[0][1], left[1][1]], [true, true, 50, 60])
  // On the left, the letters end where they begin on the right.
  const papers = ([1, -1] as const).map((side) => under({ side, x: 120 }, 60, 50, LETTER))
  assert.deepEqual(
    papers.map((paper) => [paper.left, paper.right]),
    [
      [117, 173],
      [67, 123],
    ],
  )
  for (const { top, bottom } of papers) near(bottom - top, TALL, 0.01)
})

test('notes make room for a line that goes on', () => {
  // Right between two ends, and right where the only one is.
  for (const ends of [
    [
      [100, 94],
      [100, 106],
    ],
    [[100, 100]],
  ] as Point[][]) {
    const { covered, side, x, notes } = check(ends, around({ lines: [flat(100)] }))
    assert.deepEqual([covered, side, x], [0, 1, 100 + 1.7 * LETTER])
    // They do not touch it either.
    for (const { paper } of notes) assert.ok(Math.max(paper.top - 100, 100 - paper.bottom) > 0.1 * LETTER)
  }
  // The one that ends there comes from the left, and does not matter.
  const { middles } = check([[100, 100]], around({ lines: [flat(100, 0, 100)] }))
  near(middles[0], 100, 0.01)
  // Rather a bit farther away than on a line.
  const steep: Point[] = [
    [130, 0],
    [130, 200],
  ]
  const far = check([[100, 100]], around({ room: area(80, 0, 320, 200), lines: [steep] }))
  assert.ok(far.covered === 0 && far.x > 130 && far.x < 160)
  // It is enough if one of them is wide enough to reach a line.
  const line: Point[] = [
    [220, 0],
    [220, 200],
  ]
  const two: Point[] = [
    [150, 50],
    [150, 100],
  ]
  assert.equal(columnNear(two, [20, 80], around({ lines: [line] }), { others: [], ways: [] }, LETTER).side, -1)
  assert.equal(columnNear(two, [20, 40], around({ lines: [line] }), { others: [], ways: [] }, LETTER).side, 1)
})

test('the ways to the notes are neither long nor steep', () => {
  // Below 60 are lines everywhere, so the note has to go up a lot.
  const lines = Array.from({ length: 30 }, (_, i) => flat(65 + 5 * i))
  const [{ way }] = check([[100, 180]], around({ room: area(90, 0, 310, 200), lines })).notes
  assert.ok(way[0][1] - way[1][1] > 110 && way[1][0] - way[0][0] > 40)
  // Rather on lines than so far away that nobody sees what it belongs to.
  const until = (to: number) => Array.from({ length: 41 }, (_, i) => flat(5 * i, 0, to))
  assert.ok(check([[100, 100]], around({ lines: until(170) })).x > 170)
  assert.ok(check([[100, 100]], around({ lines: until(190) })).x < 190)
  // Two loops, each of which ends where it began. Above them is a free corner, and both notes go there.
  const loop = (...ys: number[]) => ys.map((y, i): Point => [59 + 53 * (i < 7 ? i : 12 - i), y])
  const soft = loop(216, 215, 206, 160, 78, 43, 37, 37, 46, 92, 174, 209, 215)
  const hard = loop(198, 198, 196, 186, 140, 78, 58, 54, 56, 66, 112, 174, 194)
  const corner = check(
    [
      [59, 194],
      [59, 215],
    ],
    around({ room: area(29, 0, 381, 216), lines: [soft, hard] }),
  )
  assert.deepEqual([corner.notes.length, corner.covered], [2, 0])
  for (const { way } of corner.notes) {
    assert.ok(way[1][1] < 110)
    assert.ok(Math.hypot(way[1][0] - way[0][0], way[1][1] - way[0][1]) < 11 * LETTER)
  }
})

test('notes stand on the left of the ends if that is better, but not if it makes no difference', () => {
  const sideOf = (ends: Point[], more?: Partial<Around>) => check(ends, around(more)).side
  assert.equal(sideOf([[200, 100]]), 1)
  // No room at the right.
  assert.equal(sideOf([[380, 100]]), -1)
  const many = (from: number, to: number) => Array.from({ length: 20 }, (_, i) => flat(i * 10 + 5, from, to))
  assert.equal(sideOf([[200, 100]], { lines: many(200, 400) }), -1)
  assert.equal(sideOf([[200, 100]], { lines: many(0, 200) }), 1)
  // A bit more to go around on the right is no reason. Else notes would jump from side to side while a slider moves.
  assert.equal(sideOf([[200, 100]], { lines: [flat(100, 200)] }), 1)
})

test('notes lie neither on words nor on the ends of other lines', () => {
  const ends: Point[] = [
    [100, 95],
    [100, 105],
  ]
  const free = check(ends)
  // The place where they would be is taken by a name, by a note that is already there, and by an end.
  const [{ paper }] = free.notes
  assert.equal(check(ends, around({ names: [paper] })).notes.length, 2)
  assert.equal(check(ends, around({ numbers: [paper] })).notes.length, 2)
  assert.equal(check(ends, around(), [[130, 100]]).notes.length, 2)
  // Words that are elsewhere do not matter.
  const elsewhere = [area(300, 90, 50, 20), area(110, 130, 80, 16), area(110, 50, 80, 16)]
  const { middles, side } = check([[100, 100]], around({ names: elsewhere }))
  assert.equal(side, 1)
  near(middles[0], 100, 0.01)
  // Nothing behind a wall, as the way to it would run through that.
  const wall = [area(110, 0, 5, 200), area(85, 0, 5, 200)]
  assert.equal(check(ends, around({ names: wall })).notes.length, 0)
  // The way from the end on the left runs around the next one. Else it would seem to come from there.
  const row: Point[] = [
    [100, 100],
    [125, 100],
  ]
  const room = area(80, 0, 320, 200)
  const { notes } = check(row, around({ room }))
  assert.equal(notes.length, 2)
  assert.equal(within(...notes[0].way, area(120, 95, 10, 10)), 0)
  // The same with one that has its note elsewhere, if this note goes to the other side of it.
  const line: Point[] = [
    [150, 0],
    [150, 200],
  ]
  const [behind] = check([[100, 100]], around({ room, lines: [line] }), [[125, 100]]).notes
  assert.ok(behind.paper.left > 150)
  assert.equal(within(...behind.way, area(120, 95, 10, 10)), 0)
})

test('the line to another note is neither cut in two by letters nor crossed', () => {
  const at = (...way: Way) => check([[100, 100]], around({ room: area(80, 0, 320, 200) }), [], LETTER, [way])
  const free = at([300, 0], [300, 200])
  near(free.middles[0], 100, 0.01)
  // Through the middle of the letters. If it only just touches them, everybody still sees where it goes.
  const { left, right, top, bottom } = free.notes[0].paper
  const way: Way = [
    [left + 20, top - 30],
    [left + 40, bottom + 30],
  ]
  assert.ok(within(...way, free.notes[0].paper) > LETTER)
  assert.ok(within(...way, larger(at(...way).notes[0].paper, -LETTER / 4)) <= LETTER / 4)
  near(at([right - 9, top], [right + 3, top + 9]).middles[0], 100, 0.01)
  // Between the end and its note, from below and from above.
  for (const [to, side] of [
    [200, -1],
    [0, 1],
  ]) {
    const [{ y, way }] = at([111, 100 + 10 * side], [111, to]).notes
    assert.ok(side * (y - 100) > 10, `at ${y}`)
    assert.ok(!cross(...way, [111, 100 + 10 * side], [111, to]))
  }
  assert.deepEqual(at([111, 0], [111, 200]).middles, [undefined])
})

test('without a good place for all, some notes are left out, but never the first one', () => {
  const ends = [20, 24, 28, 32, 36].map((y): Point => [100, y])
  assert.equal(check(ends, around({ room: area(0, 0, 400, 2.5 * TALL) })).notes.length, 2)
  assert.equal(check(ends, around({ room: area(0, 0, 400, TALL - 1) })).notes.length, 0)
  // Where there are lines everywhere, it would hide too many of them.
  const lines = Array.from({ length: 50 }, (_, i) => flat(i * 4 + 1))
  const { middles } = check(ends, around({ lines }))
  assert.deepEqual(
    middles.map((y) => y !== undefined),
    [true, false, false, false, false],
  )
  // On one line it still says more than it hides.
  assert.equal(check(ends, around({ lines: [flat(8), flat(48), flat(88)] })).notes.length, 5)
})

test('with larger letters, everything in a column is larger', () => {
  const twice = (points: Point[]) => points.map(([x, y]): Point => [2 * x, 2 * y])
  const ends: Point[] = [
    [100, 90],
    [104, 97],
  ]
  const line: Point[] = [
    [90, 100],
    [160, 90],
    [400, 60],
  ]
  const small = check(ends, around({ lines: [line] }), [[150, 80]])
  const large = check(
    twice(ends),
    around({ room: area(0, 0, 800, 400), lines: [twice(line)] }),
    [[300, 160]],
    2 * LETTER,
  )
  near(large.x, 2 * small.x, 1e-9)
  for (const [i, y] of small.middles.entries()) near(large.middles[i], 2 * (y ?? 0), 1e-9)
})

test('in hundreds of pictures, a column covers little of the lines, and the ways to it are short', () => {
  let seed = 5
  const random = (to: number) => {
    seed = (seed * 16807) % 2147483647
    return seed % to
  }
  let [ends, shown, covered, long, beside] = [0, 0, 0, 0, 0]
  for (let i = 0; i < 150; i++) {
    const stop = 2 + random(4)
    const lines = Array.from({ length: 2 + random(6) }, (_, n) => {
      let y = 30 + random(140)
      return Array.from({ length: n % 3 ? stop : 8 }, (_, k): Point => {
        y = Math.max(25, Math.min(195, y + random(50) - 25))
        return [k * 40 + 5, y]
      })
    })
    const last = (n: number) =>
      lines.filter((_, k) => Boolean(k % 3) === Boolean(n)).map((line) => line.at(-1) as Point)
    const early = last(1).sort((a, b) => a[1] - b[1])
    const picture = around({ lines, names: [area(0, 0, 200, 16)] })
    const found = check(early, picture, last(0))
    ends += early.length
    shown += found.notes.length
    covered += found.covered
    for (const { way } of found.notes) long += Math.hypot(way[1][0] - way[0][0], way[1][1] - way[0][1])
    if (found.side > 0) beside++
  }
  const said = `${shown} of ${ends} notes, ${beside} on the right, ${covered / shown} px covered, ${long / shown} px long`
  assert.ok(shown === ends && beside > 100 && covered / shown < 2 && long / shown < 2.5 * LETTER, said)
})
