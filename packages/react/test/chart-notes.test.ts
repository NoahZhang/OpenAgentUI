import assert from 'node:assert/strict'
import { test } from 'node:test'
import { type Area, cross, type Point, within } from '../src/chart-areas.ts'
import type { Said } from '../src/chart-columns.ts'
import { type Around, arrange, type Note, notesApart } from '../src/chart-notes.ts'
import { area, contextOf, lineOf, type Shape, shape } from './shapes.ts'

const LETTER = 12
const meet = (a: Area, b: Area) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
const around = (more: Partial<Around> = {}): Around => ({
  room: area(0, 0, 400, 200),
  numbers: [],
  names: [],
  columns: [],
  ...more,
})
/** As the library places it: 60 by 26, with a straight line to its lower edge. */
const note = (left: number, top: number, at: Note['at'], line?: Note['line']): Note => {
  const paper = area(left, top, 60, 26)
  const end = Math.max(paper.left, Math.min(paper.right, at[0]))
  return { paper, at, line, way: line ? [] : [at, [end, paper.bottom]] }
}
/** Which of these the line of a note runs through. */
const under = (way: Note['way'] = [], areas: readonly Area[]) =>
  areas.filter((a) => way.slice(1).some((to, i) => within(way[i], to, a) > 0))
/** Whether a line only goes up, down and along. */
const isSquare = (way: Note['way']) => way.slice(1).every(([x, y], i) => x === way[i][0] || y === way[i][1])
const near = (is: number | undefined, wanted: number) =>
  assert.ok(Math.abs((is ?? Infinity) - wanted) < 0.02, `${is} instead of ${wanted}`)

/** Whatever happens: a note is in the picture, lies on nothing, and its line leads to it. */
function check(notes: Note[], picture: Around) {
  const places = arrange(notes, picture, LETTER)
  places.forEach((place, i) => {
    if (!place) return
    const { paper, way } = place
    for (const t of [...picture.numbers, ...picture.names]) assert.ok(!meet(paper, t), `note ${i} on a word`)
    places.forEach((other, j) => {
      assert.ok(!other || i === j || !meet(paper, other.paper), `note ${i} on note ${j}`)
    })
    const { room } = picture
    assert.ok(paper.left >= room.left && paper.right <= room.right, 'beside the picture')
    assert.ok(paper.top >= room.top && paper.bottom <= room.bottom, 'above or below the picture')
    assert.deepEqual([paper.right - paper.left, paper.bottom - paper.top].map(Math.round), [60, 26])
    if (!way.length) return assert.ok(notes[i].line, 'no line')
    if (picture.lines?.length) assert.equal(way.length, 2, 'not straight')
    else assert.ok(place === notes[i] || isSquare(way), 'slanted')
    assert.deepEqual(way[0], notes[i].at)
    const [x, y] = way.at(-1) as Note['at']
    assert.ok(x >= paper.left && x <= paper.right && y >= paper.top && y <= paper.bottom, 'the line ends elsewhere')
  })
  return places
}

test('a note that lies on nothing stays where it is, and so does its line', () => {
  const plain = note(170, 40, [200, 100])
  assert.equal(check([plain], around({ numbers: [area(185, 110, 30, 12)] }))[0], plain)
  // Slanted lines, each of which cuts one corner off a number, or just passes by.
  const number = area(190, 90, 20, 20)
  for (const [x, y, way] of [
    [207, 93, 1],
    [193, 93, -1],
    [193, 107, 1],
    [207, 107, -1],
  ])
    for (const [away, stays] of [
      [0, false],
      [8, true],
    ] as const) {
      const [fromX, toY] = [x + (x > 200 ? away : -away) - 60 * way, y + 60]
      const at: Note['at'] = [fromX, y - 60]
      const slanted = { ...note(fromX + 120 * way - 30, toY, at), way: [at, [fromX + 120 * way, toY]] as const }
      const [place] = check([slanted], around({ numbers: [number] }))
      assert.equal(place?.paper, slanted.paper)
      assert.equal(place === slanted, stays, `${x} ${y} ${away}`)
      if (!stays) assert.deepEqual(under(place?.way, [number]), [])
    }
})

