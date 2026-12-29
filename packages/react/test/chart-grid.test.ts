import assert from 'node:assert/strict'
import { test } from 'node:test'
import { axesOf, colorsBetween, colorsOf, gridOf, inOrder, nameIn, roomInGrid } from '../src/chart-grid.ts'

const days = ['Mon', 'Tue', 'Wed']
const week = days.flatMap((day, d) => [8, 9, 10].map((hour) => ({ day, hour, flow: 100 * d + hour })))
const at = (grid: ReturnType<typeof gridOf>, row: string, column: string) =>
  grid.cells.find((c) => c.row === row && c.column === column)

test('columns, rows and numbers are found, however the document names them', () => {
  const asTold = gridOf({ data: week, x: 'hour', group: 'day', y: 'flow' })
  assert.deepEqual([asTold.columns, asTold.rows, asTold.value], [['8', '9', '10'], days, 'flow'])
  assert.deepEqual(at(asTold, 'Tue', '9'), { column: '9', row: 'Tue', value: 109, shade: 109, $row: 4 })
  for (const other of [
    { x: 'hour', y: 'day', size: 'flow' }, // as in a scatter
    { x: 'hour', y: 'day', group: 'flow' },
    { x: 'hour', y: 'day' },
    { x: 'hour', y: 'flow' },
  ])
    assert.deepEqual(gridOf({ data: week, ...other }), asTold, JSON.stringify(other))
})

test('no other numbers take the place of those that are missing', () => {
  const cells = (y: string, value: unknown, more: object = {}) =>
    gridOf({ data: week.map((r) => ({ ...r, cups: value })), x: 'hour', group: 'day', y, ...more }).cells.length
  assert.equal(cells('cups', 5), 9)
  assert.equal(cells('cups', null), 0, 'nothing in it')
  assert.equal(cells('cups', '5 cups'), 0, 'the group is the rows already')
  assert.equal(cells('cpus', 5), 0, 'a wrong name')
  assert.equal(cells('cpus', 5, { group: undefined }), 0)
  // What is named as well counts.
  assert.equal(cells('day', 5, { group: undefined, size: 'cups' }), 9)
})

test('without names for them, a chart takes what it finds, in whichever row that is', () => {
  const data = [
    { id: 7, day: 'Mon', cups: 40, cost: 12 },
    { id: 8, day: 'Tue', cups: 47, cost: 17 },
  ]
  assert.deepEqual(axesOf({ data }), { x: 'day', ys: ['id'] })
  assert.deepEqual(axesOf({ data, x: 'id' }), { x: 'id', ys: ['cups'] })
  assert.deepEqual(axesOf({ data, x: 'cost', y: ['cups', 'id'] }), { x: 'cost', ys: ['cups', 'id'] })
  assert.deepEqual(axesOf({ type: 'scatter', data }), { x: 'id', ys: ['cups'] })
  assert.deepEqual(axesOf({ type: 'scatter', data, y: 'cost' }), { x: 'id', ys: ['cost'] })
  // The first day may have no number, or not even the field.
  for (const first of [
    { day: 'Mon', shop: 'Bay', cups: null },
    { day: 'Mon', shop: 'Bay' },
  ]) {
    const rows = [first, { day: 'Tue', shop: 'Bay', cups: 47 }]
    assert.deepEqual(axesOf({ data: rows }), { x: 'day', ys: ['cups'] })
    assert.equal(gridOf({ data: rows, x: 'day' }).cells.length, 1)
  }
  assert.deepEqual(axesOf({ data: [] }), { x: undefined, ys: [] })
})

test('rows can be numbers as well', () => {
  const data = [1, 2].flatMap((floor) => ['a', 'b'].map((wing) => ({ floor, wing, power: floor * 10 })))
  assert.deepEqual(gridOf({ data, x: 'wing', y: 'floor', size: 'power' }).rows, ['1', '2'])
  assert.deepEqual(gridOf({ data, x: 'wing', y: 'power', group: 'floor' }).rows, ['1', '2'])
})

test('several measures are a row each', () => {
  const data = [
    { area: 'East', q1: 12, q2: 18 },
    { area: 'West', q1: 15, q2: 17 },
  ]
  const grid = gridOf({ data, x: 'area', y: ['q1', 'q2'] }, (key) => key.toUpperCase())
  assert.deepEqual([grid.columns, grid.rows, grid.value], [['East', 'West'], ['Q1', 'Q2'], undefined])
  assert.equal(at(grid, 'Q2', 'West')?.value, 17)
  // They have one scale as long as their numbers can be compared.
  assert.equal(grid.alone, false)
  assert.equal(at(grid, 'Q2', 'West')?.shade, 17)
})

