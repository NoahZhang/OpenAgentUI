import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import {
  anythingIn,
  cornersOf,
  hasSeries,
  howIn,
  itemsOf,
  lonely,
  partsOf,
  pointsOf,
  withRoom,
} from '../src/chart-parts.ts'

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

test('there is nothing to draw where no row has a number', () => {
  const sold = (...cups: unknown[]) => cups.map((n, i) => ({ day: `Day ${i}`, cups: n, cost: i }))
  const kinds = ['column', 'bar', 'line', 'area', 'pie', 'radar', 'funnel', 'treemap']
  const drawn = (data: unknown, more: object = {}) =>
    kinds.filter((type) => anythingIn({ type, data, x: 'day', y: 'cups', ...more }))
  assert.deepEqual(drawn(sold(null, 47)), kinds, 'one is enough')
  assert.deepEqual(drawn(sold('40', '')), kinds, 'also as text')
  for (const [what, data, more] of [
    ['a wrong name', sold(40, 47), { y: 'cpus' }],
    ['two wrong names', sold(40, 47), { y: ['cpus', 'csot'] }],
    ['nothing in it', sold(null, '', undefined), {}],
    ['with a unit', sold('40 cups', '1,240'), {}],
    ['no fields', [3, 5, 8], {}],
    ['no rows', [], {}],
    ['no list', undefined, {}],
    ['no number anywhere', [{ day: 'Mon', shop: 'Bay' }], { y: undefined }],
  ] as [string, unknown, object][])
    assert.deepEqual(drawn(data, more), [], what)
  assert.deepEqual(drawn(sold(40, 47), { y: ['cpus', 'cups'] }), kinds, 'one of two is right')
  // Nothing is a number as well. But there are no shares of it, and no way around the middle of a radar.
  assert.deepEqual(drawn(sold(0, 0)), ['column', 'bar', 'line', 'area', 'funnel'])
})

test('columns stand in for charts without room for numbers below zero', () => {
  const p = { x: 'shop', y: 'profit', group: 'month' }
  const made = (type: string, data: unknown, more: object = {}) => withRoom({ type, data, ...p, ...more }, nameOf, none)
  const profits = (...all: unknown[]) => all.map((profit, i) => ({ shop: `Shop ${i}`, month: 'May', profit }))
  const loss = profits(40, -47, 54)
  const columns = { data: loss, ...p, type: 'column', group: undefined, low: true }
  for (const type of ['pie', 'funnel', 'treemap']) assert.deepEqual(made(type, loss), columns, type)
  assert.deepEqual(made('radar', loss), { ...columns, group: 'month' }, 'its groups are series')
  // There may be nothing but losses, and they may be written as text.
  for (const data of [profits(-40, -47), profits('40', '-47')]) {
    assert.deepEqual([made('pie', data).type, made('radar', data).type], ['column', 'column'])
    assert.ok(anythingIn(made('pie', data)))
  }
  // Nothing has to stand in for these.
  for (const type of ['column', 'bar', 'line', 'area', 'scatter', 'heatmap']) assert.ok(!made(type, loss).low, type)
  for (const type of ['pie', 'funnel', 'treemap', 'radar'])
    for (const data of [profits(40, 47), profits(40, 0, null, ''), profits(0.3, 0.3 - 0.2 - 0.1), [], undefined])
      assert.deepEqual(made(type, data), { type, data, ...p }, type)
  // Nothing stands in for flows.
  const flows = (value: unknown) => [{ source: 'Farm', target: 'Mill', value }]
  assert.deepEqual(made('sankey', flows(-3)), { type: 'sankey', data: flows(-3), ...p, low: true })
  assert.ok(!made('sankey', flows(3)).low)
  assert.ok(!made('sankey', flows('3 tons')).low)
})

test('a loss in one month counts only where it is left in the end', () => {
  const of = (...all: [shop: string, month: string, profit: number][]) =>
    all.map(([shop, month, profit]) => ({ shop, month, profit }))
  const low = (type: string, data: unknown, group?: string) =>
    !!withRoom({ type, data, x: 'shop', y: 'profit', group }, nameOf, none).low
  const over = of(['Bay', 'May', -20], ['Bay', 'June', 50], ['Hill', 'May', 30])
  const down = of(['Bay', 'May', 20], ['Bay', 'June', -50], ['Hill', 'May', 30])
  for (const type of ['pie', 'funnel', 'radar'])
    assert.deepEqual(
      [low(type, over), low(type, down), low(type, over, 'month')],
      [false, true, type === 'radar'],
      type,
    )
  // In a treemap, every row is a tile of its own.
  assert.deepEqual([low('treemap', over), low('treemap', down)], [true, true])
})

