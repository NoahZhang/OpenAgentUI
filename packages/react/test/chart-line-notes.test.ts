import assert from 'node:assert/strict'
import { test } from 'node:test'
import { type Ends, endsBeside, inColumn, notesOnLines, shortNote } from '../src/chart-line-notes.ts'
import { formatIn } from '../src/format.ts'
import { componentWords } from '../src/words/index.ts'
import { area, CORNER, contextOf, lineOf, type Shape, shape } from './shapes.ts'

const LETTER = 12
/** As if all letters were equally wide. */
const wide = (line: string) => [...line].length * 6

/**
 * What the notes are about in lines with these numbers, one for each day: "2" is the third day, "b2" the one of line b. The
 * days with dots come first, and then those of each note.
 */
function about(mark: 'max' | 'min', lines: number[] | Record<string, (number | undefined)[]>, days?: number[]) {
  const named = Array.isArray(lines) ? { '': lines } : lines
  const points = Object.entries(named).flatMap(([group, values]) =>
    values.flatMap((value, time) => (value === undefined ? [] : [{ time, value, ...(group && { group }) }])),
  )
  // In the data, all lines of a day stand together.
  points.sort((a, b) => a.time - b.time)
  const rows = points.map((point, $row) => ({ ...point, $row }))
  const times = days ?? [...new Set(rows.map((row) => row.time))]
  const found = notesOnLines(mark, rows, times, componentWords('en'), formatIn('en')) as any[]
  const dots: string[] = []
  const notes: Record<string, string[]>[] = []
  for (const { type, data, label } of found) {
    assert.equal(type, 'highlight')
    const said = data.map(({ $row, group }: any) => {
      assert.equal(group, rows[$row].group)
      return `${group ?? ''}${rows[$row].time}`
    })
    if (label) notes.push({ [label]: said })
    else dots.push(...said)
  }
  return [dots, ...notes]
}

test('points with the highest number that follow each other share a note', () => {
  assert.deepEqual(about('max', [1, 3, 2]), [[], { 'Highest 3': ['1'] }])
  // All have a dot, and the note hangs in the middle: of an even number, between two.
  assert.deepEqual(about('min', [5, 0, 0, 0, 5]), [['1', '3'], { 'Lowest 0': ['2'] }])
  assert.deepEqual(about('min', [0, 0, 0, 0]), [['0', '3'], { 'Lowest 0': ['1', '2'] }])
  // A day without a number does not end it.
  assert.deepEqual(about('max', { a: [9, undefined, 9], b: [1, 2, 3] }), [[], { 'Highest 9': ['a0', 'a2'] }])
})

test('points apart from each other have their own note, but not one beside the other', () => {
  const far = [1, 9, 1, 1, 1, 1, 9, 1]
  assert.deepEqual(about('max', far), [[], { 'Highest 9': ['1'] }, { 'Highest 9': ['6'] }])
  assert.deepEqual(about('max', [1, 9, 1, 9, 1, 1, 1, 9]), [
    [],
    { 'Highest 9': ['1'] },
    { 'Highest 9': ['3'] },
    { 'Highest 9': ['7'] },
  ])
  // Along twelve days, two are less than a quarter.
  assert.deepEqual(about('max', [1, 9, 1, 9, 1, 1, 1, 9, 1, 1, 1, 1]), [
    ['3'],
    { 'Highest 9': ['1'] },
    { 'Highest 9': ['7'] },
  ])
  // Nor does another line get one on the same day.
  assert.deepEqual(about('max', { a: [1, 9, 1], b: [1, 9, 9], c: [1, 2, 3] }), [['b1', 'b2'], { 'Highest 9': ['a1'] }])
  // It goes by the order along the axis, not by the one of the data.
  assert.deepEqual(about('max', [9, 1, 1, 9], [3, 0, 1, 2]), [[], { 'Highest 9': ['3'] }, { 'Highest 9': ['0'] }])
})

test('along an axis with many places, only the ends of a flat piece have dots', () => {
  const year = Array.from({ length: 365 }, (_, day) => (day >= 100 && day < 240 ? 0 : 5))
  assert.deepEqual(about('min', year), [['100', '239'], { 'Lowest 0': ['169'] }])
  // Where the highest number is everywhere, dots say nothing.
  const [dots, ...notes] = about(
    'max',
    year.map((_, day) => day % 3),
  )
  assert.deepEqual([dots, notes.length], [[], 4])
})

test('the other notes are as they were', () => {
  const rows = [
    { time: 1, group: 'a', value: 2, $row: 0 },
    { time: 1, group: 'b', value: 4, $row: 1 },
  ]
  const of = (mark?: 'mean' | 'last', data = rows) =>
    notesOnLines(mark, data, [1], componentWords('en'), formatIn('en'))
  assert.deepEqual(of('mean'), [{ type: 'mean', label: 'Average 3' }])
  assert.deepEqual(
    of('last')?.map((note) => note.label),
    ['a: 2', 'b: 4'],
  )
  assert.deepEqual([of(), of('last', [])], [undefined, undefined])
})