test('a note that lies on a number goes to the nearest free place', () => {
  const at: Note['at'] = [200, 100]
  const numbers = [area(240, 95, 30, 12)]
  const [above] = check([note(210, 90, at)], around({ numbers }))
  // In the middle, near its point but not on it.
  assert.equal(above?.paper.left, 170)
  near(above?.paper.bottom, 92.2)
  assert.deepEqual(above?.way, [at, [200, above?.paper.bottom]])
  // The names along the axes and in the legend count as well.
  const over = area(150, 60, 100, 12)
  near(check([note(210, 90, at)], around({ numbers, names: [over] }))[0]?.paper.top, 107.8)
  const [beside] = check([note(210, 90, at)], around({ numbers, names: [over, area(150, 120, 100, 12)] }))
  near(beside?.paper.right, 192.2)
  assert.deepEqual([beside?.paper.top, beside?.way.length], [87, 2])
  // Rather above than below, if it is about as near.
  near(check([note(180, 90, at)], around({ numbers: [area(180, 94.7, 10, 10)] }))[0]?.paper.bottom, 91.7)
  // If not in the middle, then as near to it as something allows.
  const small = [area(253, 70, 10, 10), area(165, 70, 10, 10), area(195, 110, 10, 10)]
  assert.equal(check([note(180, 100, at)], around({ numbers: small }))[0]?.paper.left, 178)
  for (const [x, y] of [
    [5, 100],
    [395, 100],
    [200, 5],
    [200, 195],
  ])
    check([note(170, 60, [x, y])], around({ numbers: [area(180, 70, 40, 12)] }))
})

test('a note rather lies on a pale column than on a marked one', () => {
  const [left, right] = [area(130, 0, 50, 200), area(220, 0, 50, 200)]
  for (const pale of [true, false]) {
    const columns = [
      { ...left, pale },
      { ...right, pale: !pale },
    ]
    const [place] = check([note(170, 100, [200, 100])], around({ columns, numbers: [area(190, 110, 20, 12)] }))
    assert.equal(place?.paper.left, pale ? 157 : 183)
  }
})

test('notes do not lie on each other, nor on what another one is about', () => {
  const notes = [note(170, 60, [200, 100]), note(180, 65, [210, 100]), note(190, 70, [220, 100])]
  assert.equal(check(notes, around()).filter(Boolean).length, 3)
  const end = area(219, 79, 2, 2)
  const [moved] = check([note(170, 60, [200, 100]), note(230, 30, [220, 80])], around())
  assert.ok(moved && !meet(moved.paper, end), 'stays on it')
  const [chosen] = check(
    [note(170, 60, [200, 100]), note(230, 30, [220, 80])],
    around({ numbers: [area(172, 62, 9, 9)] }),
  )
  assert.ok(chosen && !meet(chosen.paper, end), 'goes there')
  // One that already has a good place keeps it, whatever comes before it in the list.
  const good = note(190, 70, [220, 100])
  assert.equal(check([note(200, 80, [100, 20]), good], around())[1], good)
})

/** Numbers all over the left part of a picture, two pixels apart. */
const carpet = (width: number) =>
  Array.from({ length: (width / 40) * 10 }, (_, i) => area(Math.floor(i / 10) * 40, (i % 10) * 20, 38, 18))

test('without a free place that is near enough, a note is left out', () => {
  const room = area(0, 0, 600, 200)
  const lost = [note(30, 90, [20, 100])]
  assert.ok(check(lost, around({ room, numbers: carpet(80) }))[0])
  assert.deepEqual(check(lost, around({ room, numbers: carpet(400) })), [undefined], 'too far away')
  const tight = { room: area(0, 0, 70, 60), numbers: [area(20, 26, 30, 12)] }
  assert.deepEqual(check([note(5, 30, [35, 58])], around(tight)), [undefined], 'only on a number')
  // Close to something is better than nowhere.
  const [close] = check([note(5, 30, [35, 58])], around({ ...tight, numbers: [area(20, 27, 30, 12)] }))
  assert.equal(close?.paper.bottom, 26.5)
  // What the mean is, only its note says. So it lies on as few numbers as it can, and stays if there is no place at all.
  const line: Note['line'] = [
    [0, 100],
    [20, 100],
  ]
  const mean = [note(30, 90, [20, 100], line)]
  const [place] = arrange(mean, around({ room, numbers: carpet(600) }), LETTER)
  const covered = ({ paper }: Pick<Note, 'paper'>) => carpet(600).filter((n) => meet(n, paper)).length
  assert.ok(place && covered(place) < covered(mean[0]))
  assert.equal(arrange(mean, around({ room, names: carpet(600) }), LETTER)[0]?.paper, mean[0].paper)
})