test('a point of a scatter needs two numbers, and a flow two ends', () => {
  const scatter = (data: unknown, more: object = {}) =>
    anythingIn({ type: 'scatter', data, x: 'cost', y: 'cups', ...more })
  assert.equal(scatter([{ cost: 12, cups: 40 }]), true)
  assert.equal(scatter([{ cost: 12 }, { cups: 40 }]), false, 'never both')
  assert.equal(scatter([{ cost: 'much', cups: 40 }]), false)
  assert.equal(scatter([{ day: 'Mon', cost: 12, cups: 40 }], { x: undefined, y: undefined }), true)
  const flows = (...rows: object[]) => anythingIn({ type: 'sankey', data: rows })
  assert.equal(flows({ source: 'Farm', target: 'Mill', value: 30 }), true)
  assert.equal(flows({ source: 'Farm', target: 'Mill' }), true, 'how much is not known, but where it goes')
  assert.equal(flows({ from: 'Farm', to: 'Mill', value: 30 }), false)
  assert.equal(flows({ source: 'Farm', target: 'Mill', value: 0 }), false)
  assert.equal(flows({ source: 'Farm', target: 'Farm', value: 30 }), false)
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
  for (const type of ['column', 'bar', 'scatter', 'treemap', undefined])
    assert.equal(howIn({ type, data: CUPS, x: 'store', y: 'cups' }, nameOf, none), undefined, type)
  assert.equal(howIn({ type: 'scatter', data: CUPS, x: 'store', y: 'cups', group: 'kind' }, nameOf, none), undefined)
})

/** What a line goes through: when, how much, and in which group. */
const wayOf = ({ points }: ReturnType<typeof pointsOf>) =>
  points.map((d) => [d.time, d.value, ...(d.group === undefined ? [] : [d.group])].join(' '))

test('a line has one point for each day, whether the rows come by day or by shop', () => {
  const byShop = ['River', 'Bay'].flatMap((store) => CUPS.filter((r) => r.store === store))
  for (const type of ['line', 'area'])
    for (const data of [CUPS, byShop]) {
      const line = { type, data, x: 'day', y: 'cups' }
      const { points, made, times } = pointsOf(line, nameOf, none)
      assert.deepEqual(points, [
        { time: '1', value: 42, $row: 12, how: 'sum', of: 4 },
        { time: '2', value: 82, $row: 13, how: 'sum', of: 4 },
        { time: '3', value: 122, $row: 14, how: 'sum', of: 4 },
      ])
      assert.deepEqual([...data, ...made][points[1].$row], { day: 2, cups: 82 })
      assert.deepEqual([times, howIn(line, nameOf, none)], [['1', '2', '3'], 'sum'])
      const rated = { ...line, y: 'rating' }
      assert.deepEqual(wayOf(pointsOf(rated, nameOf, none)), ['1 4', '2 4.5', '3 5'])
      assert.equal(howIn(rated, nameOf, none), 'mean')
      // Every group has a line of its own, in the order in which they come first.
      const both = pointsOf({ ...line, group: 'kind' }, nameOf, none)
      assert.deepEqual(wayOf(both), ['1 20 tea', '1 22 coffee', '2 40 tea', '2 42 coffee', '3 60 tea', '3 62 coffee'])
    }
  const measures = pointsOf({ type: 'line', data: CUPS, x: 'day', y: ['cups', 'rating'] }, nameOf, none)
  assert.deepEqual(wayOf(measures).slice(0, 2), ['1 42 cups', '1 4 rating'])
  assert.deepEqual(
    measures.points.slice(0, 2).map((d) => d.how),
    ['sum', 'mean'],
  )
})

test('with one row for each point nothing happens to a line, whatever its order is', () => {
  // Also if it goes up and down again, as a list of the best hours does.
  for (const days of [
    [3, 1, 2],
    [12, 18, 19, 13, 11],
  ]) {
    const data = days.map((day) => ({ day, cups: 10 * day }))
    const { points, made, times } = pointsOf({ type: 'line', data, x: 'day', y: 'cups' }, nameOf, none)
    const names = days.map(String)
    assert.deepEqual([points.map((d) => d.time), made, times], [names, [], names])
  }
  const groups = CUPS.filter((r) => r.store === 'River' && !(r.kind === 'tea' && r.day === 2))
  const lines = pointsOf({ type: 'area', data: groups, x: 'day', y: 'cups', group: 'kind' }, nameOf, none)
  assert.deepEqual(
    [lines.points.map((d) => d.$row), lines.times],
    [
      [0, 1, 2, 3, 4],
      ['1', '2', '3'],
    ],
  )
})

