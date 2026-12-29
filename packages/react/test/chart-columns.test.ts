import assert from 'node:assert/strict'
import { test } from 'node:test'
import { type Area, meet, type Point } from '../src/chart-areas.ts'
import { type Around, apart, atEnds, type Column, numbersApart, type Pen } from '../src/chart-columns.ts'
import { area, CORNER, contextOf, type Shape, shape } from './shapes.ts'

const around: Around = { room: area(0, 0, 400, 200), tip: 3, beside: 4, above: 1 }
/** 10 wide, and standing on a line at 180. Its number is 26 by 8. */
const column = (left: number, height: number, more: Partial<Column> = {}): Column => ({
  ...area(left, 180 - height, 10, height),
  down: false,
  wide: 26,
  tall: 8,
  marked: false,
  ...more,
})
/** How far along the numbers are. */
const along = (columns: Column[]) => atEnds(columns, around).map((p) => p && Math.round(p[0] * 100) / 100)

test('a number stands at the end of its column', () => {
  assert.deepEqual(atEnds([column(100, 50)], around), [[105, 123]])
  const hanging = { ...column(100, 0, { down: true }), top: 60, bottom: 110 }
  assert.deepEqual(atEnds([hanging], around), [[105, 117]])
  assert.deepEqual(atEnds([column(100, 0)], around), [[105, 173]])
  assert.deepEqual(atEnds([], around), [])
})

test('numbers next to each other give way, each as much as the other', () => {
  assert.deepEqual(along([column(100, 50), column(120, 50)]), [100, 130])
  assert.deepEqual(along([column(100, 50), column(120, 50), column(140, 50)]), [95, 125, 155])
  assert.deepEqual(along([column(100, 50), column(140, 50)]), [105, 145])
  // One above the other, there is room for both.
  assert.deepEqual(along([column(100, 50), column(120, 60)]), [105, 125])
})

test('a number stands beside a longer column and not on it', () => {
  assert.deepEqual(along([column(100, 50), column(112, 90)]), [97.67, 117])
  assert.deepEqual(along([column(100, 90), column(112, 50)]), [105, 124.33])
  assert.deepEqual(along([column(88, 90), column(100, 50), column(112, 90)]), [90, undefined, 120])
})

test('a number is always nearest to its own column', () => {
  const [low, high] = [column(100, 20), column(124, 90)]
  // Beside the high one, this has to be 5.33 to the left. That is less than half way to the next one.
  assert.deepEqual(along([low, column(112, 50, { wide: 22 }), high]), [97.67, 111.67, 129])
  assert.deepEqual(along([low, column(112, 50, { wide: 24 }), high]), [97.67, undefined, 129])
  // It is more than a third of the way, and nobody could tell which one it is about if both end at about the same height.
  assert.deepEqual(along([column(100, 48), column(112, 50, { wide: 22 }), high]), [105, undefined, 129])
  // The same for one that is a little longer. The second number needs 12, which is a third of the way to 72 and not to 68.
  const first = [column(10, 50, { wide: 30 }), column(30, 50)]
  assert.deepEqual(along([...first, column(63, 55)]), [15, undefined, 68])
  assert.deepEqual(along([...first, column(67, 55)]), [15, 47, 77])
  // A row of columns that are equally long: every second one.
  const row = [100, 112, 124, 136, 148].map((left) => column(left, 50))
  assert.deepEqual(along(row), [99, undefined, 129, undefined, 159])
})

test('marked columns come first, and then the longer ones', () => {
  const row = [100, 112, 124, 136, 148].map((left) => column(left, 50))
  assert.deepEqual(
    along(row.map((c, i) => ({ ...c, marked: i === 1 }))).map((x) => x !== undefined),
    [false, true, false, true, false],
  )
  assert.deepEqual(
    along([column(100, 50), column(112, 52), column(124, 51)]).map((x) => x !== undefined),
    [false, true, false],
  )
})

test('numbers stay in the picture', () => {
  assert.deepEqual(along([column(0, 50)]), [13])
  assert.deepEqual(along([column(390, 50)]), [387])
  // Too far from its column, or no room above or below it.
  assert.deepEqual(along([column(0, 50, { wide: 8 })]), [5])
  assert.deepEqual(along([column(-12, 50)]), [undefined])
  assert.deepEqual(along([column(100, 169)]), [105])
  assert.deepEqual(along([column(100, 170)]), [undefined])
  const hanging = (bottom: number) => ({ ...column(100, 0, { down: true }), top: 60, bottom })
  assert.deepEqual(along([hanging(189), { ...hanging(190), left: 200, right: 210 }]), [105, undefined])
})