test('no number gets lost because the only place for its note is taken', () => {
  // Two free places. The first note can go to both, the second one only to the one on the left.
  const names = [area(0, 0, 400, 50), area(90, 50, 200, 34), area(0, 84, 400, 116)]
  const [first, second] = [note(110, 40, [150, 100]), note(10, 100, [10, 100])]
  const lefts = (notes: Note[], more: Partial<Around> = {}) =>
    check(notes, around({ names, ...more })).map((place) => place && Math.round(place.paper.left))
  assert.deepEqual(lefts([first, second]), [27, undefined])
  // Its number would stand in the free place. As long as there is no note, that is hidden.
  const number = area(30, 60, 30, 12)
  assert.deepEqual(lefts([first, { ...second, number }]), [293, 0], 'it chooses first')

  // This one is too wide for any place. So the number comes back, and the others keep away from it.
  const wide = { ...second, paper: area(10, 100, 100, 26) }
  assert.deepEqual(lefts([first, wide]), [27, undefined])
  assert.deepEqual(lefts([first, { ...wide, number }]), [293, undefined])
  assert.deepEqual(lefts([{ ...wide, number }, first]), [undefined, 293])
  // Unless another one says it too.
  assert.deepEqual(lefts([{ ...wide, number }, second, first]), [undefined, 0, 293])
  // Then there may be no place for the next one either.
  const next = { ...first, number: area(330, 60, 30, 12) }
  const room = area(0, 0, 300, 200)
  assert.deepEqual(lefts([next, { ...wide, number }]), [293, undefined])
  assert.deepEqual(lefts([next, { ...wide, number }], { room }), [undefined, undefined])
  const third = note(110, 40, [250, 100])
  assert.deepEqual(lefts([next, third], { room }), [27, undefined])
  assert.deepEqual(lefts([next, third, { ...wide, number }]), [293, undefined, undefined])
})

test('the note of a mean stays beside its line', () => {
  const across: Note['line'] = [
    [0, 100],
    [400, 100],
  ]
  const numbers = [area(350, 80, 30, 12), area(350, 110, 30, 12), area(250, 110, 30, 12)]
  const [above] = check([note(340, 70, [400, 100], across)], around({ numbers }))
  assert.deepEqual([above?.way, above?.paper.right], [[], 347])
  near(above?.paper.bottom, 95.2)
  const down: Note['line'] = [
    [200, 0],
    [200, 200],
  ]
  const [beside] = check([note(205, 5, [200, 0], down)], around({ numbers: [area(210, 10, 30, 12)] }))
  assert.deepEqual([beside?.way, beside?.paper.right, beside?.paper.top], [[], 195.2, 0])
  // On columns if need be, as long as it stays there.
  const columns = [{ ...area(0, 50, 400, 150), pale: false }]
  const [on] = check([note(340, 70, [400, 100], across)], around({ numbers, columns }))
  assert.deepEqual(on, above)
  // With words all along, it goes further away and gets a line.
  const all = Array.from({ length: 11 }, (_, i) => [area(i * 40, 80, 38, 12), area(i * 40, 110, 38, 12)]).flat()
  const [far] = check([note(340, 70, [400, 100], across)], around({ numbers: all }))
  assert.ok(far && far.way.length > 1)
})

test('the line of a note runs around words, marked columns and other notes', () => {
  // One number is in the way of the slanted line, the other two are in the way of the short ones around the corner.
  const at: Note['at'] = [250, 100]
  const numbers = [area(265, 65, 20, 12), area(270, 94, 20, 12), area(240, 60, 20, 12)]
  const [between] = check([{ ...note(300, 20, at), way: [at, [300, 46]] }], around({ numbers }))
  assert.equal(between?.paper.left, 300)
  assert.deepEqual(under(between?.way, numbers), [])

  // Two parts of a bar. The note of the first one has to stand behind the second, and its point is a hair inside of that.
  const columns = [0, 60].map((left) => ({ ...area(left, 90, 60, 20), pale: false }))
  const inner = columns.map((c) => area(c.left + 0.5, c.top + 0.5, 59, 19))
  const names = [area(0, 0, 400, 80), area(0, 120, 400, 80)]
  const bar = [note(60, 80, [60 + 1e-9, 100])]
  const [behind] = check(bar, around({ columns, numbers: inner.map((c) => area(c.left + 14, 94, 30, 12)), names }))
  assert.deepEqual([behind?.paper.left, under(behind?.way, [...inner, ...names])], [123, []])
  // Pale ones do no harm.
  const [straight] = check(
    [note(10, 60, [60, 100])],
    around({ columns: columns.map((c) => ({ ...c, pale: true })), names }),
  )
  assert.equal(under(straight?.way, inner).length, 1)

  // The second one can only stand above the first.
  const both = [note(170, 60, [200, 100]), note(180, 65, [225, 95])]
  const walls = [area(0, 0, 160, 200), area(240, 0, 160, 84), area(160, 105, 240, 95)]
  const [first, second] = check(both, around({ names: walls }))
  assert.equal(first, both[0])
  assert.ok(second && second.paper.bottom < 60)
  assert.deepEqual(under(second.way, [first.paper, ...walls]), [])
})