test('a day that the first line leaves out stands where the others have it, and no line runs back', () => {
  const river = CUPS.filter((r) => r.store === 'River')
  const kinds = ['tea', 'coffee'].flatMap((kind) => river.filter((r) => r.kind === kind))
  for (const data of [river, kinds]) {
    const gap = data.filter((r) => !(r.kind === data[0].kind && r.day === 2))
    const line = { type: 'line', data: gap, x: 'day', y: 'cups', group: 'kind' }
    const { points, made, times } = pointsOf(line, nameOf, none)
    // The rows themselves are all there, in their places.
    assert.deepEqual([times, made, points.map((d) => d.$row)], [['1', '2', '3'], [], [...gap.keys()]])
  }
  // A row without a number is no point, but it still says where its day belongs.
  const shut = ['Mon tea 5', 'Tue tea', 'Wed tea 6', 'Tue coffee 7', 'Thu coffee', 'Fri coffee 8'].map((row) => {
    const [day, kind, cups] = row.split(' ')
    return { day, kind, cups: cups && Number(cups) }
  })
  const days = pointsOf({ type: 'line', data: shut, x: 'day', y: 'cups', group: 'kind' }, nameOf, none)
  assert.deepEqual(days.times, ['Mon', 'Tue', 'Wed', 'Fri'])
  assert.deepEqual(wayOf(days), ['Mon 5 tea', 'Wed 6 tea', 'Tue 7 coffee', 'Fri 8 coffee'])
  // Without a number that comes again, going up and down is no curve. Nobody sorted these rows, but the others.
  const hill = [1, 3, 5, 4, 2].map((day) => ({ day, kind: 'tea', cups: day }))
  const rest = [1, 2, 3, 4, 5].map((day) => ({ day, kind: 'coffee', cups: 9 }))
  const mixed = pointsOf({ type: 'line', data: [...hill, ...rest], x: 'day', y: 'cups', group: 'kind' }, nameOf, none)
  assert.deepEqual(wayOf(mixed).slice(0, 5), ['1 1 tea', '2 2 tea', '3 3 tea', '4 4 tea', '5 5 tea'])
  // Several measures are lines as well.
  const both = river.map((r, i) => ({ ...r, rating: i ? r.rating : null })).filter((r) => r.kind === 'coffee')
  const two = pointsOf({ type: 'line', data: both, x: 'day', y: ['rating', 'cups'] }, nameOf, none)
  assert.deepEqual(two.times, ['1', '2', '3'])
})

/** 'Mon tea 5, Tue tea 6' */
const rowsOf = (text: string) =>
  text.split(', ').map((row) => {
    const [day, kind, cups] = row.split(' ')
    return { day, kind, cups: Number(cups) }
  })
const stackOf = (text: string, more: object = {}) =>
  pointsOf({ type: 'area', data: rowsOf(text), x: 'day', y: 'cups', group: 'kind', stack: true, ...more }, nameOf, none)
/** What is drawn of a stack, one part of a layer after the other. */
const drawnOf = ({ filled = [] }: ReturnType<typeof pointsOf>) =>
  [...new Set(filled.map((d) => d.part))].map((part) => {
    const layer = filled.filter((d) => d.part === part)
    return `${layer[0].group}: ${layer.map((d) => `${d.time} ${d.value}`).join(', ')}`
  })

test('layers of a stack lie on each other in the same order every day', () => {
  // Every day begins with the best one.
  const ranked = stackOf('1 tea 9, 1 cocoa 5, 1 coffee 2, 2 coffee 8, 2 tea 7, 2 cocoa 1')
  assert.deepEqual(ranked.layers, ['tea', 'cocoa', 'coffee'])
  // Nobody leaves out a day, so the rows are all that is needed.
  assert.equal(ranked.filled, undefined)
  // The first day lacks one of them.
  assert.deepEqual(stackOf('1 tea 9, 1 coffee 2, 2 tea 7, 2 cocoa 1, 2 coffee 8').layers, ['tea', 'cocoa', 'coffee'])
  // Only in a stack is there an order.
  assert.equal(stackOf('1 tea 9, 1 coffee 2', { stack: false }).layers, undefined)
  assert.equal(stackOf('1 tea 9, 1 coffee 2', { type: 'line' }).layers, undefined)
  assert.equal(stackOf('1 tea 9, 2 tea 2', { group: undefined }).layers, undefined)
  // Two measures are layers, too.
  const data = [1, 2].map((day) => ({ day, cost: 2, profit: 1 }))
  const measures = pointsOf({ type: 'area', data, x: 'day', y: ['cost', 'profit'], stack: true }, nameOf, none)
  assert.deepEqual(measures.layers, ['cost', 'profit'])
})