let seed = 7
const random = (to: number) => {
  seed = (seed * 16807) % 2147483647
  return seed % to
}

test('in hundreds of crowded charts, no number at an end lies on anything', () => {
  let [placed, all] = [0, 0]
  for (let i = 0; i < 400; i++) {
    const [pitch, zero] = [6 + random(30), i % 3 ? 180 : 100]
    const columns = Array.from({ length: 2 + random(20) }, (_, n): Column => {
      const long = random(zero - 20)
      const down = zero === 100 && random(2) > 0
      const box = area(20 + n * pitch, down ? zero : zero - long, pitch * 0.8, long)
      return { ...box, down, wide: 10 + random(30), tall: 8, marked: random(9) === 0 }
    })
    const { room, tip, beside, above } = around
    const inkOf = (c: Column, [x, y]: Point) => area(x - c.wide / 2, y - c.tall / 2, c.wide, c.tall)
    const middle = (c: Column) => (c.left + c.right) / 2
    const end = (c: Column) => (c.down ? c.bottom : c.top)
    const places = atEnds(columns, around)
    const inks = places.map((p, n) => p && inkOf(columns[n], p))
    const gap = beside / 3 - 0.001
    const collides = (ink: Area, n: number) =>
      columns.some((c, m) => m !== n && meet(c, { ...ink, left: ink.left - gap, right: ink.right + gap })) ||
      inks.some(
        (other, m) =>
          other &&
          m !== n &&
          ink.left < other.right + beside - 0.01 &&
          other.left < ink.right + beside - 0.01 &&
          ink.top < other.bottom + above - 0.01 &&
          other.top < ink.bottom + above - 0.01,
      )
    const inside = (ink: Area) =>
      ink.left >= room.left && ink.right <= room.right && ink.top >= room.top && ink.bottom <= room.bottom
    columns.forEach((c, n) => {
      all++
      const own = inkOf(c, [middle(c), c.down ? c.bottom + tip + 4 : c.top - tip - 4])
      const [place, ink] = [places[n], inks[n]]
      // Nobody is left out without a reason.
      if (!place || !ink) return assert.ok(!inside(own) || collides(own, n), `${i}: ${n} would have had room`)
      placed++
      assert.ok(inside(ink), `${i}: ${n} is outside`)
      assert.ok(!collides(ink, n), `${i}: ${n} lies on something`)
      assert.equal(ink.top, own.top)
      const aside = Math.abs(place[0] - middle(c))
      const towards = (other: Column) => (place[0] - middle(c)) * (middle(other) - middle(c)) > 0
      assert.ok(aside <= c.wide / 2 + 0.01, `${i}: ${n} is too far away`)
      columns.forEach((other, m) => {
        const more = towards(other) && Math.abs(end(other) - end(c)) < 8 ? 2 : 1
        assert.ok(m === n || aside * more < Math.abs(place[0] - middle(other)), `${i}: ${n} looks like ${m}`)
      })
    })
  }
  assert.ok(placed > all / 3, `${placed} of ${all}`)
})

test('of numbers that touch, the ones that count more stay', () => {
  const areas = [area(0, 0, 20, 8), area(10, 0, 20, 8), area(32, 0, 20, 8), area(0, 9, 20, 8)]
  const stay = (order: number[], beside: number, above: number) =>
    apart(
      areas.map((a) => [a]),
      order,
      beside,
      above,
    ).map((a) => a !== undefined)
  assert.deepEqual(stay([0, 1, 2, 3], 2, 1), [true, false, true, true])
  assert.deepEqual(stay([1, 0, 2, 3], 2, 1), [false, true, true, true])
  assert.deepEqual(stay([1, 0, 2, 3], 2.5, 1), [false, true, false, true])
  assert.deepEqual(stay([0, 1, 2, 3], 2, 1.5), [true, false, true, false])
  // With a choice, the first place that is free.
  const [first, second] = [
    [area(0, 0, 20, 8), area(50, 0, 20, 8)],
    [area(10, 0, 20, 8), area(80, 0, 20, 8)],
  ]
  assert.deepEqual(apart([first, second], [0, 1], 2, 1), [first[0], second[1]])
  assert.deepEqual(apart([first, second], [1, 0], 2, 1), [first[1], second[0]])
  assert.deepEqual(apart([first, first, first], [0, 1, 2], 2, 1), [...first, undefined])
})