test('a note gives up its name before its number', () => {
  const short = (letters: number, note = 'Shanghai: 60') => shortNote(note, letters * 6, wide)
  assert.deepEqual(
    [12, 11, 6, 5, 2, 1].map((n) => short(n)),
    ['Shanghai: 60', 'Shangh…: 60', 'S…: 60', '60', '60', ''],
  )
  assert.equal(short(12, 'Tea: green: 1,299'), 'Tea:…: 1,299')
})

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

const SIZE = { width: 400, height: 220 }
/** Where the lines end, from the left of the plot. */
const RIGHT = 250

interface End {
  group: string
  value: number
  /** Where its line ends, from the top of the plot. */
  y: number
  time?: string
}

/** A chart whose lines end there, with the notes that the library would make. */
function chart(ends: End[], more: Partial<Ends> = {}) {
  const parts = ends.map(({ group, value, time = 'Sunday' }) => ({
    type: () => {},
    data: [{ group, value, time }],
    labels: [{ text: () => `${group}: ${value}`, background: true } as any],
  }))
  const options: any = { children: [{ type: 'line', labels: [{ text: 'value' }] }, ...parts] }
  const right = endsBeside(options, { last: 'Sunday', beside: 0, ...more }, SIZE, LETTER, wide)
  /** What the engine does at every painting: it makes the labels anew, and then calls one step after the other. */
  const paint = (shapes: Record<string, Shape[]> = {}, hidden: string[] = []) => {
    const labels = ends.map(({ group, value, y }, i) => {
      const { text, ...label } = parts[i].labels[0]
      const element = { __data__: hidden.includes(group) ? { points: [] } : { points: [[RIGHT, y]] } }
      return shape(area(100, 100, 60, 26), {
        ...label,
        text: text(),
        datum: { group, value },
        dependentElement: element,
      })
    })
    const lines = ends.map(({ group }) => lineOf([], { color: `the one of ${group}`, data: { group } }))
    const context = contextOf([RIGHT, 170], { element: [...lines, lineOf([])], ...shapes })
    for (const { type } of options.labelTransform ?? []) type()(labels, context)
    return labels
  }
  return { options, parts, right, paint }
}
/** The notes from the top to the bottom, each with the middle of its letters. */
const read = (labels: Shape[]) =>
  labels
    .filter(({ attributes }) => attributes.beside && attributes.text)
    .map(({ attributes }) => [attributes.text, Math.round(attributes.y * 10) / 10] as const)
    .sort((a, b) => a[1] - b[1])

test('several notes at the end of the axis stand beside the plot, in the order of the lines', () => {
  const { paint, right, options } = chart([
    { group: 'Rome', value: 60, y: 90 },
    { group: 'Oslo', value: 62, y: 88 },
    { group: 'Lima', value: 90, y: 30 },
  ])
  const labels = paint()
  assert.deepEqual(read(labels), [
    ['Lima: 90', 30],
    ['Oslo: 62', 81.2],
    ['Rome: 60', 96.8],
  ])
  // They begin at one place, and there is room for the longest.
  const x = new Set(labels.map((label) => label.attributes.x))
  assert.deepEqual([...x], [RIGHT + 1.7 * LETTER])
  assert.ok(right && right >= 1.7 * LETTER + wide('Lima: 90') && right < 1.7 * LETTER + wide('Lima: 90') + 2 * LETTER)
  // Each has a line in the colour of its own one, from beside the dot to beside the letters.
  for (const [i, y] of [90, 88, 30].entries()) {
    const { attributes } = labels[i]
    assert.equal(attributes.connectorStroke, `the one of ${attributes.datum.group}`)
    const [[, fromX, fromY], [, toX, toY]] = labels[i].getElementById().getAttribute() as [string, number, number][]
    const at = [fromX + attributes.x, fromY + attributes.y]
    assert.ok(Math.abs(at[0] - RIGHT - 0.6 * LETTER) < 1e-9 && Math.abs(at[1] - y) < 1e-9)
    assert.ok(toX < 0 && toX > -LETTER && toY === 0)
  }
  // The library does nothing with them, and the numbers of the chart are not touched.
  assert.ok(labels.every(({ attributes }) => attributes.annotationInside && !attributes.background))
  assert.deepEqual(options.children[0], { type: 'line', labels: [{ text: 'value' }] })
})

test('lines that end at one place go by the legend, and layers by what lies on what', () => {
  const ends = ['a', 'b', 'c'].map((group) => ({ group, value: 5, y: 80 }))
  const order = (more?: Partial<Ends>) => read(chart(ends, more).paint()).map(([text]) => text[0])
  assert.deepEqual(order(), ['a', 'b', 'c'])
  assert.deepEqual(order({ layers: ['a', 'b', 'c'] }), ['c', 'b', 'a'])
})