test('a layer is as thin as nothing beside the days that it leaves out', () => {
  const gap = stackOf('1 tea 4, 1 coffee 6, 2 coffee 7, 3 tea 5, 3 coffee 8')
  assert.deepEqual(drawnOf(gap), ['tea: 1 4, 2 0, 3 5', 'coffee: 1 6, 2 7, 3 8'])
  // What was added is no row and no point. It has nothing to say to people.
  assert.equal(gap.points.length, 5)
  assert.deepEqual(
    gap.filled!.filter((d) => d.$row === undefined).map((d) => d.time),
    ['2'],
  )
  assert.ok(gap.points.every((d) => gap.filled!.includes(d)))
  // In the middle of a long gap it has no line. There it would lie on the one below.
  const all = ['1', '2', '3', '4', '5', '6'].map((day) => `${day} coffee 1`)
  assert.deepEqual(drawnOf(stackOf(['1 tea 4', '6 tea 5', ...all].join(', '))), [
    'tea: 1 4, 2 0',
    'tea: 5 0, 6 5',
    'coffee: 1 1, 2 1, 3 1, 4 1, 5 1, 6 1',
  ])
  // With another layer on it, it also begins and ends with nothing, or there is a hole under that.
  assert.deepEqual(drawnOf(stackOf(['3 tea 4', '4 tea 5', ...all].join(', ')))[0], 'tea: 2 0, 3 4, 4 5, 5 0')
  // Whichever row of that day comes last.
  const best = '1 tea 9, 1 cocoa 5, 1 coffee 2, 2 tea 7, 2 cocoa 4, 2 coffee 3, 3 coffee 8, 3 tea 6'
  assert.equal(drawnOf(stackOf(best))[1], 'cocoa: 1 5, 2 4, 3 0')
  // On top of all, it may begin and end at once. Only a single day needs more than that to be seen.
  assert.deepEqual(drawnOf(stackOf([...all, '3 tea 4', '4 tea 5'].join(', ')))[1], 'tea: 3 4, 4 5')
  assert.deepEqual(drawnOf(stackOf([...all, '3 tea 4', '5 tea 5'].join(', ')))[1], 'tea: 3 4, 4 0, 5 5')
  assert.deepEqual(drawnOf(stackOf([...all, '3 tea 4'].join(', ')))[1], 'tea: 2 0, 3 4, 4 0')
  assert.deepEqual(drawnOf(stackOf([...all, '6 tea 4'].join(', ')))[1], 'tea: 5 0, 6 4')
  // Where the one on top of it begins on the next day, nothing lies on it at its end either.
  const next = stackOf([...all, '1 tea 4', '2 tea 4', '3 tea 4', '4 cocoa 5', '5 cocoa 5'].join(', '))
  assert.deepEqual(drawnOf(next).slice(1), ['tea: 1 4, 2 4, 3 4', 'cocoa: 4 5, 5 5'])
  // A day with nothing between two that are left out would not be seen by itself.
  assert.deepEqual(
    drawnOf(stackOf(['1 tea 4', '3 tea 0', '5 tea 5', ...all].join(', ')))[0],
    'tea: 1 4, 2 0, 3 0, 4 0, 5 5, 6 0',
  )
  // Below zero, it is the first layer that lies on all others.
  const low = ['1', '2', '3', '4', '5'].map((day) => `${day} coffee -1`)
  assert.deepEqual(drawnOf(stackOf([...low, '3 tea -4', '4 tea -5'].join(', ')))[1], 'tea: 2 0, 3 -4, 4 -5, 5 0')
  assert.deepEqual(drawnOf(stackOf(['3 tea -4', '4 tea -5', ...low].join(', ')))[0], 'tea: 3 -4, 4 -5')
  // A layer above zero is not on one below it.
  assert.deepEqual(drawnOf(stackOf(['3 tea 4', '4 tea 5', ...low].join(', ')))[0], 'tea: 3 4, 4 5')
})

test('a layer that goes below zero closes on one side while it opens on the other', () => {
  const four = (...coffee: number[]) =>
    stackOf(coffee.map((cups, i) => `${i + 1} tea ${i + 4}, ${i + 1} coffee ${cups}`).join(', '))
  const drawnFrom = (...coffee: number[]) => drawnOf(four(...coffee)).slice(1)
  // By itself, its line went straight from one side to the other, across the tea.
  assert.deepEqual(drawnFrom(6, -3, -2, 8), ['coffee: 1 6, 2 0', 'coffee: 3 0, 4 8', 'coffee: 1 0, 2 -3, 3 -2, 4 0'])
  assert.deepEqual(drawnFrom(6, 7, 8, -1), ['coffee: 1 6, 2 7, 3 8, 4 0', 'coffee: 3 0, 4 -1'])
  // Nothing is where the layer was before, and at the beginning where it goes next. From there it does not close again.
  assert.deepEqual(drawnFrom(-2, 0, 0, 3), ['coffee: 3 0, 4 3', 'coffee: 1 -2, 2 0, 3 0'])
  assert.deepEqual(drawnFrom(0, -2, 0, -3), ['coffee: 1 0, 2 -2, 3 0, 4 -3'])
  assert.deepEqual(drawnFrom(0, 2, 0, -3), ['coffee: 1 0, 2 2, 3 0', 'coffee: 3 0, 4 -3'])
  // The library would put it on top of all layers. So it is less than nothing there, by as little as there is.
  const thin = (rows: ReturnType<typeof pointsOf>) => rows.filled!.filter((d) => !d.value).map((d) => d.thick)
  assert.deepEqual(thin(four(-2, 0, -1, -3)), [-Number.MIN_VALUE])
  assert.deepEqual(thin(four(2, 0, -1, -3)), [0, -Number.MIN_VALUE])
  // Who stays on one side is drawn from the rows alone. So is a layer that has nothing to go across.
  assert.equal(four(-1, -2, -3, -4).filled, undefined)
  assert.equal(four(0, 0, 0, 0).filled, undefined)
  assert.equal(stackOf('1 tea 4, 2 tea -5, 3 tea 0').filled, undefined)
})