const SIZE = { width: 400, height: 200 }
const PLOT = [360, 170] as const
/** Every sign is 0.6 letters wide. Digits reach a little further up from the middle of the line than down. */
const pen: Pen = (text, letter) => ({ wide: text.length * letter * 0.6, up: letter * 0.4, down: letter * 0.3 })

interface Kind {
  lying?: boolean
  stacked?: boolean
  /** Stacked as well, but the parts are rows of one kind, and the total stands at the end. */
  piled?: boolean
  letter?: number
  /** All others are pale. */
  marked?: [row: number, group: number][]
  say?: (value: number) => string
}

/** Rows of values, one pixel each. Zero is where the longest ones have room: at an edge of the plot, or somewhere between. */
function chartOf(rows: number[][], kind: Kind = {}) {
  const { lying = false, piled = false, stacked = piled, letter = 14, marked, say = (value) => `${value * 10}` } = kind
  const [left, top] = CORNER
  const [some, none] = [rows.flat().some((v) => v > 0), rows.flat().every((v) => v >= 0)]
  const zero = some && !none ? 85 : none === lying ? 0 : lying ? 360 : 170
  const band = (lying ? PLOT[1] : PLOT[0]) / rows.length
  const grouped = !stacked && rows[0].length > 1
  const pitch = (band * 0.8) / (grouped ? rows[0].length : 1)
  const wide = grouped ? pitch * 0.85 : pitch
  const numbers = rows.flatMap((row, r) => {
    let from = 0
    return row.map((value, g) => {
      const at = r * band + band * 0.1 + (grouped ? g * pitch : 0)
      const [near, far] = [Math.min(from, from + value), Math.max(from, from + value)]
      if (stacked) from += value
      const box = lying
        ? area(left + zero + near, top + at, far - near, wide)
        : area(left + at, top + zero - far, wide, far - near)
      const opacity = marked && !marked.some(([mr, mg]) => mr === r && mg === g) ? 0.16 : 1
      const dependentElement = shape(box, { opacity, fill: `colour ${g}` }, 'interval')
      return shape(box, { text: say(value), datum: { category: `row ${r}`, group: g, value }, dependentElement })
    })
  })
  /** Every part has one of these too, but only the outermost says something. */
  const totals = numbers.map(({ attributes: { dependentElement, datum } }) => {
    const row = rows[Number(datum.category.slice(4))]
    const text = datum.group === row.length - 1 ? say(row.reduce((a, b) => a + b)) : ''
    const { min, max } = dependentElement.getBounds()
    return shape(area(min[0], min[1], max[0] - min[0], max[1] - min[1]), { text, datum, dependentElement })
  })
  /** What the library does: every number in the middle of its column, a hair lower than here, and in 11 pixels where columns are thin. */
  const theirs = () => (all: Shape[]) => {
    for (const n of all) {
      const { min, max } = n.attributes.dependentElement.getBounds()
      const size = grouped && wide < letter ? Math.min(letter, 11) : n.attributes.fontSize
      n.attr({ x: (min[0] + max[0]) / 2 - left, y: (min[1] + max[1]) / 2 - top + size * 0.06 })
      n.attr({ fontSize: size, fill: 'white', stroke: 'colour', lineWidth: 2 })
    }
    return all
  }
  const transform = [{ type: stacked ? 'stackY' : grouped ? 'dodgeX' : 'sortX' }]
  const labels: any[] = [{ transform: [{ type: theirs }] }, ...(piled ? [{ transform: [], whole: () => true }] : [])]
  const look = { letter, ink: 'ink', behind: 'paper' }
  const said = numbersApart({ children: [{ type: 'interval', transform, labels }] }, lying, SIZE, look, pen)
  const steps = labels.map((label) => label.transform.map((t: any) => t.type))
  /** What the engine does at every painting: it writes the numbers anew, and then one step after the other places them. */
  const paint = (shapes: Record<string, Shape[]> = {}) => {
    for (const [i, all] of [numbers, totals].entries()) {
      for (const n of all) n.attr({ fontSize: letter })
      for (const step of steps[i] ?? []) assert.equal(step()(all, contextOf(PLOT, shapes)), all)
    }
  }
  paint()
  return { numbers, totals: piled ? totals : [], said, paint, theirs, steps: steps[0] }
}

