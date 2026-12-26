import assert from 'node:assert/strict'
import { test } from 'node:test'
import { type Bar, drawPiles, notesOnPiles, type Piles, pilesOf } from '../src/chart-piles.ts'
import { formatIn } from '../src/format.ts'
import { componentWords } from '../src/words/index.ts'

type Row = Record<string, unknown>
const en = formatIn('en')
const words = componentWords('en')

/** The way the chart hands its rows over. */
const barsOf = (rows: Row[], x = 'store', y = 'sales') =>
  rows.map((r, $row): Bar => ({ category: String(r[x]), value: r[y] as number, $row }))
const piles = (rows: Row[], adds = true) => pilesOf(barsOf(rows), rows, ['store', 'sales'], adds) as Piles
const SALES = [
  { store: 'River', day: '1 March', sales: 320 },
  { store: 'River', day: '2 March', sales: 350 },
  { store: 'Bay', day: '1 March', sales: 280 },
]
const LOSSES = [
  { store: 'River', sales: -120 },
  { store: 'River', sales: -260 },
  { store: 'Bay', sales: -90 },
]

test('one row for each column is left to the library', () => {
  assert.equal(piles(SALES.slice(1)), undefined)
  assert.equal(piles([]), undefined)
})

test('several rows make one column with a total, and every part knows its row', () => {
  const { several, stack, group, totals, data } = piles(SALES)
  assert.deepEqual([several, stack, group], ['piled', true, undefined])
  assert.deepEqual(totals, [
    { category: 'River', value: 670 },
    { category: 'Bay', value: 280 },
  ])
  assert.deepEqual(data, [
    { category: 'River', value: 320, $row: 0, group: '', part: '1 March' },
    { category: 'River', value: 350, $row: 1, group: '', part: '2 March' },
    { category: 'Bay', value: 280, $row: 2, group: '', part: '1 March' },
  ])
  const cents = ['0.1', '0.2'].map((n) => ({ store: 'River', sales: Number(n) }))
  assert.equal(piles(cents).totals[0].value, 0.3)
})

test('a part is called by the first field that has another name for every one of a column', () => {
  const named = (rows: Row[]) => piles(rows.map((r) => ({ store: 'River', sales: 1, ...r }))).data.map((d) => d.part)
  assert.deepEqual(named([{ day: 'Mon' }, { day: 'Tue' }]), ['Mon', 'Tue'])
  assert.deepEqual(
    named([
      { id: 'a1', kind: 'tea', by: 'Ann' },
      { id: 'a2', kind: 'tea', by: 'Bo' },
    ]),
    ['Ann', 'Bo'],
  )
  assert.deepEqual(named([{ year: 2024 }, { year: 2025 }]), ['2024', '2025'])
  // Other numbers say nothing by themselves, and neither does a name that is missing.
  assert.deepEqual(named([{ cost: 3 }, { cost: 4 }]), [undefined, undefined])
  assert.deepEqual(named([{ day: 'Mon' }, {}]), [undefined, undefined])
})

test('what makes no total stands next to each other', () => {
  const shares = piles(SALES, false)
  assert.deepEqual([shares.several, shares.stack, shares.group], ['beside', undefined, true])
  assert.deepEqual(
    shares.data.map((d) => d.group),
    ['0', '1', '0'],
  )
  // A column with gains and losses would have two ends.
  const both = piles([...SALES, { store: 'Bay', day: '2 March', sales: -40 }])
  assert.equal(both.several, 'beside')
  assert.equal(piles(LOSSES).several, 'piled')
  assert.equal(piles([...SALES, { store: 'Hill', day: '1 March', sales: -40 }]).several, 'piled')
})