/** From where to where the library draws each row of a stack, by its own code. All numbers here are whole. */
const { StackY } = createRequire(import.meta.url)('@antv/g2/lib/transform/stackY')
function laidBy(rows: Record<string, unknown>[], layers: string[]) {
  const column = (key: string) => ({ value: rows.map((d) => d[key]) })
  const mark = { data: rows, encode: { x: column('time'), y: column('thick'), series: column('part') } }
  const orderBy = (d: { group: string }) => layers.indexOf(d.group)
  const [, { encode }] = StackY({ orderBy })([...rows.keys()], mark)
  return rows.map((_, i) => [encode.y1.value[i], encode.y.value[i]].map((n) => Math.round(n) + 0))
}

test('layers lie edge to edge from every day to the next, whatever they leave out and wherever they change their side', () => {
  let seed = 7
  const below = (n: number) => {
    seed = (seed * 16807) % 2147483647
    return seed % n
  }
  for (let round = 0; round < 400; round++) {
    const text = [1, 2, 3, 4, 5, 6]
      .flatMap((day) => ['tea', 'coffee', 'cocoa', 'milk'].map((kind) => `${day} ${kind}`))
      .filter(() => below(6))
      .map((name) => `${name} ${below(4) && below(25) - 12}`)
      .join(', ')
    const { points, times, layers = [], filled, levels } = stackOf(text)
    const rows: Record<string, unknown>[] = filled ?? points.map((d) => ({ ...d, thick: d.value, part: d.group }))
    const laid = laidBy(rows, layers)
    for (const [i, time] of times.slice(1).entries()) {
      const bands = rows.flatMap((d, to) => {
        const from = rows.findIndex((other) => other.part === d.part && other.time === times[i])
        if (d.time !== time || from < 0) return []
        const low = Number(d.thick || rows[from].thick) < 0
        return [{ group: d.group, low, from: laid[from], to: laid[to] }]
      })
      const words = `from ${times[i]} to ${time}: ${text}`
      for (const low of [false, true]) {
        let edge = [0, 0]
        // From zero upwards, and from zero downwards.
        for (const layer of low ? layers.toReversed() : layers)
          for (const { from, to } of bands.filter((band) => band.group === layer && band.low === low)) {
            assert.deepEqual([from[0], to[0]], edge, words)
            edge = [from[1], to[1]]
          }
      }
      // And no layer has a hole where it has both days.
      for (const layer of layers) {
        const [a, b] = [times[i], time].map((day) => points.find((d) => d.group === layer && d.time === day)?.value)
        if (a === undefined || b === undefined) continue
        assert.ok(bands.filter((band) => band.group === layer).length >= (a * b < 0 ? 2 : 1), `${layer} ${words}`)
      }
    }
    // What answers at the mouse lies where the rows are drawn.
    const top = new Map(rows.map((d, i) => [d.$row, laid[i][1]]))
    const asked = levels ? laidBy(levels, layers) : []
    assert.deepEqual(
      asked.map(([, high]) => high),
      levels?.map((d) => top.get(d.$row)) ?? [],
      text,
    )
  }
})

test('a line with a single point is known, because nothing would be seen of it', () => {
  const line = (text: string) => lonely(stackOf(text, { stack: false }).points)
  assert.deepEqual([...line('1 tea 4, 1 coffee 6, 2 coffee 7')], ['tea'])
  assert.deepEqual([...line('1 tea 4, 1 coffee 6')], ['tea', 'coffee'])
  assert.deepEqual([...line('1 tea 4, 2 tea 6')], [])
  // Without groups there is one line, which has no name.
  assert.deepEqual([...lonely([{ time: '1', value: 4 }])], [undefined])
  // In a stack, thin ends make a peak of it, unless there is no other day.
  assert.deepEqual([...lonely(stackOf('1 tea 4, 1 coffee 6, 2 coffee 7').filled!)], [])
})

