import assert from 'node:assert/strict'
import { test } from 'node:test'
import { type Point, within } from '../src/chart-areas.ts'
import { type Ends, endsBeside, noteOnLayer, notesOnLines, shortNote } from '../src/chart-line-notes.ts'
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

test('a note turns no part of its own layer pale', () => {
  const [before, after, other] = [
    { group: 'tea', part: '0 tea', value: 4 },
    { group: 'tea', part: '1 tea', value: 9 },
    { group: 'milk', part: '0 milk', value: 1 },
  ]
  // As the library does it: strong is what has the row of the note, and it asks for each shape.
  const strong = (rows: { value: number }[], i: number) => (rows.some((d) => d.value === 9) ? i : 0.16)
  const layer: any = { type: 'area', style: { fillOpacity: 0.3, opacity: strong } }
  noteOnLayer(layer, [before, other, after])
  const { opacity, fillOpacity } = layer.style
  assert.deepEqual([opacity([before], 1), opacity([after], 1), opacity([other], 1), fillOpacity], [1, 1, 0.16, 0.3])
  // A dot comes with its row alone.
  assert.equal(opacity(before, 1), 1)
  // Without a note, there is nothing to ask.
  for (const plain of [{ type: 'area' }, { type: 'area', style: { opacity: 0.5 } }]) {
    const same = structuredClone(plain)
    noteOnLayer(same, [before])
    assert.deepEqual(same, plain)
  }
})

test('a note gives up its name before its number', () => {
  const short = (letters: number, note = 'Shanghai: 60') => shortNote(note, letters * 6, wide)
  assert.deepEqual(
    [12, 11, 6, 5, 2, 1].map((n) => short(n)),
    ['Shanghai: 60', 'Shangh…: 60', 'S…: 60', '60', '60', ''],
  )
  assert.equal(short(12, 'Tea: green: 1,299'), 'Tea:…: 1,299')
})

const SIZE = { width: 400, height: 220 }
/** The width of the plot. */
const RIGHT = 250
const WEEK = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

interface End {
  group: string
  value: number
  /** Where its line ends, from the top of the plot. */
  y: number
  time?: string
}

/** A chart whose lines end there, with the notes that the library would make. */
function chart(ends: End[], more: Partial<Ends> = {}) {
  const about: Ends = { times: WEEK, beside: 0, behind: 'white', ...more }
  const { times, beside } = about
  const parts = ends.map(({ group, value, time = 'Sunday' }) => ({
    type: () => {},
    data: [{ group, value, time }],
    labels: [{ text: () => `${group}: ${value}`, background: true } as any],
  }))
  const line: any = { type: 'line', labels: [{ text: 'value' }], legend: { color: { position: 'top' } } }
  const options: any = { children: [line, ...parts] }
  const right = endsBeside(options, about, SIZE, LETTER, wide)
  /** What the engine does at every painting: it makes the labels anew, and then calls one step after the other. */
  const paint = (shapes: Record<string, Shape[]> = {}, hidden: string[] = []) => {
    const labels = ends.map(({ group, value, y, time = 'Sunday' }, i) => {
      const { text, ...label } = parts[i].labels[0]
      const x = ((times.indexOf(time) + beside) / (times.length - 1 + 2 * beside)) * RIGHT
      const element = { __data__: hidden.includes(group) ? { points: [] } : { points: [[x, y]] } }
      return shape(area(100, 100, 60, 26), {
        ...label,
        text: text(),
        datum: { group, value },
        dependentElement: element,
      })
    })
    const lines = ends.map(({ group }) => lineOf([], { color: `the one of ${group}`, data: { group } }))
    const context = contextOf([RIGHT, 170], { ...shapes, element: [...lines, lineOf([]), ...(shapes.element ?? [])] })
    for (const { type } of options.labelTransform ?? []) type()(labels, context)
    return labels
  }
  return { options, parts, right, paint }
}
/** The notes from the top to the bottom, each with the middle of its letters. */
const read = (labels: Shape[]) =>
  labels
    .filter(({ attributes }) => attributes.column !== undefined && attributes.text)
    .map(({ attributes }) => [attributes.text, Math.round(attributes.y * 10) / 10] as const)
    .sort((a, b) => a[1] - b[1])