test('of two equally long ways around something, rounding does not decide', () => {
  for (const hair of [-1e-9, 0, 1e-9]) {
    const [, above] = check([note(170, 60, [200, 100]), note(170, 30, [200 + hair, 102])], around())
    assert.deepEqual([above?.paper.left, above?.way[1][0]], [170, 167])
  }
})

test('with larger letters, everything is larger', () => {
  const twice = (a: Area) => area(a.left * 2, a.top * 2, (a.right - a.left) * 2, (a.bottom - a.top) * 2)
  const numbers = [area(240, 95, 30, 12)]
  const { paper, at, way } = note(210, 90, [200, 100])
  const [small] = check([{ paper, at, way }], around({ numbers }))
  const large: Note = { paper: twice(paper), at: [400, 200], way: way.map(([x, y]) => [x * 2, y * 2]) }
  const [place] = arrange([large], around({ room: area(0, 0, 800, 400), numbers: numbers.map(twice) }), LETTER * 2)
  assert.ok(small && place)
  assert.deepEqual(place.paper, twice(small.paper))
  assert.deepEqual(
    place.way,
    small.way.map(([x, y]) => [x * 2, y * 2]),
  )
})

test('in hundreds of crowded pictures, no note lies on anything', () => {
  let seed = 7
  const random = (to: number) => {
    seed = (seed * 16807) % 2147483647
    return seed % to
  }
  let placed = 0
  for (let i = 0; i < 300; i++) {
    const columns = Array.from({ length: 3 + random(6) }, (_, n) => {
      const height = 20 + random(140)
      return { ...area(n * 45 + 5, 200 - height, 36, height), pale: n % 4 > 0 }
    })
    const numbers = columns.map((c) => area(c.left + 3, (c.top + c.bottom) / 2 - 6, 30, 12))
    const notes = Array.from({ length: 1 + random(4) }, (_, n) => {
      const { left, top } = columns[n % columns.length]
      return note(Math.max(0, Math.min(340, left + random(80) - 40)), Math.max(0, top - random(60)), [left + 18, top])
    })
    placed += check(notes, around({ columns, numbers, names: [area(0, 0, 90, 16)] })).filter(Boolean).length
  }
  assert.ok(placed > 500, `${placed} notes`)
})

test('how much of a straight line is in an area', () => {
  const box = area(10, 10, 20, 20)
  const of = (from: Point, to: Point) => Math.round(within(from, to, box) * 100) / 100
  assert.deepEqual([of([0, 20], [40, 20]), of([20, 0], [20, 40]), of([40, 20], [0, 20])], [20, 20, 20])
  assert.deepEqual([of([0, 0], [40, 40]), of([0, 40], [40, 0]), of([0, 10], [20, 30])], [28.28, 28.28, 14.14])
  assert.deepEqual([of([15, 15], [18, 19]), of([20, 20], [20, 100]), of([20, 20], [20, 20])], [5, 10, 0])
  // Beside it, along an edge, past a corner, and too short to reach it.
  const none = [of([0, 5], [40, 5]), of([0, 10], [40, 10]), of([0, 25], [15, 40]), of([0, 20], [9, 20])]
  assert.deepEqual(none, [0, 0, 0, 0])
})

test('whether two straight lines cross', () => {
  const of = (...[x, y, x2, y2]: number[]) => cross([0, 0], [40, 20], [x, y], [x2, y2])
  assert.deepEqual([of(0, 20, 40, 0), of(20, 0, 20, 20), of(0, 5, 40, 6)], [true, true, true])
  // One that ends before it gets there, one beside it, and one that goes along with it.
  assert.deepEqual([of(20, 0, 20, 9), of(50, 0, 50, 40), of(0, 1, 40, 21)], [false, false, false])
})