test('notes are about whole columns, and hang on the outermost part', () => {
  const notes = (mark: 'max' | 'min' | 'mean' | 'last', p: Piles) => notesOnPiles(mark, p, words, en)
  const about = (category: string, $row: number, label: string) => [
    { type: 'highlight', data: { category } },
    { type: 'highlight', data: { $row }, label },
  ]
  assert.deepEqual(notes('max', piles(SALES)), about('River', 1, words.note('max', '670')))
  assert.deepEqual(notes('min', piles(SALES)), about('Bay', 2, words.note('min', '280')))
  assert.deepEqual(notes('last', piles(SALES)), about('Bay', 2, words.note('last', '280')))
  assert.equal(notesOnPiles(undefined, piles(SALES), words, en), undefined)
  const [mean] = notes('mean', piles(SALES)) as Row[]
  assert.deepEqual([mean.type, mean.data, mean.label], ['path', { value: 475 }, words.note('mean', '475')])
  // Below zero, the engine puts the first row at the far end. A row of zero has no end.
  assert.deepEqual(notes('min', piles(LOSSES)), about('River', 0, words.note('min', '-380')))
  const zero = [...SALES.slice(0, 2), { store: 'River', day: '3 March', sales: 0 }]
  assert.deepEqual(notes('max', piles(zero)), about('River', 1, words.note('max', '670')))
  // Two columns of the same length are both the longest.
  const same = piles([...SALES, { store: 'Bay', day: '2 March', sales: 390 }])
  assert.equal(notes('max', same)?.length, 4)
})

test('next to each other, notes are about single rows', () => {
  const beside = piles(SALES, false)
  const notes = (mark: 'max' | 'mean' | 'last') => notesOnPiles(mark, beside, words, en)
  assert.deepEqual(notes('max'), [{ type: 'highlight', data: { $row: 1 }, label: words.note('max', '350') }])
  assert.deepEqual(notes('last'), [{ type: 'highlight', data: { $row: 2 }, label: words.note('last', '280') }])
  assert.equal(notes('mean')?.[0].label, words.note('mean', '316.7'))
})

const SIZE = { width: 400, height: 200 }
/** Options as the library makes them for its engine, and what becomes of them. */
function draw(p: Piles, { lying = false, mouse = {} as { row?: number }, series = 'Sales' } = {}) {
  const mark: any = {
    type: 'interval',
    transform: [{ type: p.stack ? 'stackY' : 'dodgeX' }],
    labels: [{ text: 'value', position: 'inside', transform: ['theirs'] }],
    style: { radius: 3, minHeight: 2 },
    tooltip: { title: 'category', items: ['theirs'] },
  }
  const options: any = {
    type: 'view',
    legend: { color: {} },
    scale: { color: { range: ['blue', 'orange'] } },
    interaction: { tooltip: true, elementHighlight: false },
    children: [mark],
  }
  const look = { fontSize: 10, category10: ['blue', 'orange'] }
  drawPiles(options, p, lying, look, SIZE, { series, unit: 't', total: words.total }, en, mouse)
  const { filter } = options.interaction.tooltip
  /** What the box at the mouse says over a part. */
  const box = (d: Bar) => {
    const items = mark.tooltip.items.map((item: (d: Bar) => Row) => item(d))
    return items.filter(filter).map((i: Row) => `${i.name}: ${i.value}`)
  }
  const each = (of: (d: Bar) => unknown) => p.data.map(of)
  return { options, mark, box, each }
}

test('all parts have one colour, and there is no legend', () => {
  for (const adds of [true, false]) {
    const { options, mark } = draw(piles(SALES, adds))
    assert.deepEqual([options.legend, mark.legend], [false, false])
    assert.deepEqual(options.scale.color.range, ['blue'])
    assert.equal(options.interaction.elementHighlight, false, 'and the rest stays')
  }
})

test('the box at the mouse names the part and the total, and only the total next to a column', () => {
  const mouse: { row?: number } = { row: 0 }
  const p = piles(SALES)
  const { box, mark } = draw(p, { mouse })
  assert.equal(mark.tooltip.title, 'category')
  assert.deepEqual(box(p.data[1]), ['2 March: 350 t', 'Total: 670 t'])
  assert.deepEqual(box(p.data[2]), ['1 March: 280 t'], 'one row is its own total')
  mouse.row = undefined
  assert.deepEqual(box(p.data[1]), ['Total: 670 t'])
  assert.deepEqual(box(p.data[2]), ['1 March: 280 t'])
  // Without a name for the parts, what was measured. And rates have no total anywhere.
  const plain = piles(LOSSES)
  assert.deepEqual(draw(plain, { mouse: { row: 0 } }).box(plain.data[0]), ['Sales: -120 t', 'Total: -380 t'])
  const shares = piles(SALES, false)
  assert.deepEqual(draw(shares).box(shares.data[1]), ['2 March: 350 t'])
})