/** The line to a note, from the corner of the plot. */
const wayOf = (label: Shape) =>
  (label.getElementById().getAttribute() as [string, number, number][]).map(
    ([, x, y]): Point => [x + label.attributes.x, y + label.attributes.y],
  )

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
  // In a line chart the last point is not at the edge of the plot.
  const inside = chart(
    [
      { group: 'Rome', value: 60, y: 90 },
      { group: 'Oslo', value: 62, y: 88 },
    ],
    { beside: 0.5 },
  ).paint()
  for (const label of inside) assert.ok(Math.abs(label.attributes.x - (6.5 / 7) * RIGHT - 1.7 * LETTER) < 1e-9)
  // Each has a line in the colour of its own one, from beside the dot to beside the letters.
  for (const [i, y] of [90, 88, 30].entries()) {
    const { attributes } = labels[i]
    assert.equal(attributes.connectorStroke, `the one of ${attributes.datum.group}`)
    const [from, to] = wayOf(labels[i])
    assert.ok(Math.abs(from[0] - RIGHT - 0.6 * LETTER) < 1e-9 && Math.abs(from[1] - y) < 1e-9)
    assert.ok(to[0] < attributes.x && to[0] > attributes.x - LETTER && Math.abs(to[1] - attributes.y) < 1e-9)
  }
  // The library does nothing with them, and the numbers of the chart are not touched.
  assert.ok(labels.every(({ attributes }) => attributes.annotationInside && !attributes.background))
  assert.deepEqual(options.children[0].labels, [{ text: 'value' }])
})

test('lines that end at one place go by the legend, and layers by what lies on what', () => {
  const ends = ['a', 'b', 'c'].map((group) => ({ group, value: 5, y: 80 }))
  const order = (more?: Partial<Ends>) => read(chart(ends, more).paint()).map(([text]) => text[0])
  assert.deepEqual(order(), ['a', 'b', 'c'])
  assert.deepEqual(order({ layers: ['a', 'b', 'c'] }), ['c', 'b', 'a'])
})

test('a single note is left to the library', () => {
  for (const ends of [[], [{ group: 'Rome', value: 60, y: 90 }]]) {
    const { right, parts, options } = chart(ends)
    assert.deepEqual([right, options.labelTransform], [undefined, undefined])
    for (const { labels } of parts) assert.deepEqual(Object.keys(labels[0]), ['text', 'background'])
  }
  const about: Ends = { times: WEEK, beside: 0, behind: 'white' }
  assert.equal(endsBeside({ children: undefined }, about, SIZE, LETTER, wide), undefined)
})

test('lines that end earlier have their notes in the plot, in a column of their own', () => {
  const { parts, paint } = chart([
    { group: 'Rome', value: 60, y: 90 },
    { group: 'Oslo', value: 62, y: 88, time: 'Wednesday' },
    { group: 'Lima', value: 64, y: 86, time: 'Wednesday' },
    { group: 'Bern', value: 90, y: 30, time: 'Friday' },
  ])
  // Lines go on behind these, so they have paper. Beside the plot there is nothing.
  const [rome, oslo] = parts.map((part) => part.labels[0])
  assert.deepEqual([rome.background, oslo.background, oslo.backgroundFill], [false, true, 'white'])
  const labels = paint()
  const x = labels.map((label) => label.attributes.x)
  const from = (day: number) => (day / 6) * RIGHT + 1.7 * LETTER
  assert.deepEqual(x, [from(6), from(2), from(2), from(4)])
  assert.deepEqual(
    read(labels).map(([text]) => text),
    ['Bern: 90', 'Lima: 64', 'Rome: 60', 'Oslo: 62'],
  )
  assert.deepEqual(
    labels.map((label) => wayOf(label).length),
    [2, 2, 2, 2],
  )
  // The engine gives the label of one note to another when the legend switches off a line. So all have to say the same things.
  const says = parts.map((part) => Object.keys(part.labels[0]).sort().join())
  assert.equal(new Set(says).size, 1)
})