test('measures that have nothing to do with each other get their colours by row', () => {
  const data = [
    { area: 'East', staff: 3, cost: 1000 },
    { area: 'West', staff: 7, cost: 4000 },
    { area: 'North', staff: 5, cost: 2000 },
  ]
  const far = gridOf({ data, x: 'area', y: ['staff', 'cost'] })
  assert.equal(far.alone, true)
  assert.deepEqual(
    far.cells.filter((c) => c.row === 'staff').map((c) => c.shade),
    [0, 1, 0.5],
  )
  // Numbers of the same size, but the source says that they are different things.
  const near = [
    { area: 'East', score: 80, share: 30 },
    { area: 'West', score: 90, share: 60 },
  ]
  const units: Record<string, string> = { share: '%' }
  const grid = gridOf({ data: near, x: 'area', y: ['score', 'share'] }, undefined, (key) => units[key])
  assert.equal(grid.alone, true)
  assert.deepEqual(
    grid.cells.map((c) => c.unit),
    [undefined, '%', undefined, '%'],
  )
  // Zero has the same colour in every row where some numbers are below it.
  const signs = gridOf({
    data: [
      { area: 'East', a: -10, b: 1000 },
      { area: 'West', a: 0, b: 500 },
    ],
    x: 'area',
    y: ['a', 'b'],
  })
  assert.deepEqual(
    signs.cells.map((c) => c.shade),
    [-1, 1, 0, 0.5],
  )
})

test('names stand in the order of the data, and a gap does not send one to the end', () => {
  const missing = week.filter((r) => !(r.day === 'Mon' && r.hour === 9))
  assert.deepEqual(gridOf({ data: missing, x: 'hour', group: 'day', y: 'flow' }).columns, ['8', '9', '10'])
  // Whoever sorts from the largest down gets that.
  const down = [...week].reverse()
  assert.deepEqual(gridOf({ data: down, x: 'hour', group: 'day', y: 'flow' }).columns, ['10', '9', '8'])
  // Two rows with a gap each, and only the order of the data tells which one is first.
  for (const closed of [
    { River: 'Tue', Bay: 'Wed' },
    { River: 'Wed', Bay: 'Tue' },
  ]) {
    const data = ['Mon', 'Tue', 'Wed', 'Thu'].flatMap((day) =>
      Object.entries(closed).flatMap(([store, not]) => (day === not ? [] : [{ day, store, flow: 1 }])),
    )
    assert.deepEqual(gridOf({ data, x: 'day', group: 'store', y: 'flow' }).columns, ['Mon', 'Tue', 'Wed', 'Thu'])
  }
})

test('names with numbers in them are sorted when the data is not', () => {
  const mixed = [5, 0, 7, 2, 8, 4, 1, 6, 3].map((i) => week[i])
  const grid = gridOf({ data: mixed, x: 'hour', group: 'day', y: 'flow' })
  assert.deepEqual(grid.columns, ['8', '9', '10'])
  // Nothing says which weekday comes first in which country.
  assert.deepEqual([...grid.rows].sort(), days)
  // Nor which drink. They come as in the first row.
  const drinks = { River: ['latte', 'americano', 'mocha'], Bay: ['mocha', 'americano', 'latte'] }
  const sold = [0, 1, 2].flatMap((i) =>
    Object.entries(drinks).map(([store, all]) => ({ store, drink: all[i], n: 9 - i })),
  )
  assert.deepEqual(gridOf({ data: sold, x: 'drink', group: 'store', y: 'n' }).columns, drinks.River)
})