test('parts say their numbers, and the outermost one the total', () => {
  const { mark, each } = draw(piles(SALES))
  const [parts, totals] = mark.labels
  assert.deepEqual(each(parts.text), [320, 350, ''])
  assert.deepEqual(each(totals.text), ['', 670, 280])
  // Who presses a total means no single row, unless there is only one.
  assert.deepEqual(each(totals.whole), [true, true, false])
  assert.deepEqual([parts.position, parts.transform, totals.transform], ['inside', ['theirs'], []])
  // A row of zero is no part, and so nothing is said twice.
  const { mark: other, each: all } = draw(piles([SALES[0], { ...SALES[1], sales: 0 }, SALES[2]]))
  assert.deepEqual(
    other.labels.map((l: any) => all(l.text)),
    [
      ['', '', ''],
      [320, '', 280],
    ],
  )
  const nothing = draw(piles([SALES[0], SALES[1]].map((r) => ({ ...r, sales: 0 }))))
  assert.deepEqual(nothing.each(nothing.mark.labels[1].text), [0, ''])
})

test('the paper shows between two parts, on the side away from zero', () => {
  const insets = (p: Piles, lying = false) => {
    const { mark, each } = draw(p, { lying })
    const sides = ['insetTop', 'insetRight', 'insetBottom', 'insetLeft']
    return Object.fromEntries(sides.filter((s) => mark.style[s]).map((s) => [s, each(mark.style[s])]))
  }
  assert.deepEqual(insets(piles(SALES)), { insetTop: [1.5, 0, 0], insetBottom: [0, 0, 0] })
  assert.deepEqual(insets(piles(SALES), true), { insetRight: [1.5, 0, 0], insetLeft: [0, 0, 0] })
  assert.deepEqual(insets(piles(LOSSES)), { insetTop: [0, 0, 0], insetBottom: [0, 1.5, 0] })
  // Beside a part that is hardly there, it would be wider than that part.
  const thin = [SALES[0], { ...SALES[1], sales: 2 }, { ...SALES[1], sales: 330 }]
  assert.deepEqual(insets(piles(thin)).insetTop, [0, 0, 0])
  const { mark } = draw(piles(SALES))
  assert.deepEqual([mark.style.radius, mark.style.minHeight], [3, 0], 'no part is longer than its number')
})

test('columns with very many rows are drawn as one piece, and the mouse still finds every row', () => {
  const month = ['River', 'Bay'].flatMap((store) =>
    Array.from({ length: 30 }, (_, i) => ({ store, day: `${i + 1} March`, sales: 10 + i })),
  )
  const p = piles([...month, { store: 'Hill', day: '1 March', sales: 100 }])
  const { mark, each } = draw(p)
  const seen = each(mark.style.fillOpacity).flatMap((opacity, i) => (opacity === 0 ? [] : [i]))
  assert.deepEqual(seen, [29, 59, 60], 'the last one of every column')
  assert.deepEqual(new Set(each(mark.style.zIndex).slice(0, 30)), new Set([0, -1]))
  assert.equal(mark.labels.length, 1, 'only totals')
  assert.deepEqual(each(mark.labels[0].text).filter(Boolean), [735, 735, 100])
  // It begins at zero. The others stay where the engine has put them.
  const [stack, whole] = mark.transform
  assert.equal(stack.type, 'stackY')
  const encode = { y: { value: p.data.map((_, i) => i + 1) }, y1: { value: p.data.map((_, i) => i), field: 'value' } }
  const [, { encode: after }] = whole.type()([], { data: p.data, encode })
  assert.deepEqual([after.y1.value[28], after.y1.value[29], after.y1.value[58], after.y1.value[59]], [28, 0, 58, 0])
  assert.deepEqual([after.y, after.y1.field], [encode.y, 'value'])
  // A single short column does not turn all others into one piece, and a larger chart has room for more parts.
  const uneven = piles([...SALES, { store: 'Hill', sales: 1 }, { store: 'Hill', sales: 2 }])
  assert.equal(draw(uneven).mark.labels.length, 2)
  const week = piles(month.slice(0, 7))
  assert.deepEqual([draw(week).mark.labels.length, draw(week, { lying: true }).mark.labels.length], [2, 2])
})