test('one note at the end is left to the library, and so are those of lines that end earlier', () => {
  const [rome, oslo, lima] = ['Rome', 'Oslo', 'Lima'].map((group, i) => ({ group, value: i, y: 40 * i + 20 }))
  const plain = (label: any) => !label.beside && !label.annotationInside && label.background
  for (const ends of [[rome], [rome, { ...oslo, time: 'Friday' }]]) {
    const { right, parts, options } = chart(ends)
    assert.deepEqual([right, options.labelTransform], [undefined, undefined])
    assert.ok(parts.every((part) => plain(part.labels[0])))
  }
  const { parts, right, paint } = chart([rome, { ...oslo, time: 'Friday' }, lima])
  assert.ok(right)
  assert.deepEqual(
    parts.map((part) => plain(part.labels[0])),
    [false, true, false],
  )
  // The engine gives its label to another note when the legend switches off a line. So it has to say that it is not beside.
  assert.deepEqual([parts[1].labels[0].beside, parts[1].labels[0].annotationInside], [false, false])
  assert.deepEqual(
    read(paint()).map(([text]) => text),
    ['Rome: 0', 'Lima: 2'],
  )
  assert.equal(endsBeside({ children: undefined }, { last: 1, beside: 0 }, SIZE, LETTER, wide), undefined)
})

test('the notes move together when the legend switches off a line, and come back', () => {
  const { paint } = chart([
    { group: 'Rome', value: 60, y: 90 },
    { group: 'Oslo', value: 62, y: 88 },
  ])
  const first = read(paint())
  assert.deepEqual(read(paint({}, ['Oslo'])).slice(-1), [['Rome: 60', 90]])
  assert.deepEqual(read(paint()), first)
  // Without any line, there is nothing to do.
  assert.doesNotThrow(() => paint({}, ['Oslo', 'Rome']))
})

test('notes keep clear of the legend, and of names that reach under them', () => {
  const ends = [
    { group: 'Rome', value: 60, y: 2 },
    { group: 'Oslo', value: 62, y: 1 },
  ]
  const [left, top] = CORNER
  const first = (shapes: Record<string, Shape[]>) => read(chart(ends).paint(shapes))[0][1] + top - 0.65 * LETTER
  assert.ok(Math.abs(first({}) - 6) < 1, 'up to the edge of the picture')
  for (const name of ['g2-legend-item', 'navigator-controller'])
    assert.ok(Math.abs(first({ [name]: [shape(area(left, 0, 80, 18))] }) - 18) < 0.1, name)

  const low = ends.map((end) => ({ ...end, y: 170 }))
  const last = (name: Shape) => read(chart(low).paint({ 'g2-axis-label-item': [name] }))[1][1] + top + 0.65 * LETTER
  const under = area(left + RIGHT - 40, 192, 90, 16)
  assert.ok(Math.abs(last(shape(under)) - 192) < 0.1)
  assert.ok(last(shape(area(left + RIGHT - 60, 192, 60, 16))) > 200, 'one that does not reach that far')
})

test('without room for all notes, those of the smallest numbers are left out', () => {
  const ends = Array.from({ length: 30 }, (_, i) => ({ group: `line ${i}`, value: i, y: 170 - 5 * i }))
  const labels = chart(ends).paint()
  const said = read(labels)
  assert.equal(said.length, Math.floor((SIZE.height - 2) / (1.3 * LETTER)))
  assert.deepEqual([said[0][0], said.at(-1)?.[0]], ['line 29: 29', `line ${30 - said.length}: ${30 - said.length}`])
  for (const [i, [, y]] of said.entries()) assert.ok(!i || y - said[i - 1][1] > 1.3 * LETTER - 0.1)
  // And neither have a line to nowhere.
  const lost = labels.filter((label) => !label.attributes.text)
  assert.ok(lost.length && lost.every((label) => !(label.getElementById().getAttribute() as unknown[]).length))
})

test('notes take no more than a part of the width, whatever the names are', () => {
  const long = ['The first one of two very long names that nobody can read', 'The second one of them'].map(
    (group, i) => ({
      group,
      value: 1200 + i,
      y: 40 + 40 * i,
    }),
  )
  const { right, paint } = chart(long)
  assert.ok(right && right <= 0.4 * SIZE.width + LETTER + 2)
  const said = read(paint()).map(([text]) => text)
  assert.ok(said[0].endsWith('…: 1200') && wide(said[0]) <= 0.4 * SIZE.width)
  // In a line chart the last point is not at the edge of the plot. What is between them counts.
  for (const beside of [0.07, 0.25]) {
    const less = chart(long, { beside }).right
    assert.ok(less && less < right)
    // As if the numbers along the axis took a fifth of the width.
    const plot = 0.8 * SIZE.width - less
    assert.ok(Math.abs(less + beside * plot - right) < 1)
  }
  assert.equal(
    chart(
      [
        { group: 'a', value: 1, y: 1 },
        { group: 'b', value: 1, y: 2 },
      ],
      { beside: 0.5 },
    ).right,
    8,
  )
})