test('lines that end almost at the same day share a column', () => {
  const days = Array.from({ length: 100 }, (_, i) => `day ${i}`)
  const columns = (...times: number[]) => {
    const { parts } = chart(
      times.map((time, i) => ({ group: `line ${i}`, value: i, y: 40 + 3 * i, time: days[time] })),
      { times: days },
    )
    return parts.map((part) => part.labels[0].column)
  }
  assert.deepEqual(columns(99, 98, 97), [0, 0, 0])
  // Three letters are 36 px, and a day is a bit more than 3. It counts from the last one in the column.
  assert.deepEqual(columns(99, 88, 87, 60, 50, 48), [0, 0, 1, 2, 2, 3])
  // It goes by the place along the axis, not by the order in the data.
  assert.deepEqual(columns(50, 99, 52, 98), [1, 0, 1, 0])
  const early = [
    { group: 'Rome', value: 60, y: 90, time: 'day 95' },
    { group: 'Oslo', value: 62, y: 60, time: 'day 99' },
  ]
  const labels = chart(early, { times: days }).paint()
  assert.deepEqual(
    labels.map((label) => label.attributes.x),
    [RIGHT + 1.7 * LETTER, RIGHT + 1.7 * LETTER],
  )
  // Each line starts beside its own end.
  assert.ok(Math.abs(wayOf(labels[0])[0][0] - ((95 / 99) * RIGHT + 0.6 * LETTER)) < 1e-9)
})

test('a note in the plot covers no line, no word, and no note that has its place already', () => {
  const ends = [
    { group: 'Rome', value: 60, y: 90 },
    { group: 'Oslo', value: 62, y: 90, time: 'Friday' },
    { group: 'Lima', value: 64, y: 90, time: 'Wednesday' },
  ]
  const [left, top] = CORNER
  const boxOf = ({ attributes: { x, y, text, textAlign } }: Shape) => {
    const from = textAlign === 'left' ? x : x - wide(text)
    return { left: from + left, right: from + wide(text) + left, top: y - 6 + top, bottom: y + 6 + top }
  }
  const crossed = (box: ReturnType<typeof boxOf>, y: number) => box.top < y + top && box.bottom > y + top
  const line = lineOf([
    [0, 90],
    [RIGHT, 90],
  ])
  const labels = chart(ends).paint({ element: [line] })
  assert.deepEqual(
    labels.map((label) => crossed(boxOf(label), 90)),
    [true, false, false],
  )
  const apart = (all: Shape[]) => {
    const boxes = all.map(boxOf)
    for (const [i, a] of boxes.entries())
      for (const b of boxes.slice(i + 1))
        assert.ok(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top, 'on another note')
    return boxes
  }
  apart(labels)
  // A name where the note of the last one would be.
  const name = area(left + (2 / 6) * RIGHT + 15, top + 80, 60, 20)
  const [, , lima] = apart(chart(ends).paint({ 'g2-legend-item': [shape(name)] }))
  assert.ok(lima.bottom <= name.top || lima.top >= name.bottom || lima.right <= name.left)
  // The line along the axis stays whole.
  const low = ends.map((end) => ({ ...end, y: 170 }))
  for (const label of chart(low).paint().slice(1)) assert.ok(label.attributes.y + 0.65 * LETTER <= 170)
  // A name so long that it would reach the note of the next one.
  const long = { ...ends[2], group: 'A name with many letters' }
  apart(chart([ends[0], ends[1], long]).paint())
  // The end of another line.
  const close = [
    { ...ends[0], y: 100 },
    { group: 'A', value: 1, y: 90, time: 'Saturday' },
  ]
  const [, a] = chart(close).paint().map(boxOf)
  assert.ok(a.bottom < top + 95 || a.top > top + 105 || a.right < left + 245)
  // The lines to other notes. Without them, Paris would stand on the one of Lima.
  const four = [
    { group: 'Rome', value: 60, y: 150 },
    { group: 'Oslo', value: 61, y: 110, time: 'Friday' },
    { group: 'Lima', value: 62, y: 165, time: 'Saturday' },
    { group: 'Paris', value: 63, y: 140, time: 'Friday' },
  ]
  const notes = chart(four).paint()
  for (const [i, box] of apart(notes).entries())
    for (const [k, other] of notes.entries()) {
      const [from, to] = wayOf(other).map(([x, y]): Point => [x + left, y + top])
      if (k !== i) assert.equal(within(from, to, box), 0, 'on the line to another note')
    }
})