/** What there is to see of a number. */
const inkOf = ({ attributes: a }: Shape): Area | undefined => {
  if (a.visibility === 'hidden') return
  const { wide, up, down } = pen(a.text, a.fontSize)
  return area(a.x + CORNER[0] - wide / 2, a.y + CORNER[1] - up, wide, up + down)
}
const columnOf = (number: Shape): Area => {
  const { min, max } = number.attributes.dependentElement.getBounds()
  return { left: min[0], top: min[1], right: max[0], bottom: max[1] }
}
/** The names stand 9 pixels away from the plot, to the left of bars and below columns. */
const NAMES = { left: CORNER[0] - 9, top: CORNER[1] + PLOT[1] + 9 }
const onNames = (ink: Area, lying = false) => (lying ? ink.left < NAMES.left : ink.bottom > NAMES.top)
const texts = (numbers: Shape[]) => numbers.filter(inkOf).map((n) => n.attributes.text)
const near = (is: number, wanted: number) => assert.ok(Math.abs(is - wanted) < 0.01, `${is} instead of ${wanted}`)

/** Two next to each other, as wide as the numbers of the last two. */
const PAIRS = [
  [80, 60],
  [150, 90],
  [40, 120],
  [100, 100],
]
/** Thin bars. */
const NINE = [...PAIRS, ...PAIRS, [70, 90]]

test('wide columns keep their numbers the way the library writes them', () => {
  const rows = [[60], [150], [90]]
  const kinds: Kind[] = [{}, { stacked: true }, { lying: true }, { marked: [[0, 0]] }]
  for (const kind of kinds) {
    const { numbers, said, theirs, steps } = chartOf(kind.stacked ? PAIRS : rows, kind)
    assert.deepEqual([steps.length, steps[1]], [3, theirs])
    assert.equal(said.length, 0)
    for (const n of numbers) {
      const { x, y, fontSize, fill, stroke } = n.attributes
      const c = columnOf(n)
      near(x, (c.left + c.right) / 2 - CORNER[0])
      near(y, (c.top + c.bottom) / 2 - CORNER[1] + 0.84)
      assert.deepEqual([fontSize, fill, stroke, !!inkOf(n)], [14, 'white', 'colour', true])
    }
  }
})

test('a number that is too long for its column stands at its end, and the others stay where they are', () => {
  for (const lying of [false, true]) {
    const { numbers, said } = chartOf([[60], [4], [150], [0]], { lying })
    for (const [i, n] of numbers.entries()) {
      const { x, y, fill, stroke, fontSize } = n.attributes
      const [ink, c] = [inkOf(n) as Area, columnOf(n)]
      assert.deepEqual([fill, stroke, fontSize], i % 2 ? ['ink', 'none', 14] : ['white', 'colour', 14])
      if (i % 2) near(lying ? ink.left - c.right : c.top - ink.bottom, 14 * (lying ? 0.4 : 0.25))
      else near(lying ? x + CORNER[0] : y + CORNER[1] - 0.84, lying ? (c.left + c.right) / 2 : (c.top + c.bottom) / 2)
      assert.ok(!onNames(ink, lying))
    }
    assert.equal(said.length, 0)
  }
  // Inside it needs half as much air on both sides: 25.2 + 5.6 for three digits next to each other, and 9.8 + 3.5 for their height.
  const inks = (rows: number[][], lying: boolean) => chartOf(rows, { lying }).numbers.map((n) => n.attributes.fill)
  assert.deepEqual(inks([[30], [31], [200]], true), ['ink', 'white', 'white'])
  assert.deepEqual(inks([[13], [14], [150]], false), ['ink', 'white', 'white'])
})

test('numbers of short bars below zero are not cut off at the edge of the picture', () => {
  for (const lying of [false, true]) {
    const { numbers } = chartOf([[-60], [-4], [-150]], { lying })
    const [ink, c] = [inkOf(numbers[1]) as Area, columnOf(numbers[1])]
    near(lying ? c.left - ink.right : ink.top - c.bottom, 14 * (lying ? 0.4 : 0.25))
  }
  // Without room at the end, it stays in its bar and in the plot. The first one fits, the second is a little too long.
  const say = () => '1234567890123456789012'
  const { numbers } = chartOf([[200], [180]], { lying: true, say })
  for (const n of numbers) assert.equal(n.attributes.fill, 'white')
  near((inkOf(numbers[0]) as Area).left, CORNER[0] + 100 - 92.4)
  near((inkOf(numbers[1]) as Area).left, CORNER[0] + 2.8)
})

