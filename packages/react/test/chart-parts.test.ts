import assert from 'node:assert/strict'
import { test } from 'node:test'
import { hasSeries, howIn, itemsOf, partsOf } from '../src/chart-parts.ts'

const nameOf = (field: string) => field
const none = () => undefined

const STEPS = [
  { day: 'Mon', step: 'Seen', people: 1000, rate: 80 },
  { day: 'Mon', step: 'Paid', people: 200, rate: 16 },
  { day: 'Tue', step: 'Seen', people: 800, rate: 70 },
  { day: 'Tue', step: 'Paid', people: 100, rate: 12 },
]

test('there is one item for each row and measure, with the names that the library knows', () => {
  const data = [{ store: 'River', kind: 'tea', sales: '320', cost: 200 }, { sales: null }]
  assert.deepEqual(itemsOf({ data, x: 'store', y: 'sales' }, 'time', nameOf), [
    { time: 'River', value: 320, $row: 0 },
    { time: '—', value: Number.NaN, $row: 1 },
  ])
  assert.deepEqual(itemsOf({ data, x: 'store', y: 'sales', group: 'kind' }, 'name', nameOf)[0], {
    name: 'River',
    value: 320,
    $row: 0,
    group: 'tea',
  })
  // Several measures are the series. There is no room for another field that tells them apart.
  const both = itemsOf({ data, x: 'store', y: ['sales', 'cost'], group: 'kind' }, 'name', (y, i) => `${i} ${y}`)
  assert.deepEqual(
    both.map((d) => [d.group, d.measure, d.value]),
    [
      ['0 sales', 0, 320],
      ['1 cost', 1, 200],
      ['0 sales', 0, Number.NaN],
      ['1 cost', 1, Number.NaN],
    ],
  )
  assert.deepEqual(
    [{ y: ['sales', 'cost'] }, { y: 'sales', group: 'kind' }, { y: 'sales' }, { y: ['sales'] }].map((p) =>
      hasSeries({ data, x: 'store', ...p }),
    ),
    [true, true, false, false],
  )
})

test('a step of a funnel is drawn once, with the sum of its days, or the average of its rates', () => {
  const people = partsOf({ type: 'funnel', data: STEPS, x: 'step', y: 'people' }, nameOf, none)
  assert.deepEqual(people, {
    parts: [
      { category: 'Seen', value: 1800, $row: 4, how: 'sum', of: 2 },
      { category: 'Paid', value: 300, $row: 5, how: 'sum', of: 2 },
    ],
    made: [
      { step: 'Seen', people: 1800 },
      { step: 'Paid', people: 300 },
    ],
    how: 'sum',
  })
  // It is the name of the field that says so, its unit, or what people call it.
  const field = (y: string) => partsOf({ type: 'funnel', data: STEPS, x: 'step', y }, nameOf, none)
  assert.deepEqual([field('rate').how, field('rate').parts.map((d) => d.value)], ['mean', [75, 14]])
  const funnel = { type: 'funnel', data: STEPS, x: 'step', y: 'people' }
  assert.equal(partsOf({ ...funnel, unit: '%' }, nameOf, none).how, 'mean')
  assert.equal(partsOf(funnel, nameOf, () => '%').how, 'mean')
  assert.equal(partsOf({ ...funnel, unit: 'people' }, nameOf, () => '%').how, 'sum')
  assert.equal(partsOf(funnel, () => '到达率', none).how, 'mean')
})

test('a slice of a pie is a total, and only an average has to be explained', () => {
  const pie = { type: 'pie', data: STEPS, x: 'step', y: 'rate' }
  const total = partsOf(pie, nameOf, none)
  assert.deepEqual(
    [howIn(pie, nameOf, none), total.parts.map((d) => [d.value, d.how])],
    [
      undefined,
      [
        [150, 'sum'],
        [28, 'sum'],
      ],
    ],
  )
  // Shares of two days are two wholes.
  const shares = partsOf({ ...pie, unit: '%' }, nameOf, none)
  assert.deepEqual([shares.how, shares.parts.map((d) => d.value)], ['mean', [75, 14]])
  assert.equal(
    howIn(pie, nameOf, () => '%'),
    'mean',
  )
})

test('with one row for each name nothing happens, and measures stay apart', () => {
  const [seen, paid] = STEPS
  const once = partsOf({ type: 'funnel', data: [seen, { step: 'Asked', people: 'no' }, paid], x: 'step' }, nameOf, none)
  assert.deepEqual(once, {
    parts: [
      { category: 'Seen', value: 1000, $row: 0 },
      { category: 'Paid', value: 200, $row: 2 },
    ],
    made: [],
    how: undefined,
  })
  const both = partsOf({ type: 'funnel', data: STEPS, x: 'step', y: ['people', 'rate'] }, nameOf, none)
  assert.deepEqual(
    both.parts.map((d) => [d.category, d.group, d.value, d.how]),
    [
      ['Seen', 'people', 1800, 'sum'],
      ['Seen', 'rate', 75, 'mean'],
      ['Paid', 'people', 300, 'sum'],
      ['Paid', 'rate', 14, 'mean'],
    ],
  )
  assert.equal(both.how, undefined)
  assert.deepEqual(both.made[1], { step: 'Paid', people: 300, rate: 14 })
})