test('points stand in the order of their days, also those that some shops leave out', () => {
  // By shop, and the first one was closed on the second day. That day used to be the last one.
  const data = ['River', 'Bay'].flatMap((store) =>
    CUPS.filter((r) => r.store === store && !(store === 'River' && r.day === 2)),
  )
  const all = pointsOf({ type: 'line', data, x: 'day', y: 'cups' }, nameOf, none)
  assert.deepEqual(
    [wayOf(all), all.times],
    [
      ['1 42', '2 41', '3 122'],
      ['1', '2', '3'],
    ],
  )
  // Only one of its rows is there, and a press on it still picks that one.
  const tea = pointsOf({ type: 'line', data: data.filter((r) => r.kind === 'tea'), x: 'day', y: 'cups' }, nameOf, none)
  assert.deepEqual(
    tea.points.map((d) => [d.time, d.$row, d.of]),
    [
      ['1', 5, 2],
      ['2', 3, undefined],
      ['3', 6, 2],
    ],
  )
  // Names of days say nothing about their order. The rows do.
  const names = ['Mon', 'Tue', 'Wed']
  const named = data.map((r) => ({ ...r, day: names[r.day - 1] }))
  assert.deepEqual(pointsOf({ type: 'area', data: named, x: 'day', y: 'cups' }, nameOf, none).times, names)
  // By kind, and there is no tea on the first day. So the rows begin with the second one.
  const kinds = ['tea', 'coffee'].flatMap((kind) =>
    CUPS.filter((r) => r.kind === kind && !(kind === 'tea' && r.day === 1)).map((r) => ({
      ...r,
      day: names[r.day - 1],
    })),
  )
  const late = pointsOf({ type: 'line', data: kinds, x: 'day', y: 'cups', group: 'kind' }, nameOf, none)
  assert.deepEqual(late.times, names)
  assert.deepEqual(wayOf(late), ['Tue 40 tea', 'Wed 60 tea', 'Mon 22 coffee', 'Tue 42 coffee', 'Wed 62 coffee'])
  // Each of them lacks another day. Then it counts which day comes first in the data, in whatever line.
  const week = ['Mon coffee', 'Mon tea', 'Tue tea', 'Tue tea', 'Wed coffee', 'Thu coffee', 'Thu tea'].map((row) => {
    const [day, kind] = row.split(' ')
    return { day, kind, cups: 1 }
  })
  const gaps = pointsOf({ type: 'line', data: week, x: 'day', y: 'cups', group: 'kind' }, nameOf, none)
  assert.deepEqual(gaps.times, ['Mon', 'Tue', 'Wed', 'Thu'])
  // A query that forgot to sort: numbers tell what comes first, in every line, and the lines keep their places.
  const mixed = [7, 2, 9, 4, 11, 0, 5, 10, 1, 8, 3, 6].map((i) => CUPS[i])
  const lines = pointsOf({ type: 'line', data: mixed, x: 'day', y: 'cups', group: 'kind' }, nameOf, none)
  assert.deepEqual(lines.times, ['1', '2', '3'])
  assert.deepEqual(wayOf(lines), ['1 22 coffee', '1 20 tea', '2 42 coffee', '2 40 tea', '3 60 tea', '3 62 coffee'])
  // From the last day down is an order as well.
  const down = pointsOf({ type: 'line', data: [...CUPS].reverse(), x: 'day', y: 'cups' }, nameOf, none)
  assert.deepEqual(down.times, ['3', '2', '1'])
})

test('a line that runs back keeps all of its points, next to others that are put together', () => {
  const field = [0, 1, 2, 1, 0]
  const curve = field.map((x, i) => ({ x, y: i, iron: 'soft' }))
  for (const type of ['line', 'area']) {
    const { points, made } = pointsOf({ type, data: curve, x: 'x', y: 'y' }, nameOf, none)
    assert.deepEqual([points.map((d) => d.value), made], [[0, 1, 2, 3, 4], []])
  }
  assert.equal(howIn({ type: 'line', data: curve, x: 'x', y: 'y' }, nameOf, none), undefined)
  // Without a number in one row, the others are still a curve.
  const gap = curve.map((r, i) => (i === 3 ? { ...r, y: null } : r))
  assert.deepEqual(wayOf(pointsOf({ type: 'line', data: gap, x: 'x', y: 'y' }, nameOf, none)), [
    '0 0',
    '1 1',
    '2 2',
    '0 4',
  ])
  const data = [...[2, 1, 0].flatMap((x) => [1, 2].map((n) => ({ x, y: 10 * n, iron: 'hard' }))), ...curve]
  const both = pointsOf({ type: 'line', data, x: 'x', y: 'y', group: 'iron' }, nameOf, none)
  // It fits in either direction, and the other line goes down.
  assert.deepEqual(both.times, ['2', '1', '0'])
  const soft = ['0 0 soft', '1 1 soft', '2 2 soft', '1 3 soft', '0 4 soft']
  assert.deepEqual(wayOf(both), ['2 30 hard', '1 30 hard', '0 30 hard', ...soft])
  // From the middle, as the one of a magnet that is new. All of its numbers stand along the axis in one direction.
  const fresh = [0, 1, 2, 1, 0, -1, -2, -1, 0].map((x, y) => ({ x, y }))
  const magnet = pointsOf({ type: 'line', data: fresh, x: 'x', y: 'y' }, nameOf, none)
  assert.deepEqual([magnet.times, magnet.made], [['-2', '-1', '0', '1', '2'], []])
  assert.deepEqual(
    magnet.points.map((d) => d.value),
    fresh.map((r) => r.y),
  )
  // Nobody stacks curves. Their numbers would not be in the right place anyway.
  assert.equal(
    pointsOf({ type: 'area', stack: true, data, x: 'x', y: 'y', group: 'iron' }, nameOf, none).layers,
    undefined,
  )
  // Columns do not run anywhere.
  assert.equal(partsOf({ type: 'column', data: curve, x: 'x', y: 'y', group: 'iron' }, nameOf, none).made.length, 2)
})