test('several lines have one order, also where none of them has all names', () => {
  const order = (...of: string[]) => {
    const lines = of.map((line) => line.split(' '))
    return inOrder(lines.flat(), lines).join(' ')
  }
  assert.equal(order('Mon Wed', 'Mon Tue Wed Thu', 'Sun Mon'), 'Sun Mon Tue Wed Thu')
  // What has nothing in common comes in the order of the data, unless there are numbers in it.
  assert.equal(order('Mon Tue', 'Wed Thu'), 'Mon Tue Wed Thu')
  assert.equal(order('cold warm', 'dry wet'), 'cold warm dry wet')
  assert.equal(order('Q3 Q4', 'Q1 Q2'), 'Q1 Q2 Q3 Q4')
  assert.equal(order('2026-02-01 2026-10-01', '2025-12-01 2026-01-01'), '2025-12-01 2026-01-01 2026-02-01 2026-10-01')
  assert.equal(order('1 5 6', '3 4 5'), '1 3 4 5 6')
  assert.equal(order('2月 10月', '1月 3月'), '1月 2月 3月 10月')
  assert.equal(order('12', '8', '10'), '8 10 12')
  // From the last one down, or from the middle of a year on, is an order as well.
  assert.equal(order('2024 2023', '2026 2025'), '2026 2025 2024 2023')
  assert.equal(order('10月 12月 1月', '11月 12月 1月 2月'), '10月 11月 12月 1月 2月')
  // Lines that say otherwise than another do not count, if there are numbers to go by. Else the first one does.
  assert.equal(order('3 1 2', '2 3 1'), '1 2 3')
  assert.equal(order('Tue Mon', 'Mon Tue'), 'Tue Mon')
  assert.equal(order('others 2 1', '1 2 others'), 'others 2 1')
  assert.equal(order('-1 -10 2.5', '2.5 -2 -1'), '-10 -2 -1 2.5')
  assert.deepEqual(inOrder([], []), [])
  // One line may be about several shops, one after another. The next one begins where a name comes again, or a little before.
  assert.equal(order('Mon Tue Tue Wed Mon Mon Tue Wed Thu'), 'Mon Tue Wed Thu')
  assert.equal(order('12/30 12/30 12/31 12/31 1/1 1/1 12/30 12/30 12/31 12/31 1/1 1/1'), '12/30 12/31 1/1')
  assert.equal(order('1 3 5 2 4 5'), '1 2 3 4 5')
  assert.equal(order('5 3 1 5 4 2'), '5 4 3 2 1')
  assert.equal(order('10月 12月 1月 11月 12月 2月'), '10月 11月 12月 1月 2月')
  // Not all names with numbers go by them alone.
  const quarters = ['Q3 2025', 'Q4 2025', 'Q1 2026', 'Q2 2026', 'Q3 2026']
  assert.deepEqual(inOrder(quarters, [quarters.slice(1), quarters.slice(0, 3)]), quarters)
  const twice = [...quarters, ...quarters]
  assert.deepEqual(inOrder(twice, [twice]), quarters)
})

test('numbers begin again at the turn of a year or a day, also if nobody has it all', () => {
  const order = (...of: string[]) => {
    const lines = of.map((line) => line.split(' '))
    return inOrder(lines.flat(), lines).join(' ')
  }
  assert.equal(order('12月 2月', '11月 12月 1月'), '11月 12月 1月 2月')
  assert.equal(order('0:00 1:00', '22:00 23:00 0:00'), '22:00 23:00 0:00 1:00')
  // This year begins in April. Here it is only the first name that says so.
  const year = '4月 5月 6月 7月 8月 9月 10月 11月 12月 1月 2月 3月'
  assert.equal(order('4月 6月 7月 8月 9月 12月', '5月 10月 11月 1月 2月 3月'), year)
  // One shop closed in December, and another one opened in January. Nothing but the data tells what came first.
  assert.equal(order('11月 12月', '1月 2月'), '11月 12月 1月 2月')
  assert.equal(order('1月 2月', '11月 12月'), '1月 2月 11月 12月')
  assert.equal(order('22:00 23:00', '0:00 1:00'), '22:00 23:00 0:00 1:00')
  // Years, amounts and what is below zero do not begin again. Nor does anything where no step is larger than the others.
  assert.equal(order('2024 2025', '2018 2019'), '2018 2019 2024 2025')
  assert.equal(order('100g 200g', '10g 20g'), '10g 20g 100g 200g')
  assert.equal(order('2 3', '-3 -2'), '-3 -2 2 3')
  assert.equal(order('9', '-3 2 3'), '-3 2 3 9')
  assert.equal(order('5 6', '9 10', '1 2'), '1 2 5 6 9 10')
  assert.equal(order('2/1 2/2', '1/30 1/31'), '1/30 1/31 2/1 2/2')
  assert.equal(order('5 6 7', '1 2 3 4 5'), '1 2 3 4 5 6 7')
  // From the last one down, also with a single name in each line.
  assert.equal(order('3月 2月', '4月', '1月'), '4月 3月 2月 1月')
  assert.equal(order('12', '10', '8'), '12 10 8')
  assert.equal(order('3 1', '2'), '3 2 1')
})