/** How much of all lines is under a note. */
const covered = ({ paper }: Pick<Note, 'paper'>, { lines = [] }: Pick<Around, 'lines'>) =>
  lines.flatMap((line) => line.slice(1).map((to, i) => within(line[i], to, paper))).reduce((a, b) => a + b, 0)
/** A line that goes up to its point and down again. */
const peak: Point[] = [
  [0, 150],
  [200, 100],
  [400, 150],
]

test('in a chart of lines, notes keep off the lines', () => {
  const free = note(170, 40, [200, 100])
  assert.equal(check([free], around({ lines: [peak] }))[0], free)
  // Its own line, or another one: then it goes to the nearest place without any.
  const flat = (y: number): Point[] => [
    [0, y],
    [400, y],
  ]
  for (const lines of [[peak], [peak, flat(80)], [peak, flat(80), flat(130)]]) {
    const picture = around({ lines })
    const [place] = check([note(205, 95, [200, 100])], picture)
    assert.ok(place && covered(place, picture) === 0)
    // Near its point, but not on the dot there.
    assert.ok(!meet(place.paper, area(190, 90, 20, 20)))
    assert.ok(place.paper.bottom > 40 && place.paper.top < 170)
  }
  // The dot of another note is larger than its point.
  const [beside] = check([free, note(20, 20, [233, 60])], around({ lines: [peak] }))
  assert.ok(beside && !meet(beside.paper, area(228, 55, 10, 10)))
  // With lines everywhere, it goes where the fewest are. It is never left out, as nothing else says what the dot is.
  const many = Array.from({ length: 40 }, (_, i) => flat(i * 5)).filter((_, i) => i < 28 || i % 3)
  const [place] = check([note(170, 40, [200, 100])], around({ lines: many }))
  assert.ok(place && covered(place, { lines: many }) < covered(note(170, 40, [200, 100]), { lines: many }))
})

test('the line of a note rather does not cross a line of the chart', () => {
  // There is a place on both sides, and the one on the left is nearer.
  const names = [area(0, 0, 400, 70), area(0, 130, 400, 70)]
  const numbers = [area(210, 70, 12, 22), area(210, 108, 12, 22)]
  const wall: Point[] = [
    [185, 0],
    [185, 200],
  ]
  const side = (lines: Point[][]) => check([note(170, 90, [200, 100])], around({ names, numbers, lines }))[0]?.paper
  assert.ok(
    (side([
      [
        [0, 5],
        [400, 5],
      ],
    ])?.right ?? 400) < 200,
  )
  assert.ok((side([wall])?.left ?? 0) > 200)
})

test('of notes that say the same, those without a free place are left out', () => {
  const picture = around({ lines: [peak] })
  const [good, bad] = [note(20, 20, [50, 137]), note(205, 95, [200, 100])]
  const said = (...texts: (string | undefined)[]) =>
    check(
      [
        { ...bad, text: texts[0] },
        { ...good, text: texts[1] },
      ],
      picture,
    ).map(Boolean)
  assert.deepEqual(said('Highest 9', 'Highest 9'), [false, true])
  assert.deepEqual(said('Highest 9', 'Lowest 1'), [true, true])
  // Columns have no dots that would remain, so theirs do not say what they say.
  assert.deepEqual(said(undefined, undefined), [true, true])
  // One of them stays in any case.
  const both = [bad, { ...bad, at: [210, 103] as const }].map((n) => ({ ...n, text: 'Highest 9' }))
  assert.equal(check(both, picture).filter(Boolean).length, 1)
})

test('the note of a mean goes along its line to where no other line is', () => {
  const across: Note['line'] = [
    [0, 100],
    [400, 100],
  ]
  // They end right on it. Only between 100 and 200 is nothing near.
  const lines: Point[][] = [80, 95, 105, 120].flatMap((y): Point[][] => [
    [
      [0, y],
      [90, y],
    ],
    [
      [210, y],
      [400, y],
    ],
  ])
  const picture = around({ lines })
  const [place] = check([note(335, 70, [400, 100], across)], picture)
  assert.ok(place && covered(place, picture) === 0)
  near(place.paper.bottom, 95.2)
  assert.deepEqual(place.way, [])
  // Better there than nearer by and on lines.
  const steep = [130, 170, 210, 250, 290, 330, 370].map((x): Point[] => [
    [x, 0],
    [x + 5, 200],
  ])
  const [far] = check([note(335, 70, [400, 100], across)], around({ lines: steep }))
  assert.ok(far && covered(far, { lines: steep }) === 0 && far.paper.right < 130)
  // It stays at its line even if there are others all along.
  const [on] = check(
    [note(335, 70, [400, 100], across)],
    around({
      lines: [80, 95, 105, 120].map((y) => [
        [0, y],
        [400, y],
      ]),
    }),
  )
  assert.ok(on && (Math.abs(on.paper.bottom - 95.2) < 0.1 || Math.abs(on.paper.top - 104.8) < 0.1))
})