test('numbers of narrow columns stand at the ends, in the colour of the text', () => {
  const { numbers } = chartOf(PAIRS)
  assert.equal(texts(numbers).length, 8)
  for (const n of numbers) {
    assert.deepEqual([n.attributes.fill, n.attributes.stroke, n.attributes.fontSize], ['ink', 'none', 14])
    near(columnOf(n).top - (inkOf(n)?.bottom ?? 0), 14 / 4)
  }
  // Bars have their numbers on the right, a little further away.
  const lying = chartOf(NINE, { lying: true })
  assert.equal(texts(lying.numbers).length, 18)
  for (const n of lying.numbers) near((inkOf(n)?.left ?? 0) - columnOf(n).right, 11 * 0.4)
})

test('below zero, a number stands at the other end', () => {
  const rows = [
    [30, -50],
    [-40, 60],
    [20, 10],
    [-30, -45],
  ]
  const { numbers } = chartOf(rows)
  assert.equal(texts(numbers).length, 8)
  for (const n of numbers) {
    const [ink, c] = [inkOf(n) as Area, columnOf(n)]
    near(n.attributes.datum.value < 0 ? ink.top - c.bottom : c.top - ink.bottom, 14 / 4)
  }
  const lying = chartOf([...rows, ...rows, [20, -20]], { lying: true })
  assert.equal(texts(lying.numbers).length, 18)
  for (const n of lying.numbers) {
    const [ink, c] = [inkOf(n) as Area, columnOf(n)]
    near(n.attributes.datum.value < 0 ? c.left - ink.right : ink.left - c.right, 11 * 0.4)
  }
})

test('where all others hang down, a zero stands below the line as well', () => {
  for (const lying of [false, true]) {
    const { numbers } = chartOf([[0], [-90], [0]], { lying })
    for (const n of [numbers[0], numbers[2]]) {
      const [ink, c] = [inkOf(n) as Area, columnOf(n)]
      assert.deepEqual([n.attributes.fill, n.attributes.stroke], ['ink', 'none'])
      near(lying ? c.left - ink.right : ink.top - c.bottom, 14 * (lying ? 0.4 : 0.25))
    }
  }
  // Above the line there is room for it as soon as one column stands up, or none hangs down.
  for (const rows of [
    [[0], [-90], [30]],
    [[0], [0]],
  ]) {
    const [zero] = chartOf(rows).numbers
    near(columnOf(zero).top - (inkOf(zero) as Area).bottom, 14 / 4)
  }
})

test('whether they go there depends on the widths and not on the heights, so nothing jumps while a slider moves', () => {
  // These do not touch, but they would if the columns were equally long.
  const uneven = chartOf(Array.from({ length: 6 }, (_, i) => [20 + i, 150 - i]))
  for (const n of uneven.numbers) assert.deepEqual([n.attributes.fill, n.attributes.fontSize], ['ink', 11])
  const wide = chartOf([
    [100, 100],
    [100, 100],
  ])
  for (const n of wide.numbers) assert.equal(n.attributes.fill, 'white')
})

const sizes = (numbers: Shape[]) => [...new Set(numbers.filter(inkOf).map((n) => n.attributes.fontSize))]
const legend = (bottom: number, more = {}) => shape(area(0, 0, 400, bottom), more)

test('letters are smaller only where that saves numbers', () => {
  assert.deepEqual(sizes(chartOf(PAIRS).numbers), [14])
  assert.deepEqual(sizes(chartOf(Array.from({ length: 9 }, (_, i) => [100 + i, 100])).numbers), [11])
  // Between a column of 157 and the legend, there is room for smaller ones only. Above one of 162 there is none.
  for (const [height, size, count] of [
    [155, 14, 8],
    [157, 11, 8],
    [162, 14, 7],
  ]) {
    const { numbers, paint } = chartOf([[80, height], ...PAIRS.slice(1)])
    paint({ 'g2-legend-item': [legend(20)] })
    assert.deepEqual([sizes(numbers), texts(numbers).length], [[size], count], `${height}`)
  }
})

test('on a wall, the numbers of thin columns are not smaller than all other letters', () => {
  // The library writes 11 pixels here. They do not touch, but nobody could read them from a distance.
  const rows = PAIRS.slice(1)
  const { numbers } = chartOf(rows, { lying: true, letter: 28 })
  for (const n of numbers) assert.equal(n.attributes.fill, 'ink')
  assert.ok(sizes(numbers).every((size) => size >= 22))
  // Among other letters of 14 pixels, they stay inside.
  const seven = chartOf([...PAIRS, ...rows], { lying: true })
  for (const n of seven.numbers) assert.deepEqual([n.attributes.fill, n.attributes.fontSize], ['white', 11])
})