/** The lines that are only there for the box at the mouse, from the left to the right. */
const levelsIn = ({ levels }: ReturnType<typeof pointsOf>) =>
  Object.fromEntries(
    [...new Set(levels?.map((d) => d.level))].map((level) => [
      level,
      levels!.filter((d) => d.level === level).map((d) => `${d.time}:${d.value}`),
    ]),
  )

test('for the box at the mouse, a curve comes with the highest numbers, the second ones, and so on', () => {
  const loop = (...ys: number[]) => [0, 1, 2, 1, 0, -1, -2, -1, 0, 1, 2].map((x, i) => ({ x, y: ys[i], iron: 'soft' }))
  // From zero up, down, and up again to where it was. The engine says a number once that it finds twice.
  const data = loop(0, 5, 9, 7, 3, -4, -9, -7, -3, 4, 9)
  const { points, levels, ...soft } = pointsOf({ type: 'line', data, x: 'x', y: 'y', group: 'iron' }, nameOf, none)
  assert.deepEqual(levelsIn({ points, levels, ...soft }), {
    '0 soft': ['-2:-9', '-1:-4', '0:3', '1:7', '2:9'],
    '1 soft': ['-1:-7', '0:0', '1:5', '2:9'],
    '2 soft': ['0:-3', '1:4'],
  })
  // From top to bottom, as they lie in the picture.
  const zero = levels!.filter((d) => d.time === '0').sort((a, b) => Number(a.place) - Number(b.place))
  assert.deepEqual([...new Set(zero.map((d) => d.value))], [3, 0, -3])
  // They are about the same rows, and the curve itself stays as it was.
  assert.ok(levels!.every((d) => data[d.$row as number].y === d.value && String(data[d.$row as number].x) === d.time))
  assert.deepEqual(
    points.map((d) => d.value),
    data.map((r) => r.y),
  )
  // Another one next to it has its own, and so does a line that runs straight on, with what its rows make together.
  const hard = loop(0, 1, 2, 1.5, 1, 0, -2, -1.5, -1, 0, 2).map((r) => ({ ...r, iron: 'hard' }))
  const line = [-2, -2, 0, 2].map((x) => ({ x, y: 10, iron: 'none' }))
  const all = { x: 'x', y: 'y', group: 'iron', data: [...hard, ...line, ...data] }
  for (const type of ['line', 'area']) {
    const several = levelsIn(pointsOf({ type, ...all }, nameOf, none))
    assert.deepEqual(Object.keys(several), ['0 hard', '1 hard', '2 hard', '0 none', '0 soft', '1 soft', '2 soft'])
    assert.deepEqual(several['0 none'], ['-2:20', '0:10', '2:10'])
    assert.deepEqual(several['1 hard'], ['-1:-1.5', '0:0', '1:1', '2:2'])
    assert.deepEqual(several['1 soft'], ['-1:-7', '0:0', '1:5', '2:9'])
  }
  // Without a curve there is one number at each place, and the box finds it by itself.
  const usual = pointsOf({ type: 'line', ...all, data: line }, nameOf, none)
  assert.equal(usual.levels, undefined)
  // In a stack, numbers do not lie at their own height.
  assert.equal(pointsOf({ type: 'area', stack: true, ...all }, nameOf, none).levels, undefined)
})

