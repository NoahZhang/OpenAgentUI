import assert from 'node:assert/strict'
import { test } from 'node:test'
import { growBeside, localNumbers, notes, numbersBeside, numbersOnPale } from '../src/chart-numbers.ts'
import { formatIn } from '../src/format.ts'
import { componentWords } from '../src/words/index.ts'

const en = formatIn('en')

/** What the engine writes along an axis: the library's own format if there is one, or the number as it is. */
const along = (axis: { labelFormatter?: (v: unknown, i: number, all: unknown[]) => unknown }, ticks: unknown[]) =>
  ticks.map((v, i) => String(axis.labelFormatter ? axis.labelFormatter(v, i, ticks) : v))

/** Options as the library makes them for its engine: a view holds its own axes, a single mark sits in `children`. */
const view = (rows: object[]) =>
  ({ type: 'view', data: rows, axis: { x: { title: false }, y: { title: false } } }) as any
const plot = (rows: object[]) => {
  const tooltip = {
    items: [
      { channel: 'x', name: 'x' },
      { channel: 'y', name: 'y' },
    ],
  }
  return { type: 'view', children: [{ type: 'point', data: rows, axis: { x: {}, y: {} }, tooltip }] } as any
}

test('all axes of numbers are written the same way, and names along them stay', () => {
  const line = view([{ time: '2024', value: 1800 }])
  localNumbers(line, {}, en)
  assert.deepEqual(along(line.axis.y, [1800, 2000, 2200]), ['1,800', '2,000', '2,200'])
  assert.deepEqual(along(line.axis.x, ['2024', '2025']), ['2024', '2025'])

  const column = view([{ category: 'a', value: 1800 }])
  column.axis.y.labelFormatter = (v: number) => `${v / 1000}k, as the library has it`
  localNumbers(column, {}, en)
  assert.deepEqual(along(column.axis.y, [0, 1000, 2000]), ['0', '1,000', '2,000'])

  const scatter = plot([
    { x: 1800, y: 36_500 },
    { x: 2400, y: 36_600 },
  ])
  localNumbers(scatter, {}, en)
  const { axis, tooltip } = scatter.children[0]
  assert.deepEqual(along(axis.x, [1800, 2400]), ['1,800', '2,400'])
  assert.deepEqual(along(axis.y, [36_500, 36_550, 36_600]), ['36,500', '36,550', '36,600'])
  assert.equal(tooltip.items[0].valueFormatter(2400), '2,400')
})

test('years stay years, along the axis and under the mouse', () => {
  const rows = [
    { x: 2018, y: 1950 },
    { x: 2024, y: 3100 },
  ]
  const scatter = plot(rows)
  localNumbers(scatter, {}, en)
  const { axis, tooltip } = scatter.children[0]
  assert.deepEqual(along(axis.x, [2018, 2020, 2022]), ['2018', '2020', '2022'])
  assert.deepEqual(along(axis.y, [2000, 2500]), ['2,000', '2,500'])
  assert.deepEqual(
    tooltip.items.map((item: any, i: number) => item.valueFormatter([2018, 1950][i])),
    ['2018', '1,950'],
  )
  // Not every number of this size is a year.
  for (const others of [
    [2018, 2024.5],
    [1850, 2024],
    [2024, 2100],
  ]) {
    const amounts = plot(others.map((x) => ({ x, y: 1 })))
    localNumbers(amounts, {}, en)
    assert.deepEqual(along(amounts.children[0].axis.x, [2000]), ['2,000'], String(others))
  }
  const none = plot([])
  localNumbers(none, {}, en)
  assert.deepEqual(along(none.children[0].axis.x, [2000]), ['2,000'])
})

test('averages on columns have the same digits, and few of them', () => {
  const data: object[] = [
    { value: 43.33, how: 'mean', of: 3 },
    { value: 65, how: 'mean', of: 2 },
    { value: 12.25 },
    { value: 1234, how: 'sum', of: 2 },
  ]
  const column = { type: 'interval', data, labels: [{ text: 'value', formatter: (v: unknown) => `${v}` }] }
  localNumbers(column, {}, en)
  const label = column.labels[0].formatter as (v: unknown, d?: unknown) => string
  assert.deepEqual(
    data.map((d: any) => label(d.value, d)),
    ['43.3', '65.0', '12.25', '1,234'],
  )
  // Whole ones need none. Some labels have no row, and some charts have no data.
  const whole = { data: [{ value: 40, how: 'mean', of: 3 }], labels: [{ formatter: (v: unknown) => `${v}` }] }
  localNumbers(whole, {}, en)
  assert.equal((whole.labels[0].formatter as typeof label)(40, whole.data[0]), '40')
  const none = { labels: [{ formatter: (v: unknown) => `${v}` }] }
  localNumbers(none, {}, en)
  assert.equal((none.labels[0].formatter as typeof label)(12.25), '12.25')
})