test('a note on the left of its end leads up to it', () => {
  // Everywhere on the right are lines.
  const lines = Array.from({ length: 34 }, (_, i) =>
    lineOf([
      [0.5 * RIGHT, 5 * i],
      [RIGHT, 5 * i],
    ]),
  )
  const ends = [
    { group: 'Rome', value: 60, y: 90 },
    { group: 'Oslo', value: 62, y: 90, time: 'Thursday' },
  ]
  const [rome, oslo] = chart(ends).paint({ element: lines })
  assert.deepEqual([rome.attributes.textAlign, oslo.attributes.textAlign], ['left', 'right'])
  const [from, to] = wayOf(oslo)
  assert.ok(from[0] < 0.5 * RIGHT && to[0] < from[0] && oslo.attributes.x < to[0])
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
  for (const name of ['g2-legend-item', 'navigator-controller']) {
    assert.ok(Math.abs(first({ [name]: [shape(area(left, 0, 300, 18))] }) - 18) < 0.1, name)
    assert.equal(first({ [name]: [shape(area(left, 0, 80, 18))] }), first({}), 'one that ends before the notes')
  }

  const low = ends.map((end) => ({ ...end, y: 170 }))
  const last = (name: Shape) => read(chart(low).paint({ 'g2-axis-label-item': [name] }))[1][1] + top + 0.65 * LETTER
  // There is air above its letters.
  const under = area(left + RIGHT - 40, 190, 90, 16)
  assert.ok(Math.abs(last(shape(under)) - 192) < 0.1)
  assert.ok(last(shape(area(left + RIGHT - 60, 190, 60, 16))) > 200, 'one that does not reach that far')
})

test('without room for all notes beside the plot, they are smaller, and those of the smallest numbers are left out', () => {
  const ends = Array.from({ length: 30 }, (_, i) => ({ group: `line ${i}`, value: i, y: 170 - 5 * i }))
  const labels = chart(ends).paint()
  const said = read(labels)
  // Letters of 12 pixels become no smaller than about 10.
  const [letter, row] = [0.84 * LETTER, 1.1 * 0.84 * LETTER]
  assert.equal(said.length, Math.floor((SIZE.height - 2) / row))
  assert.deepEqual([said[0][0], said.at(-1)?.[0]], ['line 29: 29', `line ${30 - said.length}: ${30 - said.length}`])
  for (const [i, [, y]] of said.entries()) assert.ok(!i || y - said[i - 1][1] > row - 0.1)
  // And neither have a line to nowhere.
  const lost = labels.filter((label) => !label.attributes.text)
  assert.ok(lost.length && lost.every((label) => !wayOf(label).length))
  // The paper is as high as the row, whatever room the letters have in it.
  const paperOf = ({ attributes: { fontSize, lineHeight, backgroundPadding } }: Shape) => {
    assert.ok(Math.abs(fontSize - letter) < 1e-9)
    return lineHeight + 2 * backgroundPadding[0]
  }
  for (const label of labels) if (label.attributes.text) assert.ok(paperOf(label) >= row && paperOf(label) < row + 0.5)
  // With fewer of them, everything is as large as it was.
  const [few] = chart(ends.slice(0, 5)).paint()
  assert.deepEqual([few.attributes.fontSize, few.attributes.lineHeight], [LETTER, 1.3 * LETTER])
})