test('numbers in names only count where the names have nothing else to compare', () => {
  const order = (...lines: string[][]) => inOrder(lines.flat(), lines).join(', ')
  // By their letters, February would come before January, and a year before three months.
  assert.equal(order(['Jan 5'], ['Feb 3'], ['Mar 2']), 'Jan 5, Feb 3, Mar 2')
  assert.equal(order(['1M', '3M'], ['3M', '1Y']), '1M, 3M, 1Y')
  assert.equal(order(['1M'], ['3M'], ['1Y']), '1M, 3M, 1Y')
  assert.equal(order(['Jan 28', 'Feb 3'], ['Jan 5', 'Jan 28']), 'Jan 5, Jan 28, Feb 3')
  const ages = ['Under 18', '18 to 25', '26 to 40', '41 and more']
  assert.equal(order(ages.slice(0, 3), [ages[1], ages[3]]), ages.join(', '))
  // These differ in nothing but numbers, whatever stands around those.
  assert.equal(order(['Week 10'], ['Week 9']), 'Week 10, Week 9')
  assert.equal(order(['Week 10', 'Week 11'], ['Week 9', 'Week 10']), 'Week 9, Week 10, Week 11')
  assert.equal(order(['v1.10', 'v1.11'], ['v1.9', 'v1.10']), 'v1.9, v1.10, v1.11')
})

test('a curve that runs back has its numbers in one direction, wherever it begins', () => {
  const order = (...of: string[]) => {
    const lines = of.map((line) => line.split(' '))
    return inOrder(lines.flat(), lines).join(' ')
  }
  // A magnet that is new begins at zero.
  assert.equal(order('0 1 2 1 0 -1 -2 -1 0 1 2'), '-2 -1 0 1 2')
  assert.equal(order('0 -1 -2 -2 -1 0 1 2 2'), '-2 -1 0 1 2')
  assert.equal(order('2 2 1 0 -1 -2 -2 -1 0 1 2'), '2 1 0 -1 -2')
  // Another one goes further.
  assert.equal(order('-1 0 1 0 -1', '-2 -1 0 1 2 1 0 -1 -2'), '-2 -1 0 1 2')
  // It fits in either direction, so another line can choose.
  assert.equal(order('0 1 2 1 0', '0 2'), '0 1 2')
  assert.equal(order('2 1 0', '0 1 2 1 0'), '2 1 0')
  // As hours these would begin again, but this one goes through all of them both ways.
  assert.equal(order('11 12', '1 2 11 12 11 2 1'), '1 2 11 12')
  // Without a number that comes again it is only a line that nobody sorted. By itself, it stays as it is.
  assert.equal(order('12 18 19 13 11'), '12 18 19 13 11')
})

test('data that nobody sorted is drawn by its numbers, however many rows there are for each name', () => {
  const hours = [3, 1, 2, 5, 4, 1, 3, 5, 2, 4, 4, 2, 5, 1, 3].map(String)
  assert.deepEqual(inOrder(hours, [hours]), ['1', '2', '3', '4', '5'])
})

test('without a number there is no cell, and two numbers for one cell are put together', () => {
  const data = [
    { day: 'Mon', hour: 8, flow: null },
    { day: 'Mon', hour: 9, flow: '12' },
    { day: 'Mon', hour: 10, flow: 5 },
    { day: 'Mon', hour: 10, flow: 6 },
  ]
  const { cells } = gridOf({ data, x: 'hour', group: 'day', y: 'flow' })
  assert.deepEqual(
    cells.map((c) => [c.column, c.value, c.$row]),
    [
      ['9', 12, 1],
      ['10', 11, 4],
    ],
  )
  for (const nothing of [[], undefined, [null], [{ day: 'Mon' }]])
    assert.deepEqual(gridOf({ data: nothing, x: 'hour', group: 'day', y: 'flow' }).cells, [])
})