test('a note writes an average the way that its column does', () => {
  const data = [
    { value: 43.33, how: 'mean', of: 3, group: 'tea' },
    { value: 66.67, how: 'mean', of: 3, group: 'coffee' },
    { value: 12.25, group: 'tea' },
    { value: 50, how: 'mean', of: 2, group: 'coffee' },
  ] as const
  const said = (mark: 'mean' | 'max' | 'min' | 'last', of: Parameters<typeof notes>[1] = data) =>
    notes(mark, of, componentWords('en'), en)!.map((n) => n.label)
  assert.deepEqual(said('max'), ['Highest 66.7'])
  assert.deepEqual(said('min'), ['Lowest 12.25'])
  assert.deepEqual(said('last'), ['tea: 12.25', 'coffee: 50.0'])
  // No column has this one, so it is written in full.
  assert.deepEqual(said('mean'), ['Average 43.06'])
  assert.deepEqual(said('max', [{ value: 66.67 }]), ['Highest 66.67'])
})

test('the unit follows numbers, and not what the library has written about them', () => {
  const lines = ['1,299', 1299, '64.7%', '基准', '—'].map((value) => () => ({ name: '', value }))
  const funnel = { children: [{ data: [], tooltip: { items: lines as (() => { value: unknown })[] } }] }
  localNumbers(funnel, { unit: '人' }, en)
  assert.deepEqual(
    funnel.children[0].tooltip.items.map((item) => item().value),
    ['1,299 人', '1,299 人', '64.7%', '基准', '—'],
  )
})

test('a line in the box at the mouse knows its group and how high its number is', () => {
  // Here the library has written the number already.
  const written = (d: any) => ({ name: d.group ?? d.time, value: d.value.toLocaleString('en') })
  const line = { data: [], tooltip: { items: [written] } }
  const words = { series: '杯数', unit: '杯' }
  localNumbers(line, words, en)
  const [say] = line.tooltip.items
  const tea = { name: 'tea', value: '1,299 杯', about: 'tea', height: 1299 }
  assert.deepEqual(say({ time: '1', value: 1299, group: 'tea' }), tea)
  assert.deepEqual(say({ time: '1', value: 3 }), { name: '杯数', value: '3 杯', about: '', height: 3 })
})

test('the crosshair says where the mouse is in the same way as the axis', () => {
  const beside = (ticks: number[], v: number, format = en) => {
    const scale: any = { getTicks: () => ticks }
    numbersBeside(scale, format)
    return scale.getFormatter()(v)
  }
  const said = (ticks: number[], v: number) => String(beside(ticks, v))
  assert.equal(said([1800, 2000, 2200, 2400], 2183.85), '2,180')
  assert.equal(said([0, 1, 2, 3], 2.437), '2.4')
  assert.equal(said([0.001, 0.0015, 0.002], 0.0017649), '0.00175')
  assert.equal(said([10_000, 15_000, 20_000], 17_512.4), '17.5K')
  assert.equal(said([-200, 0, 200], -1.2), '0')
  // With all values the same there is one tick, and nothing to round to.
  assert.equal(said([36_512], 36_512), '36,512')
  // Among numbers written in full, a round one is not a short one.
  assert.equal(said([36_500, 36_550, 36_600], 36_599.9), '36,600')
  // German writes 2180 as 2.180. The library would read that as a number, and write "2.18".
  const german = beside([1800, 2000, 2200, 2400], 2183.85, formatIn('de'))
  assert.equal(typeof german, 'object')
  assert.equal(String(german), '2.180')
  // Names along an axis have a scale of their own kind.
  assert.doesNotThrow(() => [undefined, {}].forEach((scale) => numbersBeside(scale, en)))
})

test('notes are in the language of the page, with numbers as everywhere else', () => {
  const rows = [2400, 1800, 3100, 2750].map((value, i) => ({ time: `${i + 1}`, value }))
  const said = (mark: Parameters<typeof notes>[0], language: string, data: object[] = rows) =>
    notes(mark, data, componentWords(language), formatIn(language))
  assert.deepEqual(said('max', 'zh-CN'), [{ type: 'maxY', label: '最高 3,100' }])
  assert.deepEqual(said('min', 'zh-CN'), [{ type: 'minY', label: '最低 1,800' }])
  assert.deepEqual(said('mean', 'zh-CN'), [{ type: 'mean', label: '平均 2,513' }])
  assert.deepEqual(said('last', 'zh-CN'), [{ type: 'last', label: '最后 2,750' }])
  assert.deepEqual(
    (['max', 'min', 'mean', 'last'] as const).map((mark) => said(mark, 'en')![0].label),
    ['Highest 3,100', 'Lowest 1,800', 'Average 2,513', 'Last 2,750'],
  )
  assert.equal(said(undefined, 'en'), undefined)
  assert.equal(said('max', 'en', []), undefined)
  // More rows than a function takes arguments.
  const many = Array.from({ length: 200_000 }, (_, value) => ({ value }))
  assert.equal(said('max', 'en', many)![0].label, 'Highest 199,999')
})