test('numbers stay in the plot and below the legend', () => {
  const long = chartOf(PAIRS, { say: () => '12345678' })
  assert.equal(inkOf(long.numbers[0])?.left, CORNER[0])
  const { numbers, paint } = chartOf(PAIRS)
  for (const name of ['g2-legend-item', 'navigator-controller']) {
    paint({ [name]: [legend(30)] })
    assert.ok(!texts(numbers).includes('1500'), name)
    paint({ [name]: [legend(30, { visibility: 'hidden' })] })
    assert.ok(texts(numbers).includes('1500'), name)
  }
})

test('a number in a stack stays inside, or is left out', () => {
  const all = (row: number[], length: number) => Array.from({ length }, () => row)
  const thin = chartOf(all([40, 4, 50], 4), { stacked: true })
  assert.equal(texts(thin.numbers).length, 12)
  // Here, the number in the middle lies on the two others.
  const flat = chartOf(all([12, 4, 13], 4), { stacked: true })
  assert.deepEqual(texts(flat.numbers).slice(0, 3), ['120', '130', '120'])
  for (const n of flat.numbers) assert.deepEqual([n.attributes.fontSize, n.attributes.fill], [14, 'white'])
  // Smaller where they touch from column to column, and every second one where that is not enough.
  for (const [length, count] of [
    [12, 12],
    [16, 8],
  ]) {
    const narrow = chartOf(all([100, 9], length), { stacked: true })
    assert.equal(texts(narrow.numbers).filter((t) => t === '1000').length, count)
    for (const n of narrow.numbers) assert.deepEqual([n.attributes.fontSize, n.attributes.fill], [11, 'white'])
  }
})

test('in a stack, the number of a short part moves away from the names', () => {
  const { numbers } = chartOf(
    [
      [4, 200],
      [4, 60],
      [4, 40],
      [100, 4],
    ],
    { stacked: true, lying: true },
  )
  // It begins in the plot. If the next number is in the way, it comes close to the names. Without room there it is left out.
  const lefts = numbers.map((n) => inkOf(n)?.left).map((x) => x && Math.round((x - CORNER[0]) * 10) / 10)
  assert.deepEqual(lefts, [2.8, 87.2, -6.2, 21.4, undefined, 11.4, 33.2, 93.6])
  assert.ok(numbers.every((n) => !inkOf(n) || !onNames(inkOf(n) as Area, true)))
  // It has the colours of its part, as it may lie on another one.
  for (const n of numbers) assert.deepEqual([n.attributes.fill, n.attributes.stroke], ['white', 'colour'])

  const upright = chartOf(
    [
      [4, 100],
      [4, 18],
      [4, 14],
    ],
    { stacked: true },
  ).numbers
  const ends = upright.map((n) => inkOf(n)?.bottom).map((y) => y && Math.round((CORNER[1] + PLOT[1] - y) * 100) / 100)
  assert.deepEqual(ends, [1.75, 48.96, -3.04, 7.96, undefined, 5.96])
  // At the right edge, below zero.
  const below = chartOf([[-4, -200]], { stacked: true, lying: true }).numbers
  near((inkOf(below[0]) as Area).right, SIZE.width - 1 - 2.8)
})

test('in a stack, parts that have room for their number count most, then marked ones, and then longer ones', () => {
  const big: Kind = { stacked: true, letter: 40 }
  assert.deepEqual(texts(chartOf([[9, 30, 8]], big).numbers), ['300'])
  // The note at a marked part says its number too.
  assert.deepEqual(texts(chartOf([[9, 30, 8]], { ...big, marked: [[0, 0]] }).numbers), ['300'])
  assert.deepEqual(texts(chartOf([[9, 20, 8]], big).numbers), ['200'])
  assert.deepEqual(texts(chartOf([[9, 20, 8]], { ...big, marked: [[2, 0]] }).numbers), ['200'])
  assert.deepEqual(texts(chartOf([[9, 20, 8]], { ...big, marked: [[0, 2]] }).numbers), ['80'])
  const say = (value: number) => (value > 25 ? '300000' : '2')
  assert.deepEqual(texts(chartOf([[30, 20]], { stacked: true, lying: true, say }).numbers), ['2'])
})