test('several weeks are added up, and their rates are averaged', () => {
  const weeks = [1, 2].flatMap((n) => week.map((r) => ({ week: n, ...r, flow: r.flow * n })))
  const fields = { x: 'hour', group: 'day', y: 'flow' }
  const total = gridOf({ data: weeks, ...fields })
  assert.deepEqual([total.how, total.cells.length, total.made.length], ['sum', 9, 9])
  assert.deepEqual([total.columns, total.rows], [['8', '9', '10'], days])
  // The colour goes by what is written in the cell.
  assert.deepEqual(at(total, 'Tue', '9'), {
    column: '9',
    row: 'Tue',
    value: 327,
    shade: 327,
    $row: weeks.length + 4,
    how: 'sum',
    of: 2,
  })
  assert.deepEqual(total.made[4], { day: 'Tue', hour: 9, flow: 327 })
  // The unit says that it is a rate, or that of its source, or its name.
  for (const mean of [
    gridOf({ data: weeks, ...fields, unit: '%' }),
    gridOf({ data: weeks, ...fields }, undefined, () => '°C'),
    gridOf(
      { data: weeks, ...fields },
      nameIn({ names: ['入座率'] }, () => undefined),
    ),
    gridOf(
      { data: weeks, ...fields },
      nameIn({}, (key) => ({ label: key === 'flow' ? 'Share' : 'Hour' })),
    ),
  ])
    assert.deepEqual([mean.how, at(mean, 'Tue', '9')?.value, at(mean, 'Tue', '9')?.shade], ['mean', 163.5, 163.5])
  assert.equal(gridOf({ data: week, ...fields }).how, undefined)
})

test('every measure is put together in its own way', () => {
  const data = [
    { area: 'East', day: 'Mon', sold: 10, share: 40 },
    { area: 'West', day: 'Mon', sold: 30, share: 60 },
    { area: 'East', day: 'Tue', sold: 20, share: 45 },
  ]
  const names = nameIn({ names: ['Sold', 'Of all'] }, () => undefined)
  const grid = gridOf({ data, x: 'area', y: ['sold', 'share'] }, names)
  assert.deepEqual(
    grid.cells.map((c) => [c.row, c.column, c.value, c.how]),
    [
      ['Sold', 'East', 30, 'sum'],
      ['Of all', 'East', 42.5, 'mean'],
      ['Sold', 'West', 30, undefined],
      ['Of all', 'West', 60, undefined],
    ],
  )
  // Nobody can say in one word what the numbers are. A press picks a row with both of them, as they are drawn.
  assert.equal(grid.how, undefined)
  assert.deepEqual(grid.made, [{ area: 'East', sold: 30, share: 42.5 }])
  assert.deepEqual(
    grid.cells.map((c) => c.$row),
    [3, 3, 1, 1],
  )
  // Two measures with one name are still two.
  const alike = gridOf({ data: data.slice(0, 2), x: 'area', y: ['sold', 'share'] }, () => 'Number')
  assert.deepEqual(
    alike.cells.map((c) => c.value),
    [10, 40, 30, 60],
  )
})

test('colours begin at zero, unless all numbers are far from it', () => {
  assert.deepEqual(colorsBetween([20, 100]), [0, 100])
  assert.deepEqual(colorsBetween([82, 96]), [82, 96])
  assert.deepEqual(colorsBetween([-96, -82]), [-96, -82])
  assert.deepEqual(colorsBetween([-3, -20]), [-20, 0])
  assert.deepEqual(colorsBetween([-5, 20]), [-5, 20])
  assert.deepEqual(colorsBetween([5, 5]), [0, 5])
  assert.deepEqual(colorsBetween([0, 0]), [0, 0])
})

const PAINTS = {
  above: 'rgb(30, 130, 240)',
  below: 'rgb(210, 110, 10)',
  paper: 'rgb(255, 255, 255)',
  ink: 'rgb(20, 24, 30)',
}
const sum = (color: string) => (color.match(/\d+/g) ?? []).map(Number).reduce((a, b) => a + b)

test('more is always deeper, on both sides of zero', () => {
  const up = colorsOf([0, 100], PAINTS)
  assert.equal(up.domain[0], 0)
  assert.equal(up.domain.at(-1), 100)
  assert.deepEqual(
    up.range.map(sum),
    up.range.map(sum).sort((a, b) => b - a),
  )

  const both = colorsOf([-10, 40], PAINTS)
  assert.deepEqual([both.domain[0], both.domain[2], both.domain[4]], [-40, 0, 40])
  assert.equal(sum(both.range[2]), Math.max(...both.range.map(sum)), 'zero is the palest')

  // Further below zero is deeper too.
  const down = colorsOf([-100, 0], PAINTS)
  assert.deepEqual(
    down.range.map(sum),
    down.range.map(sum).sort((a, b) => a - b),
  )
})

