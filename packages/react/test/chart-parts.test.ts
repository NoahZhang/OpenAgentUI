import assert from 'node:assert/strict'
import { test } from 'node:test'
import { itemsOf, partsOf } from '../src/chart-parts.ts'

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
    both.map((d) => [d.group, d.value]),
    [
      ['0 sales', 320],
      ['1 cost', 200],
      ['0 sales', Number.NaN],
      ['1 cost', Number.NaN],
    ],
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
    [total.how, total.parts.map((d) => [d.value, d.how])],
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
  assert.equal(partsOf(pie, nameOf, () => '%').how, 'mean')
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
  assert.deepEqual(both.made[1], { step: 'Seen', rate: 75 })
})