test('the total of a pile stands at the end of the whole column, and its parts say theirs where they have room', () => {
  const rows = [[40, 60, 4], [36, 50], [90]]
  for (const lying of [false, true]) {
    const { numbers, totals } = chartOf(rows, { piled: true, lying })
    assert.deepEqual(texts(numbers), ['400', '600', '360', '500', '900'])
    for (const n of numbers.filter(inkOf)) {
      const [ink, part] = [inkOf(n) as Area, columnOf(n)]
      assert.equal(n.attributes.fill, 'white')
      assert.ok(ink.left > part.left && ink.right < part.right && ink.top > part.top && ink.bottom < part.bottom)
    }
    // The last part of the first column is too short to say anything itself. Its column is not.
    assert.deepEqual(texts(totals.filter((t) => t.attributes.text)), ['1040', '860', '900'])
    for (const [i, t] of totals.filter((t) => t.attributes.text).entries()) {
      const [ink, own] = [inkOf(t) as Area, numbers.filter((n) => n.attributes.datum.category === `row ${i}`)]
      const end = lying ? Math.max(...own.map((n) => columnOf(n).right)) : Math.min(...own.map((n) => columnOf(n).top))
      near(lying ? ink.left - end : end - ink.bottom, 14 * (lying ? 0.4 : 0.25))
      assert.deepEqual([t.attributes.fill, t.attributes.stroke], ['ink', 'none'])
    }
  }
  // Below zero, that is the lower end.
  const { numbers, totals } = chartOf([[-40, -60], [-30]], { piled: true })
  near((inkOf(totals[1]) as Area).top, columnOf(numbers[1]).bottom + 14 / 4)
})

test('where most parts of a pile are too short for a number, none of them has one', () => {
  const three = chartOf([[40, 50, 4]], { piled: true })
  assert.deepEqual(texts(three.numbers), ['400', '500'])
  const five = chartOf([[40, 50, 4, 5, 6]], { piled: true })
  assert.deepEqual([texts(five.numbers), five.totals.filter(inkOf).at(-1)?.attributes.text], [[], '1050'])
  // The parts of a stack have a colour each, so there the longest say theirs all the same.
  assert.ok(texts(chartOf([[40, 50, 4, 5, 6]], { stacked: true }).numbers).includes('500'))
})

test('of the total that a note says, only the note is left', () => {
  const rows = [[40, 60], [30, 50], [90]]
  const { totals, numbers, said } = chartOf(rows, { piled: true, marked: [0, 1].map((g) => [0, g]) })
  assert.deepEqual(
    totals.filter((t) => t.attributes.text && inkOf(t)).map((t) => t.attributes.text),
    ['800', '900'],
  )
  const { left, right, top } = columnOf(numbers[1])
  assert.deepEqual(
    said.map((s) => [s.number, s.at]),
    [[totals[1], [(left + right) / 2, top]]],
  )
  assert.ok(texts(numbers).includes('600'), 'its parts are still there')
})

test('what a note says, no number says again', () => {
  const { numbers, said, paint } = chartOf(PAIRS, { marked: [[1, 0]] })
  assert.deepEqual([texts(numbers).length, texts(numbers).includes('1500')], [7, false])
  assert.deepEqual(
    said.map((s) => s.number),
    [numbers[2]],
  )
  // The note points to the end of the column. If there is no note after all, the number has its own place there.
  const { left, right, top } = columnOf(numbers[2])
  assert.deepEqual(said[0].at, [(left + right) / 2, top])
  numbers[2].attr({ visibility: 'visible' })
  near(top - (inkOf(numbers[2])?.bottom ?? 0), 14 / 4)
  paint()
  assert.deepEqual([said.length, texts(numbers).length], [1, 7])

  const lying = chartOf(NINE, { lying: true, marked: [[1, 0]] })
  const bar = columnOf(lying.numbers[2])
  assert.deepEqual(lying.said[0].at, [bar.right, (bar.top + bar.bottom) / 2])
  // In a wide chart, only where it would stand at the end.
  const short = chartOf([[60], [4], [150]], { marked: [[1, 0]] })
  assert.deepEqual([texts(short.numbers), short.said.length], [['600', '1500'], 1])
  assert.equal(short.said[0].at[1], columnOf(short.numbers[1]).top)
  assert.equal(chartOf([[60], [4], [150]], { marked: [[0, 0]] }).said.length, 0)
  const below = chartOf([...PAIRS, [-30, -60]], { marked: [[4, 1]] })
  assert.equal(below.said[0].at[1], columnOf(below.numbers[9]).bottom)
  // Without pale ones, no column stands out, so there may be no note either.
  const everyone = PAIRS.flatMap((_, r): [number, number][] => [
    [r, 0],
    [r, 1],
  ])
  assert.equal(chartOf(PAIRS, { marked: everyone }).said.length, 0)
})