/** Lines everywhere in the plot, so that notes find nothing free there. */
const FULL = Array.from({ length: 80 }, (_, i) =>
  lineOf([
    [0, 2 * i],
    [RIGHT, 2 * i],
  ]),
)

test('a note without a place in the plot stands beside it, with a piece of its line', () => {
  const ends = [
    { group: 'Rome', value: 60, y: 90 },
    { group: 'Oslo', value: 70, y: 80, time: 'Wednesday' },
    { group: 'A city with a long name', value: 50, y: 100, time: 'Wednesday' },
    { group: 'Lima', value: 40, y: 110, time: 'Wednesday' },
  ]
  const { paint } = chart(ends)
  const labels = paint({ element: FULL })
  const x = RIGHT + 1.7 * LETTER
  // One of them always stays in the plot.
  const moved = labels.slice(1).filter((label) => label.attributes.x === x)
  assert.equal(moved.length, 2)
  assert.equal(read(labels).length, 4)
  for (const label of moved) {
    const { attributes } = label
    const [from, to] = wayOf(label)
    assert.deepEqual([from[1], to[1]], [attributes.y, attributes.y])
    assert.ok(from[0] > RIGHT && to[0] > from[0] && to[0] < x)
    // As thick as the line, and in its colour.
    assert.deepEqual([attributes.connectorLineWidth, attributes.connectorStrokeOpacity], [2.5, 1])
    assert.equal(attributes.connectorStroke, `the one of ${attributes.datum.group}`)
    // Beside the plot there may be less room for the name.
    assert.ok(CORNER[0] + x + wide(attributes.text) < SIZE.width)
  }
  assert.ok(moved.some((label) => /^A.*…: 50$/.test(label.attributes.text)))
  // Of a name with smaller letters, there is room for more.
  const many = Array.from({ length: 18 }, (_, i) => ({ ...ends[2], group: `${ends[2].group} ${i}`, y: 20 + i }))
  const small = chart([ends[0], ...many])
    .paint({ element: FULL })
    .filter(({ attributes }) => attributes.connectorStrokeOpacity === 1)
  assert.ok(small.length > 15)
  for (const { attributes } of small) {
    const free = SIZE.width - CORNER[0] - x - (wide(attributes.text) * attributes.fontSize) / LETTER
    assert.ok(attributes.fontSize < LETTER && free > 0 && free < LETTER, `${free} px are free`)
  }
  // The others have a thin line from their end.
  assert.deepEqual([labels[0].attributes.connectorLineWidth, labels[0].attributes.connectorStrokeOpacity], [1, 0.7])
  // With places in the plot, they are all there, also after the lines have moved.
  const free = paint()
  assert.ok(free.slice(1).every(({ attributes }) => attributes.x < RIGHT && attributes.connectorLineWidth === 1))
  // The room is still there when the legend switches off the line that goes on to the end of the axis.
  const without = paint({ element: FULL }, ['Rome']).slice(1)
  assert.ok(without.every(({ attributes }) => attributes.text) && without.some(({ attributes }) => attributes.x === x))
  // If no line does, there is no room beside the plot.
  const early = chart(ends.map((end) => ({ ...end, time: 'Wednesday' }))).paint({ element: FULL })
  assert.equal(read(early).length, 1)
  assert.ok(early.every((label) => Boolean(label.attributes.text) === wayOf(label).length > 0))
})