test('for the box at the mouse, a layer is one line again, without what is made up', () => {
  const text = '1 tea 4, 1 coffee 6, 2 tea 5, 2 coffee -3, 3 coffee 8, 1 milk -1, 2 milk -2, 3 milk 0'
  const { levels, ...stack } = stackOf(text)
  assert.deepEqual(levelsIn({ levels, ...stack }), {
    tea: ['1:4', '2:5'],
    coffee: ['1:6', '2:-3', '3:8'],
    milk: ['1:-1', '2:-2', '3:0'],
  })
  assert.ok(levels!.every((d) => d.$row !== undefined))
  // From top to bottom, as they lie in the picture. A layer that was below zero stays there when it has nothing.
  const on = (day: string) => levels!.filter((d) => d.time === day).sort((a, b) => Number(a.place) - Number(b.place))
  assert.deepEqual(
    ['1', '2', '3'].map((day) => on(day).map((d) => d.group)),
    [
      ['coffee', 'tea', 'milk'],
      ['tea', 'milk', 'coffee'],
      ['coffee', 'milk'],
    ],
  )
  // Where all of it is drawn from the rows, the box finds them by itself.
  assert.equal(stackOf('1 tea 4, 1 coffee 6, 2 tea 5, 2 coffee 3').levels, undefined)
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

/** What the library gets for a radar, line by line. A corner that is no row has a question mark. */
const linesOf = ({ parts, filled }: ReturnType<typeof cornersOf>) => {
  const lines: Record<string, string> = {}
  for (const d of filled ?? parts) {
    const corner = `${d.name} ${d.value}${d.$row === undefined ? '?' : ''}`
    const group = String(d.group)
    lines[group] = lines[group] ? `${lines[group]}, ${corner}` : corner
  }
  return lines
}

test('around a radar, a group that lacks a corner gets one that is no row', () => {
  const marks = (group: string, ...all: (string | number | null)[]) =>
    all.flatMap((aspect, i) => (i % 2 ? [] : [{ shop: group, aspect, mark: all[i + 1] }]))
  const radar = (...data: object[]) =>
    cornersOf({ type: 'radar', data, x: 'aspect', y: 'mark', group: 'shop' }, nameOf, none)
  const river = marks('River', 'Taste', 74, 'Room', 66, 'Price', 58, 'Speed', 71)
  const bay = radar(...river, ...marks('Bay', 'Taste', 88, 'Price', 70, 'Speed', 85))
  // Its number is one from the same axis, so that no scale changes.
  assert.deepEqual(linesOf(bay), {
    River: 'Taste 74, Room 66, Price 58, Speed 71',
    Bay: 'Taste 88, Room 66?, Price 70, Speed 85',
  })
  // What the chart says about itself is about rows.
  assert.equal(bay.parts.length, 7)
  assert.ok(bay.parts.every((d) => d.$row !== undefined))
  // The first group does not say which corners there are. One that it lacks is where another group has it.
  assert.deepEqual(linesOf(radar(...marks('Bay', 'Taste', 88, 'Price', 70, 'Speed', 85), ...river)), {
    Bay: 'Taste 88, Room 66?, Price 70, Speed 85',
    River: 'Taste 74, Room 66, Price 58, Speed 71',
  })
  const months = radar(...marks('Bay', '1月', 5, '3月', 7), ...marks('River', '2月', 6, '3月', 8, '4月', 9))
  assert.deepEqual(linesOf(months), {
    Bay: '1月 5, 2月 6?, 3月 7, 4月 9?',
    River: '1月 5?, 2月 6, 3月 8, 4月 9',
  })
  // A row without a number knows where its corner is. But there is none if nobody has a number for it.
  const holes = marks('Bay', 'Taste', 88, 'Quiet', null, 'Room', null, 'Speed', 85)
  assert.deepEqual(linesOf(radar(...holes, ...marks('River', 'Room', 66, 'Quiet', null, 'Taste', 74))), {
    Bay: 'Taste 88, Room 66?, Speed 85',
    River: 'Taste 74, Room 66, Speed 85?',
  })
})

test('a radar whose groups have the same corners gets nothing but its rows', () => {
  const data = [
    { aspect: 'Taste', now: 74, before: 88, other: null },
    { aspect: 'Room', now: null, before: null, other: null },
    { aspect: 'Price', now: 58, before: 70, other: null },
  ]
  const radar = (y: string | string[], more = {}) =>
    cornersOf({ type: 'radar', data, x: 'aspect', y, ...more }, nameOf, none)
  // Nobody has a number for the room, and nothing has one for the last measure.
  assert.deepEqual([radar('now').filled, radar(['now', 'before', 'other']).filled], [undefined, undefined])
  assert.deepEqual(linesOf(radar(['now', 'before', 'other'])), {
    now: 'Taste 74, Price 58',
    before: 'Taste 88, Price 70',
  })
  assert.equal(radar('other').filled, undefined)
  // A single corner is no line, and needs somebody who draws a dot.
  const [taste] = data
  assert.deepEqual(linesOf(radar('now', { data: [taste] })), { undefined: 'Taste 74' })
  assert.deepEqual(
    radar(['now', 'before'], { data: [taste] }).filled,
    radar(['now', 'before'], { data: [taste] }).parts,
  )
  // In another order they are still the same.
  const turned = ['a', 'b'].flatMap((group) =>
    (group === 'a' ? data : [...data].reverse()).map((r) => ({ ...r, group })),
  )
  assert.equal(radar('now', { data: turned, group: 'group' }).filled, undefined)
  // Every row on its own is a mistake, and must not make millions of corners.
  const own = (rows: number) =>
    radar('mark', { data: Array.from({ length: rows }, (_, i) => ({ aspect: `${i}`, id: i, mark: i })), group: 'id' })
  assert.equal(own(70).filled?.length, 4900)
  assert.equal(own(71).filled, undefined)
  // Several measures lack corners as groups do, and rows are put together before anybody looks for them.
  const some = [...data, { aspect: 'Room', now: 60 }, { aspect: 'Room', now: 70 }]
  const both = radar(['now', 'before'], { data: some })
  assert.deepEqual(linesOf(both), { now: 'Taste 74, Room 65, Price 58', before: 'Taste 88, Room 65?, Price 70' })
  assert.equal(both.made.length, 1)
})