test('what was left out comes back when there is room again', () => {
  const { numbers, paint } = chartOf(Array.from({ length: 9 }, () => [100, 100, 100]))
  assert.equal(texts(numbers.slice(0, 2)).length, 1)
  numbers.splice(2, 25)
  // As after a click on the legend: the same shapes, but fewer and wider columns.
  numbers[1].attributes.dependentElement = shape(area(200, 90, 100, 100), {}, 'interval')
  paint()
  assert.equal(texts(numbers).length, 2)
})

test('the line of a mean runs behind numbers, and around their digits', () => {
  const notes = [1, -1].map((zIndex) => ({ type: () => {}, zIndex }))
  const options: any = { children: [{ type: 'interval' }, ...notes, { type: 'text', zIndex: 4 }] }
  numbersApart(options, false, SIZE, { letter: 14, ink: 'ink', behind: 'paper' }, pen)
  assert.deepEqual(
    options.children.map((c: any) => c.zIndex),
    [undefined, 0, -1, 4],
  )
  const edges = (rows: number[][], kind: Kind, path: [number, number][]) => {
    const { numbers, paint } = chartOf(rows, kind)
    paint({ label: [shape(area(300, 20, 60, 20), { annotationPath: path })] })
    return numbers.map((n) => n.attributes).flatMap((a) => (a.lineWidth === 2 ? [] : [a.text, a.stroke, a.lineWidth]))
  }
  const across = (y: number): [number, number][] => [
    [0, y],
    [360, y],
  ]
  // The number of the column of 80 reaches from 77 to 87.
  for (const y of [82, 89]) assert.deepEqual(edges(PAIRS, {}, across(y)), ['800', 'paper', 2.8])
  assert.deepEqual(edges(PAIRS, {}, across(91)), [])
  const wide = [[60], [150], [90]]
  assert.deepEqual(edges(wide, {}, across(95)), ['1500', 'colour 0', 2.8])
  const down: [number, number][] = [
    [75, 0],
    [75, 170],
  ]
  assert.deepEqual(edges(wide, { lying: true }, down), ['1500', 'colour 0', 2.8])
})

test('in hundreds of charts of every kind, no number lies on another one', () => {
  let [seen, all] = [0, 0]
  for (let i = 0; i < 400; i++) {
    const piled = i % 5 === 4
    const kind: Kind = { lying: i % 2 > 0, stacked: i % 5 > 2, piled, letter: [12, 14, 28][i % 3] }
    const [length, groups] = [1 + random(12), 1 + random(5)]
    const most = Math.floor((kind.lying ? 300 : 150) / (kind.stacked ? groups : 1))
    // Some below zero, some on both sides of it, and some that are all short. A pile is on one side.
    const [longest, sign] = [i % 6 === 0 ? 9 : most, (piled ? [1, 1, -1, -1] : [1, 1, -1, 0])[i % 4]]
    const value = () => random(longest / (sign || 2)) * (sign || (random(2) ? 1 : -1))
    const rows = Array.from({ length }, () => Array.from({ length: groups }, value))
    if (i % 4 === 0) {
      const at = random(length)
      kind.marked = piled ? rows[at].map((_, g) => [at, g]) : [[at, random(groups)]]
    }
    const chart = chartOf(rows, kind)
    const { said } = chart
    const numbers = [...chart.numbers, ...chart.totals.filter((t) => t.attributes.text)]
    const inks = numbers.map(inkOf)
    all += numbers.length
    inks.forEach((ink, n) => {
      if (!ink) return
      seen++
      const what = `${i}: ${numbers[n].attributes.text}`
      assert.ok(!inks.some((other, m) => other && m !== n && meet(ink, other)), `${what} lies on another number`)
      if (numbers[n].attributes.fill !== 'ink') return
      assert.ok(!numbers.some((o) => meet(columnOf(o), ink)), `${what} lies on a column`)
      const { left, right, top, bottom } = ink
      assert.ok(left >= 0 && right <= SIZE.width && top >= 0 && bottom <= SIZE.height, `${what} is outside`)
    })
    for (const { number } of said) assert.equal(inkOf(number), undefined)
  }
  assert.ok(seen > all / 2, `${seen} of ${all}`)
})