test('a legend goes if notes have no room because of it, and if they say all that it says', () => {
  const ends = (count: number, more: Partial<End> = {}) =>
    Array.from({ length: count }, (_, i) => ({ group: `line ${i}`, value: i, y: 170 - 5 * i, ...(i ? more : {}) }))
  const legend = (all: End[], about?: Partial<Ends>) => chart(all, about).options.children[0].legend
  const there = { color: { position: 'top' } }
  assert.deepEqual([legend(ends(3)), legend(ends(12)), legend(ends(15))], [there, there, false])
  // Not all of these would have room without it either.
  assert.deepEqual(legend(ends(20)), there)
  // Only the legend has the whole name.
  const [first, ...others] = ends(15)
  assert.deepEqual(legend([{ ...first, group: 'A line whose name is much too long' }, ...others]), there)
  // Without it, nobody could switch on again what is off.
  const without = (name: string) => legend(ends(15), { off: { names: new Set([name]) } })
  assert.deepEqual([without('line 3'), without('another one')], [there, false])
  // No line goes on to the end of the axis, so there is no room for notes beside the plot.
  assert.deepEqual(legend(ends(15), { times: [...WEEK, 'Next week'] }), there)
  // Notes that stand in the plot may have to move beside it. There has to be room for the longest of them.
  const early = ends(13, { time: 'Wednesday' })
  early[3] = { ...early[3], group: 'A line with a name', time: 'Friday' }
  const { options, right = 0 } = chart(early)
  assert.deepEqual([options.children[0].legend, right > 1.7 * LETTER + wide('A line with a name: 3')], [false, true])
  // The last name along the axis may reach below the notes, and take some of their room.
  const days = (last: string) => [
    legend(
      ends(13).map((end) => ({ ...end, time: last })),
      { times: [...WEEK.slice(0, 6), last], beside: 0.5 },
    ),
  ]
  assert.deepEqual([...days('Sunday'), ...days('Sunday the 27th')], [there, false])
  // It may also be the one of the whole chart.
  const parts = ends(15).map(({ group, value }) => ({
    type: () => {},
    data: [{ group, value, time: 'Sunday' }],
    labels: [{ text: () => `${group}: ${value}` }],
  }))
  const whole: any = { legend: there, children: parts }
  endsBeside(whole, { times: WEEK, beside: 0, behind: 'white' }, SIZE, LETTER, wide)
  assert.equal(whole.legend, false)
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
  for (const beside of [0.5, 2]) {
    const less = chart(long, { beside }).right
    assert.ok(less && less < right)
    // As if the numbers along the axis took a fifth of the width.
    const plot = 0.8 * SIZE.width - less
    assert.ok(Math.abs(less + (beside / (6 + 2 * beside)) * plot - right) < 1)
  }
  assert.equal(
    chart(
      [
        { group: 'a', value: 1, y: 1 },
        { group: 'b', value: 1, y: 2 },
      ],
      { beside: 3 },
    ).right,
    8,
  )
})

test('a note in the plot needs room beside it only if it reaches that far', () => {
  const end = { group: 'Rome', value: 60, y: 90 }
  const alone = chart([end, { ...end, group: 'Oslo' }]).right ?? 0
  const more = (group: string, time: string) => chart([end, { ...end, group, time }]).right ?? 0
  assert.equal(more('A name with many letters', 'Monday'), alone)
  assert.equal(more('Oslo', 'Saturday'), alone)
  assert.ok(more('A name with many letters', 'Saturday') > alone + 2 * LETTER)
  // Where there is a lot of room, a long name stays whole.
  const said = (time: string) =>
    read(chart([end, { ...end, group: 'A'.repeat(30), time }]).paint()).map(([text]) => text)
  assert.ok(said('Monday').includes(`${'A'.repeat(30)}: 60`))
  assert.ok(!said('Saturday').includes(`${'A'.repeat(30)}: 60`))
  // Not even a number has room here.
  const huge = ['a', 'b'].map((group) => ({ group, value: '9'.repeat(30) as any, y: 90 }))
  const { right, options } = chart(huge)
  assert.deepEqual([right, options.labelTransform], [undefined, undefined])
})