test('every series has a note at its own end, with its name', () => {
  const row = (group: string, value: number) => ({ group, value })
  const rows = [row('a', 5.1), row('b', 9.3), row('a', 6.1), row('b', 5.715599999999999), row('c', 3)]
  assert.deepEqual(notes('last', rows, componentWords('en'), en), [
    { type: 'last', data: { group: 'a' }, label: 'a: 6.1' },
    { type: 'last', data: { group: 'b' }, label: 'b: 5.72' },
    { type: 'last', data: { group: 'c' }, label: 'c: 3' },
  ])
  // There is one highest point, whatever series it is in.
  assert.deepEqual(notes('max', rows, componentWords('en'), en), [{ type: 'maxY', label: 'Highest 9.3' }])
})

test('numbers on columns that a note turns pale have the letters of the page', () => {
  /** The library has chosen its letters by then, and an outline where a number is larger than its column. */
  const number = (column?: { opacity?: number }, stroke?: string) => {
    const attributes = { fill: 'theirs', stroke, dependentElement: column && { attributes: column } }
    return { attributes, attr: (name: string, value: string) => void Object.assign(attributes, { [name]: value }) }
  }
  const pale = { opacity: 0.16 }
  const theirs = { type: () => (numbers: unknown[]) => numbers }
  const columns: any = { type: 'interval', labels: [{ transform: [theirs] }, {}] }
  const note: any = { type: () => {}, labels: [{ transform: [theirs] }] }
  const alone: any = { type: 'interval', labels: [{}] }
  numbersOnPale({ type: 'view', children: [columns, note, { type: 'interval' }] }, 'ink')
  numbersOnPale(alone, 'ink')
  for (const { transform } of [...columns.labels, ...alone.labels]) {
    const plain = [number(pale), number(pale, 'none')]
    const others = [number(pale, 'blue'), number({ opacity: 1 }), number({}), number()]
    const all = [...plain, ...others]
    assert.equal(transform.at(-1).type()(all), all) // the next step gets them too
    assert.deepEqual([...new Set(plain.map((n) => n.attributes.fill))], ['ink'])
    assert.deepEqual([...new Set(others.map((n) => n.attributes.fill))], ['theirs'])
  }
  // Theirs comes first. It chooses again whenever the chart is painted.
  assert.deepEqual([columns.labels[0].transform.length, columns.labels[0].transform[0]], [2, theirs])
  assert.deepEqual(note.labels, [{ transform: [theirs] }])
})

test('the labels of the crosshair grow with the letters around them, once, and stay in the picture', () => {
  /** What this needs of the library's own: a label only looks different after it was told its text. */
  const crosshair = (text: string, x: number, y: number) => {
    let drawn = { letters: 11, padding: [4, 7] }
    const attributes = { labelFontSize: 11, padding: [4, 7], radius: 6, text }
    const label = {
      attributes,
      update: (more: object) => void Object.assign(attributes, more),
      getBounds() {
        const [w, h] = [text.length * drawn.letters * 0.3 + drawn.padding[1], drawn.letters / 2 + drawn.padding[0]]
        return { min: [x - w, y - h], max: [x + w, y + h] }
      },
      translate(dx: number, dy: number) {
        x += dx
        y += dy
      },
    }
    const setText = (said: string) => {
      Object.assign(attributes, { text: said })
      drawn = { letters: attributes.labelFontSize, padding: attributes.padding }
    }
    return { attributes: { tagLabelFontSize: 11 }, querySelector: () => label, setText, label }
  }
  const room = { width: 300, height: 100 }
  const grown = new WeakSet()
  const others = { attributes: {}, querySelector: () => assert.fail('not a crosshair') }
  const [left, right] = [crosshair('2,400', 20, 50), crosshair('3 月', 290, 95)]
  growBeside([others, left, right], 2, room, grown)
  for (const { label } of [left, right]) {
    assert.deepEqual(label.attributes.padding, [8, 14])
    assert.deepEqual([label.attributes.labelFontSize, label.attributes.radius], [22, 12])
  }
  const before = crosshair('2,400', 20, 50).label.getBounds()
  const [a, b] = [left.label.getBounds(), right.label.getBounds()]
  assert.equal(a.max[0] - a.min[0], 2 * (before.max[0] - before.min[0]))
  assert.deepEqual([a.min[0], (a.min[1] + a.max[1]) / 2], [4, 50])
  assert.deepEqual([b.max[0], b.max[1]], [296, 96])
  assert.equal(right.label.attributes.text, '3 月')

  // The library keeps them. When the chart is drawn again, it makes new ones.
  const later = crosshair('1,800', 150, 50)
  growBeside([left, later], 2, room, grown)
  assert.deepEqual(
    [left, later].map((c) => c.label.attributes.labelFontSize),
    [22, 22],
  )
})