const CUPS = [1, 2, 3].flatMap((day) =>
  ['River', 'Bay'].flatMap((store) =>
    ['tea', 'coffee'].map((kind, k) => ({ day, store, kind, cups: 10 * day + k, rating: 3 + k + day / 2 })),
  ),
)

test('a pie and a funnel have one part for each name, even if somebody writes a group', () => {
  for (const type of ['pie', 'funnel'])
    assert.deepEqual(
      partsOf({ type, data: CUPS, x: 'store', y: 'cups', group: 'kind' }, nameOf, none).parts.map((d) => [
        d.category,
        d.value,
        d.of,
      ]),
      [
        ['River', 123, 6],
        ['Bay', 123, 6],
      ],
      type,
    )
})

test('a column of a group is drawn once, whether they stand side by side or on top of each other', () => {
  for (const type of ['column', 'bar']) {
    const chart = { type, data: CUPS, x: 'store', y: 'cups', group: 'kind' }
    const { parts, made, how } = partsOf(chart, nameOf, none)
    assert.deepEqual(
      parts.map((d) => [d.category, d.group, d.value, d.of]),
      [
        ['River', 'tea', 60, 3],
        ['River', 'coffee', 63, 3],
        ['Bay', 'tea', 60, 3],
        ['Bay', 'coffee', 63, 3],
      ],
    )
    assert.deepEqual([how, howIn(chart, nameOf, none)], ['sum', 'sum'])
    assert.deepEqual([...CUPS, ...made][parts[3].$row], { store: 'Bay', kind: 'coffee', cups: 63 })
    const rated = partsOf({ ...chart, y: 'rating' }, nameOf, none)
    assert.deepEqual([rated.how, rated.parts.map((d) => d.value)], ['mean', [4, 5, 4, 5]])
  }
  // Every measure is a group, and does not leave room for another one.
  const both = partsOf({ type: 'bar', data: CUPS, x: 'store', y: ['cups', 'rating'], group: 'kind' }, nameOf, none)
  assert.deepEqual(
    both.parts.map((d) => [d.category, d.group, d.value, d.how, d.of]),
    [
      ['River', 'cups', 123, 'sum', 6],
      ['River', 'rating', 4.5, 'mean', 6],
      ['Bay', 'cups', 123, 'sum', 6],
      ['Bay', 'rating', 4.5, 'mean', 6],
    ],
  )
  assert.deepEqual(both.made[0], { store: 'River', cups: 123, rating: 4.5 })
})

test('columns without groups show every row, so there is nothing to say about them, nor about other charts', () => {
  for (const type of ['column', 'bar', 'line', 'area', 'scatter', 'treemap', undefined])
    assert.equal(howIn({ type, data: CUPS, x: 'store', y: 'cups' }, nameOf, none), undefined, type)
  assert.equal(howIn({ type: 'line', data: CUPS, x: 'store', y: 'cups', group: 'kind' }, nameOf, none), undefined)
})

test('marks around a radar are averaged, and amounts are added up if their unit says that they are some', () => {
  const radar = { type: 'radar', data: CUPS, x: 'store', y: 'cups' }
  const { parts, how } = partsOf(radar, nameOf, none)
  assert.deepEqual(parts, [
    { name: 'River', value: 20.5, $row: 12, how: 'mean', of: 6 },
    { name: 'Bay', value: 20.5, $row: 13, how: 'mean', of: 6 },
  ])
  assert.equal(how, 'mean')
  const add = (more: object, unitOf: () => string | undefined = none) => howIn({ ...radar, ...more }, nameOf, unitOf)
  assert.equal(add({ unit: 'cups' }), 'sum')
  assert.equal(
    add({}, () => 'cups'),
    'sum',
  )
  assert.equal(add({ unit: '分' }), 'mean')
  assert.equal(add({ unit: 'points' }), 'mean')
  assert.equal(add({ unit: 'cups', y: 'rating' }), 'mean')
  // Every group has a line of its own.
  const lines = partsOf({ ...radar, group: 'kind' }, nameOf, none)
  assert.deepEqual(
    lines.parts.map((d) => [d.name, d.group, d.value]),
    [
      ['River', 'tea', 20],
      ['River', 'coffee', 21],
      ['Bay', 'tea', 20],
      ['Bay', 'coffee', 21],
    ],
  )
})