test('in a chart of lines, no line of a note runs through another note', () => {
  // The library has put both above their points, the first one between the second one and its point.
  const notes = [note(170, 50, [200, 100]), note(170, 10, [205, 101])]
  const [first, second] = check(notes, around({ lines: [peak] }))
  assert.ok(first && second)
  assert.deepEqual([under(first.way, [second.paper]), under(second.way, [first.paper])], [[], []])
  // It moves, instead of sending its line all around the other one.
  for (const { way } of [first, second])
    assert.ok(way.slice(1).reduce((sum, [x, y], i) => sum + Math.abs(x - way[i][0]) + Math.abs(y - way[i][1]), 0) < 40)
})

test('in a chart of lines, no line of a note runs through the dot of another one', () => {
  const [upper, lower] = [note(20, 20, [200, 100]), note(170, 40, [200, 130])]
  const dot = area(196, 96, 8, 8)
  assert.deepEqual(under(lower.way, [dot]), [dot])
  const [, moved] = check([upper, lower], around({ lines: [peak] }))
  assert.deepEqual(under(moved?.way, [dot]), [])
  // Even if there is only room above both.
  const names = [area(0, 60, 180, 140), area(220, 60, 180, 140), area(180, 145, 40, 55)]
  const [, above] = check([upper, lower], around({ lines: [peak], names }))
  assert.ok(above && above.paper.bottom < 60)
  assert.deepEqual(under(above.way, [dot]), [])
})

test('in a chart of lines, the line of a note has no corners, even if the note stays where it is', () => {
  // The library draws some around a corner.
  const plain = note(230, 40, [200, 100])
  const bent = { ...plain, way: [plain.at, [200, 53], [230, 53]] as const }
  const [straight] = check([bent], around({ lines: [peak] }))
  assert.deepEqual([straight?.paper, straight?.way.length], [plain.paper, 2])
  // One about a column keeps its corners.
  assert.equal(arrange([bent], around(), LETTER)[0], bent)
  // It leads to the nearest place on one of the sides, but not to a corner.
  const to = (left: number, top: number) => {
    const placed = note(left, top, [200, 100])
    const cornered = { ...placed, way: [placed.at, [200, 1], [201, 1], [200, 2]] as const }
    return check([cornered], around({ lines: [peak] }))[0]?.way.at(-1)
  }
  assert.deepEqual(to(170, 30), [200, 56])
  assert.deepEqual(
    [to(230, 30), to(110, 30)],
    [
      [230, 50],
      [170, 50],
    ],
  )
})

test('in hundreds of pictures of lines, notes cover little of them', () => {
  let seed = 23
  const random = (to: number) => {
    seed = (seed * 16807) % 2147483647
    return seed % to
  }
  let [before, after, moved] = [0, 0, 0]
  for (let i = 0; i < 150; i++) {
    const lines = Array.from({ length: 1 + random(5) }, () => {
      let y = 40 + random(120)
      return Array.from({ length: 8 }, (_, n): Point => {
        y = Math.max(5, Math.min(195, y + random(80) - 40))
        return [n * 55 + 5, y]
      })
    })
    const picture = around({ lines, names: [area(0, 0, 90, 16)] })
    const notes = Array.from({ length: 1 + random(3) }, (_, n) => {
      const [x, y] = lines[n % lines.length][1 + random(6)]
      return note(Math.max(0, Math.min(340, x - 30)), Math.max(0, y - 40), [x, y])
    })
    const places = check(notes, picture)
    places.forEach((place, n) => {
      assert.ok(place, 'left out')
      before += covered(notes[n], picture)
      after += covered(place, picture)
      if (place !== notes[n]) moved++
    })
  }
  assert.ok(moved > 100 && after < before / 20, `${moved} moved, ${Math.round(after)} of ${Math.round(before)} px`)
})

const PLOT = { width: 400, height: 200 }