test('the scale of the colours always goes up, also for a single number', () => {
  for (const values of [[5], [0], [-5], [0, 0], [82, 82.5]]) {
    const { domain } = colorsOf(values, PAINTS)
    assert.ok(
      domain.every((d, i) => !i || d > domain[i - 1]),
      `${values}: ${domain}`,
    )
  }
})

test('numbers can be read on every cell, by day and by night', () => {
  const night = {
    above: 'rgb(90, 155, 240)',
    below: 'rgb(225, 140, 80)',
    paper: 'rgb(17, 24, 32)',
    ink: 'rgb(232, 236, 241)',
  }
  const light = (color: string) => {
    const [r, g, b] = (color.match(/\d+/g) ?? []).map((v) => {
      const c = Number(v) / 255
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
    })
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  }
  for (const paints of [PAINTS, night])
    for (const values of [
      [0, 100],
      [-100, 0],
      [-100, 100],
    ]) {
      const { domain, range, inkOn } = colorsOf(values, paints)
      const parts = (color: string) => (color.match(/\d+/g) ?? []).map(Number)
      for (let value = values[0]; value <= values[1]; value++) {
        const next = Math.max(
          1,
          domain.findIndex((d) => d >= value),
        )
        const part = (value - domain[next - 1]) / (domain[next] - domain[next - 1])
        const [from, to] = [parts(range[next - 1]), parts(range[next])]
        const cell = `rgb(${from.map((c, i) => Math.round(c + (to[i] - c) * part)).join(', ')})`
        const [dark, bright] = [light(cell), light(inkOn(value))].sort((a, b) => a - b)
        assert.ok((bright + 0.05) / (dark + 0.05) >= 4.45, `${value} of ${values}: ${inkOn(value)} on ${cell}`)
      }
    }
})

/** Every letter is half as wide as it is high. */
const ruler = (line: string) => line.length * 6
const names = (n: number, name: (i: number) => string) => Array.from({ length: n }, (_, i) => name(i))
const room = (columns: string[], width: number, said = ['100'], rows = days) =>
  roomInGrid({ columns, rows }, said, { width, height: rows.length * 32 + 28 }, 12, ruler)

test('numbers stand in all cells or in none', () => {
  const hours = names(24, String)
  assert.equal(room(hours, 900, ['8', '100']).letter, 12)
  assert.equal(room(hours, 900, ['8', '1,000,000']).letter, 0)
  // Somewhat smaller letters are better than none.
  const between = room(hours, 590, ['8', '100']).letter
  assert.ok(between > 0 && between < 12, String(between))
})

test('names of columns have two lines, but dates and hours leave some out', () => {
  const long = room(['Riverside district', 'Science park', 'Airport'], 300)
  assert.ok(long.wrap)
  assert.equal(long.named.size, 3)
  assert.ok(long.bottom > room(['a', 'b', 'c'], 300).bottom)
  // A number in a name does not make it one that can be left out.
  for (const some of [
    ['iPhone 16 Pro', 'Pixel 10 Pro', 'Galaxy S26', 'Mate 80 Pro'],
    ['Line 12 north', 'Line 3 east', 'Line 7 west', 'Line 1 south', 'Line 9 north'],
  ])
    assert.equal(room(some, 300).named.size, some.length, some.join(', '))

  const dates = names(365, (i) => new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10))
  const year = room(dates, 700)
  assert.equal(year.wrap, undefined)
  const shown = [...year.named]
  assert.ok(shown.length > 4 && shown.length < 12, String(shown))
  assert.deepEqual(new Set(shown.slice(1).map((i, at) => i - shown[at])).size, 1, 'all the same distance apart')
  const across = (700 - year.left) / 365
  assert.ok(year.left + across * (shown.at(-1)! + 0.5) + 30 <= 701, 'the last one is not cut off')
})

test('cells have a gap between them while there is room for one', () => {
  assert.equal(room(names(6, String), 600).gaps.across, 1)
  assert.equal(room(names(60, String), 600).gaps.across, 0.5)
  const narrow = room(names(400, String), 600)
  assert.ok(narrow.gaps.across < 0, 'or the paper shows through')
  assert.equal(narrow.gaps.down, 1)
  assert.equal(narrow.radius, 0)
})