/** What the engine does at every painting: one step after the other. */
function paint(options: any, labels: Shape[], shapes: Record<string, Shape[]> = {}) {
  for (const { type } of options.labelTransform) type()(labels, contextOf([360, 170], shapes))
}
const withNotes = (said?: Said[]) => {
  const options: any = { children: [{ type: () => {} }] }
  notesApart(options, PLOT, LETTER, said)
  return options
}
const highest = (left: number, top: number, at: Note['at'], width = 60) =>
  shape(area(left, top, width, 26), { text: 'Highest 694', annotationLabel: true, x0: at[0] - 30, y0: at[1] - 20 })

test('a chart with notes gets two more steps, and any other chart stays as it is', () => {
  const plain = () => ({ type: 'interval', children: [{ type: 'interval' }, { type: 'lineX' }] })
  const options: any = plain()
  notesApart(options, PLOT, LETTER)
  assert.deepEqual(options, plain())
  const theirs = () => (labels: unknown[]) => labels
  const more: any = { children: [{ type: 'interval' }, { type: () => {} }], labelTransform: [{ type: theirs }] }
  notesApart(more, PLOT, LETTER)
  assert.deepEqual([more.labelTransform.length, more.labelTransform[1].type], [3, theirs])
})

test('a note keeps clear of all that is in the picture', () => {
  const at: Note['at'] = [200, 100]
  const place = (shapes: Record<string, Shape[]>, box = area(200, 98, 40, 16), point = at) => {
    const high = highest(point[0] - 20, point[1] - 10, point)
    paint(withNotes(), [shape(box, { text: '694' }), high], shapes)
    const { min, max } = high.getBounds()
    return { left: min[0], right: max[0], top: min[1], bottom: max[1] }
  }
  near(place({}).bottom, 92.2)
  const above = area(150, 71, 100, 16)
  const hidden = shape(above, { visibility: 'hidden' })
  for (const name of ['g2-axis-label-item', 'g2-legend-item', 'navigator-controller']) {
    near(place({ [name]: [hidden] }).bottom, 92.2)
    assert.ok(place({ [name]: [shape(above)] }).top > 87, name)
  }
  // Letters have air above and below them, a whole entry of a legend does not.
  const close = [shape(area(150, 48, 100, 16))]
  near(place({ 'g2-axis-label-item': close }).bottom, 92.2)
  assert.ok(place({ 'g2-legend-item': close }).right < 200)
  // A marked column on one side, and on the other a pale one, with something on it that is no column at all.
  const sides = [area(130, 0, 50, 200), area(220, 0, 50, 200)]
  for (const [pale, wanted] of [157, 183].entries()) {
    const columns = sides.map((side, i) => shape(side, { opacity: i === pale ? 0.16 : 1 }, 'interval'))
    assert.equal(place({ element: [...columns, shape(sides[pale], {}, 'lineY')] }).left, wanted)
  }
  // Up to the edges of the picture, but not beyond them, nor on the names below the plot.
  assert.equal(place({}, area(380, 98, 20, 16), [399, 100]).right, 399)
  assert.ok(place({}, area(180, 170, 40, 16), [200, 185]).bottom <= 193)
})

test('in a chart of lines, the steps know where the lines are, and the notes beside the plot', () => {
  const at: Note['at'] = [200, 100]
  // Points of a line count from the plot, which begins at 30, 20.
  const line = lineOf([
    [0, 50],
    [360, 50],
  ])
  const topOf = (labels: Shape[], shapes: Record<string, Shape[]>) => {
    const high = highest(170, 58, at)
    paint(withNotes(), [high, ...labels], shapes)
    assert.equal(shown(high)[0], true)
    return high.getBounds().min[1]
  }
  assert.equal(topOf([], {}), 58)
  assert.notEqual(topOf([], { element: [line] }), 58)
  // One that is just fading out does not count, nor does an area without a line, nor what nobody sees.
  for (const gone of [
    { ...line, __removed__: true },
    { ...line, markType: 'area' },
    { ...line, attributes: { ...line.attributes, strokeOpacity: 0 } },
  ])
    assert.equal(topOf([], { element: [gone as Shape] }), 58)
  // A note beside the plot stays, and this one makes room for it.
  const beside = shape(area(190, 60, 60, 16), { text: 'Rome: 60', annotationLabel: true, column: 0 })
  assert.notEqual(topOf([beside], { element: [lineOf([])] }), 58)
  assert.deepEqual(beside.getBounds().min, [190, 60])
  // A second one with the same words has no free place. In a chart of columns, it would still get one.
  for (const [element, stays] of [
    [[line], false],
    [[], true],
  ] as const) {
    const [one, two] = [highest(60, 120, [90, 170]), highest(170, 58, at)]
    const number = shape(area(180, 60, 30, 16), { text: '12' })
    paint(withNotes(), [one, two, number], { element: [...element] })
    assert.deepEqual([shown(one)[0], shown(two)[0]], [true, stays])
  }
})

/** Whether its letters, its paper and its line are there. */
const shown = ({ attributes }: Shape) =>
  ['visibility', 'backgroundVisibility', 'connectorVisibility'].map((name) => attributes[name] !== 'hidden')
const [yes, no] = [Array(3).fill(true), Array(3).fill(false)]

test('a note moves with its line, and what was left out comes back at the next painting', () => {
  const options = withNotes()
  const number = shape(area(240, 95, 30, 16), { text: '694.4' })
  const high = highest(210, 85, [200, 100])
  paint(options, [number, high])
  near(high.getBounds().max[1], 92.2)
  assert.equal(high.attributes.connector, true)
  // Its line counts from the place of the note.
  const [[move, x, y]] = high.getElementById().getAttribute() as [string, number, number][]
  assert.deepEqual([move, x + high.attributes.x, y + high.attributes.y], ['M', 170, 80])
  assert.deepEqual([shown(number), shown(high)], [yes, yes])
  // No place for it any more. A mean stays, and takes the number away instead of cutting through it.
  const path = [
    [0, 90],
    [330, 90],
  ]
  const mean = shape(area(230, 85, 60, 26), { text: 'Mean 512', annotationLabel: true, annotationPath: path })
  paint(options, [number, high, mean], { 'g2-legend-item': [shape(area(0, 0, 400, 200))] })
  assert.deepEqual([shown(number), shown(high), shown(mean)], [no, no, yes])
  // The number is up to the step that places numbers.
  paint(options, [number, high])
  assert.deepEqual([shown(number), shown(high)], [no, yes])
})

test('what a note says is no number as well, unless there is no place for the note', () => {
  const at: Note['at'] = [200, 100]
  const said = [{ number: shape(area(185, 82, 30, 16), { text: '694', visibility: 'hidden' }), at }]
  const options = withNotes(said)
  const high = highest(170, 30, at)
  paint(options, [said[0].number, high])
  assert.deepEqual([shown(said[0].number)[0], shown(high)[0]], [false, true])
  const hide = () => said[0].number.attr({ visibility: 'hidden' })
  // One about another column does not say it. That may be as high as this one, or a bar that is as long as this one.
  for (const other of [highest(270, 30, [300, 100]), highest(170, 130, [200, 160])]) {
    paint(options, [said[0].number, other])
    assert.equal(shown(said[0].number)[0], true)
    hide()
  }
  const everywhere = { 'g2-legend-item': [shape(area(0, 0, 400, 200))] }
  hide()
  paint(options, [said[0].number, high], everywhere)
  assert.deepEqual([shown(said[0].number)[0], shown(high)[0]], [true, false])
  // Not even then on half of the paper of another one.
  hide()
  const path = [
    [0, 90],
    [330, 90],
  ]
  const mean = shape(area(205, 85, 60, 26), { text: 'Mean 512', annotationLabel: true, annotationPath: path })
  paint(options, [said[0].number, high, mean], everywhere)
  assert.deepEqual([shown(said[0].number)[0], shown(high)[0], shown(mean)[0]], [false, false, true])
  // A chart where the library makes no note at all.
  hide()
  paint(options, [said[0].number])
  assert.equal(shown(said[0].number)[0], true)
})

test('if a note has no place, the others make room for its number', () => {
  const number = shape(area(190, 72, 30, 16), { text: '694', visibility: 'hidden' })
  const options = withNotes([{ number, at: [200, 100] }])
  // Everything is taken but one place, and there the number would stand.
  const walls = [area(0, 0, 400, 62), area(0, 94, 400, 106), area(0, 60, 185, 36), area(251, 60, 149, 36)]
  const visible = (width: number) => {
    const labels = [highest(230, 120, [240, 130]), highest(170, 90, [200, 100], width), number]
    paint(options, labels, { 'g2-legend-item': walls.map((wall) => shape(wall)) })
    return labels.map((label) => shown(label)[0])
  }
  assert.deepEqual(visible(60), [false, true, false], 'its note comes before the other one')
  assert.deepEqual(visible(90), [false, false, true], 'too wide')
})
