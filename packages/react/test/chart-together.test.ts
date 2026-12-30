import assert from 'node:assert/strict'
import { test } from 'node:test'
import { addsUp, digitsIn, type Item, makeOneWhole, sayHow, sayHowAround, together } from '../src/chart-together.ts'
import { componentWords } from '../src/words/index.ts'

type Row = Record<string, unknown>
type Slice = Item & { category: string }

const SALES = [
  { store: 'River', day: '1 March', sales: 320 },
  { store: 'Bay', day: '1 March', sales: 280 },
  { store: 'River', day: '2 March', sales: 350 },
]

/** The way the chart hands its rows over. */
const slices = (rows: Row[], adds = true, x = 'store', y = 'sales') =>
  together(
    rows.map((r, $row): Slice => ({ category: String(r[x]), value: r[y] as number, $row })),
    rows,
    (d) => d.category,
    [{ field: y, adds }],
  )

test('rates, shares and averages make no total', () => {
  for (const unit of ['%', '‰', '°C', '元/杯', 'km/h', '倍', '岁', '分', '星', 'points', 'yen per cup', 'dB', 'bpm'])
    assert.ok(!addsUp(unit, ['value']), unit)
  for (const unit of ['mmHg', 'kPa', 'hPa', 'V', 'mV', 'Hz', 'GHz']) assert.ok(!addsUp(unit, ['value']), unit)
  for (const unit of [
    '元',
    't',
    '万人',
    '分钟',
    '卫星',
    'people',
    'persons',
    'loyalty points',
    'kWh',
    'VIP',
    undefined,
  ])
    assert.ok(addsUp(unit, ['value']), unit)
  for (const name of [
    ...[
      '客单价',
      '成交价',
      '房价（万元）',
      '价格',
      '入住率',
      '人均消费',
      '中位数',
      '百分比',
      '占比',
      '同比增长',
      '男女比',
    ],
    ...['涨跌幅', '风速', '最高气温', '温度(℃)', '满意度', '完成进度', '年龄', '城市排名'],
    ...['得分', '服务打分', '考试总分', '分数', '数学成绩'],
    ...['收缩压', '压力', '水位（米）', '体重', '身高', '海拔', '血糖', '血氧', '网络延迟', '时延', '响应时间'],
    ...['bloodPressure', 'voltage', 'water_depth', 'altitude', 'elevation', 'Height', 'glucose', 'bodyWeight'],
    'response_time',
    ...['avgPrice', 'unit_price', 'growth_rate', 'Share of sales', 'temp', 'roomOccupancy', 'AQI', 'CTR', 'Age'],
  ])
    assert.ok(!addsUp(undefined, ['value', name]), name)
  // Only whole words count, and only where they say what the number is.
  for (const name of [
    ...['销售额', '客流', '总价', '评价', '评价数', '降价次数', '价值', '活跃用户', '季度收入', '信用额度', '总长度'],
    ...['温室气体', '高温天数', '温度计销量', '对比组人数', '高速公路里程', '会员积分', '学分数', '打分人数'],
    ...['岗位', '车位', '压力测试次数', '体重秤销量', '血糖仪', '延迟订单', '重量', 'weight', 'pressured'],
    '响应时间超过一秒的次数',
    ...['sales', 'cost', 'totalPrice', 'total_price', 'Shared bikes', 'separate', 'attempts', 'usage', 'graph'],
  ])
    assert.ok(addsUp('', [name]), name)
})

test('rows with one place are one item, and all others stay as they are', () => {
  const { items, made, how } = slices(SALES)
  assert.equal(how, 'sum')
  assert.deepEqual(items, [
    { category: 'River', value: 670, $row: 3, how: 'sum', of: 2 },
    { category: 'Bay', value: 280, $row: 1 },
  ])
  // A press on it picks what both rows say, with the number that people see. Which day would be a guess.
  assert.deepEqual(made, [{ store: 'River', sales: 670 }])
  assert.deepEqual([...SALES, ...made][items[0].$row], made[0])

  const single = slices(SALES.slice(0, 2))
  assert.deepEqual([single.items.map((d) => d.$row), single.made, single.how], [[0, 1], [], undefined])
  assert.deepEqual(slices([]).items, [])
})

test('a place with several measures has one row for all of them', () => {
  const rows = [
    { area: 'East', day: 'Mon', sold: 10, share: 40 },
    { area: 'West', day: 'Mon', sold: 30, share: null },
    { area: 'North', day: 'Mon', sold: 5, share: null },
    { area: 'East', day: 'Tue', sold: 20, share: null },
    { area: 'West', day: 'Tue', sold: null, share: 60 },
    { area: 'North', day: 'Tue', sold: 6, share: null },
  ]
  const items = rows.flatMap((r, $row) =>
    [r.sold, r.share].map((value, measure) => ({ category: r.area, value: value ?? Number.NaN, measure, $row })),
  )
  const { items: drawn, made } = together(
    items.filter((d) => Number.isFinite(d.value)),
    rows,
    (d) => d.category,
    [
      { field: 'sold', adds: true },
      { field: 'share', adds: false },
    ],
  )
  // Only Monday has a share in the east. But the press on it picks what is drawn there, and that is the sum of both days.
  // The west has one number of each kind. These stay where they are, because colours are given out in this order.
  assert.deepEqual(drawn, [
    { category: 'East', value: 30, measure: 0, $row: 6, how: 'sum', of: 2 },
    { category: 'East', value: 40, measure: 1, $row: 6 },
    { category: 'West', value: 30, measure: 0, $row: 1 },
    { category: 'North', value: 11, measure: 0, $row: 7, how: 'sum', of: 2 },
    { category: 'West', value: 60, measure: 1, $row: 4 },
  ])
  // Nobody has written down a share for the north. That does not make it 0.
  assert.deepEqual(made, [
    { area: 'East', sold: 30, share: 40 },
    { area: 'North', sold: 11, share: null },
  ])
})

test('what makes no total is averaged, and written the usual way', () => {
  const rates = (...values: number[]) =>
    slices(
      values.map((sales) => ({ store: 'River', sales })),
      false,
    )
  const { items, made } = rates(80, 90, 85.1)
  assert.deepEqual(items, [{ category: 'River', value: 85.03, $row: 3, how: 'mean', of: 3 }])
  assert.deepEqual(made, [{ store: 'River', sales: 85.03 }])
  assert.equal(rates(0.001, 0.002).items[0].value, 0.0015)
  assert.equal(rates(1200, 1301).items[0].value, 1251)
  assert.equal(slices([0.1, 0.2].map((sales) => ({ store: 'River', sales }))).items[0].value, 0.3)
})

test('averages have no more digits than there is room for', () => {
  const digits = (value: number, how?: 'mean') => digitsIn({ value, how })
  assert.deepEqual(
    [72.33, 4.33, 0.48, 0.0015, 1234, 15, 0].map((v) => digits(v, 'mean')),
    [1, 1, 2, 4, 0, 0, 0],
  )
  assert.deepEqual([digits(72.33), digits(0.5)], [2, 1])
})

test('what the rows have in common is compared the way that people read it', () => {
  const { made } = slices([
    { store: 2024, sales: 1, where: { city: 'A' }, by: { id: 1 }, tags: ['x'], note: null },
    { store: '2024', sales: 2, where: { city: 'A' }, by: { id: 2 }, tags: ['y'], note: null, more: 1 },
  ])
  assert.deepEqual(made, [{ store: 2024, sales: 3, where: { city: 'A' }, note: null }])
})

test('shares are parts of one whole, unless they are more than that', () => {
  const shares = (...of: [string, number][]) => of.map(([category, value], $row): Slice => ({ category, value, $row }))
  assert.ok(makeOneWhole(shares(['farms', 12], ['farms', 8], ['shops', 80]), '%'))
  assert.ok(makeOneWhole(shares(['farms', 33.4], ['shops', 33.4], ['trade', 33.4]), '%'), 'rounded')
  const years = shares(['farms', 40], ['shops', 60], ['farms', 38], ['shops', 62])
  assert.ok(!makeOneWhole(years, '%'))
  assert.ok(makeOneWhole(years, 'yuan'))
  assert.ok(makeOneWhole(years))
  // Trade is a tenth of both years together, but its only row says 20%.
  assert.ok(makeOneWhole(shares(['farms', 40], ['shops', 60], ['farms', 38], ['shops', 42], ['trade', 20]), '%'))
})

test('the box at the mouse says how many rows a number is about', () => {
  const lines = (options: any, d: object) => options.tooltip.items.map((item: any) => item(d))
  const box = () => ({
    items: [
      (d: any) => ({ name: d.category, value: d.value }),
      (d: any) => ({ name: 'Rate', value: d.rate }),
      { channel: 'y' },
    ].slice(0, 2),
  })
  const [several, one] = slices(SALES).items
  for (const [language, said] of [
    ['en', 'River · Total of 2 rows'],
    ['zh-CN', 'River · 2 行合计'],
  ]) {
    // A single mark holds its own box, and a view has marks in `children`. Some have none.
    const single: any = { tooltip: box() }
    const view: any = { children: [{ tooltip: box() }, { tooltip: false }, { tooltip: { items: [{ channel: 'y' }] } }] }
    for (const options of [single, view]) sayHow(options, componentWords(language).together)
    for (const mark of [single, view.children[0]]) {
      assert.deepEqual(lines(mark, { ...several, rate: '40%' }), [
        { name: said, value: 670 },
        { name: 'Rate', value: '40%' },
      ])
      assert.deepEqual(lines(mark, one)[0], { name: 'Bay', value: 280 })
      assert.ok(!('title' in mark.tooltip), 'the library knows a title')
    }
    assert.deepEqual(view.children.slice(1), [{ tooltip: false }, { tooltip: { items: [{ channel: 'y' }] } }])
  }
  // Where the number has no name of its own, that is its name.
  const cell: any = { tooltip: { items: [() => ({ name: '', value: 1 })] } }
  sayHow(cell, componentWords('zh-CN').together)
  assert.equal(lines(cell, { how: 'mean', of: 7 })[0].name, '7 行平均')
})

test('beside lines, the box is about one day, and its title says how many rows are in it, or each line does', () => {
  const say = componentWords('zh-CN').together
  const point = (time: string, group: string, of?: number, how: 'sum' | 'mean' = 'sum') => ({
    time,
    group,
    value: 7,
    $row: 0,
    ...(of ? { how, of } : {}),
  })
  const data = [
    ...[point('周一', '拿铁', 2), point('周一', '手冲', 2)],
    ...[point('周二', '拿铁', 2), point('周二', '手冲', 3)],
    ...[point('周三', '拿铁', 2), point('周三', '手冲')],
    ...[point('周四', '拿铁'), point('周四', '手冲')],
    ...[point('周五', '拿铁', 2), point('周五', '手冲', 2, 'mean')],
    point('周六', '拿铁', 4),
  ]
  const line: any = { tooltip: { items: [(d: any) => ({ name: d.group, value: d.value })] } }
  const options = { children: [{ tooltip: false }, line] }
  sayHow(options, say, data)
  const box = (day: string) => {
    const all = data.filter((d) => d.time === day)
    // The library asks for the title of every point, and leaves out those that it has already.
    const titles = new Set(all.map((d) => line.tooltip.title(d)))
    return [...titles, ...all.map((d) => line.tooltip.items[0](d).name)]
  }
  assert.deepEqual(box('周一'), ['周一 · 2 行合计', '拿铁', '手冲'])
  assert.deepEqual(box('周二'), ['周二', '拿铁 · 2 行合计', '手冲 · 3 行合计'])
  assert.deepEqual(box('周三'), ['周三', '拿铁 · 2 行合计', '手冲'])
  assert.deepEqual(box('周四'), ['周四', '拿铁', '手冲'])
  assert.deepEqual(box('周五'), ['周五', '拿铁 · 2 行合计', '手冲 · 2 行平均'])
  assert.deepEqual(box('周六'), ['周六 · 4 行合计', '拿铁'])
  assert.deepEqual(options.children[0], { tooltip: false })
})

test('around a radar, the title of the box says so, or each corner does', () => {
  const say = componentWords('en').together
  const items = [
    ...['Food', 'Price'].map((name) => ({ name, group: 'Ann', value: 7, $row: 9, how: 'mean', of: 3 }) as const),
    { name: 'Food', group: 'Bob', value: 6, $row: 9, how: 'mean', of: 2 } as const,
    { name: 'Price', group: 'Bob', value: 8, $row: 1 },
    { name: 'Food', group: 'Cem', value: 5, $row: 2 },
  ]
  /** What the library makes of them: a line has all of its corners in one, also those that are not in the data. */
  const line = (group: string) =>
    Object.fromEntries([['#Price', 4], ...items.flatMap((d) => (d.group === group ? [[`#${d.name}`, d.value]] : []))])
  const box = (options: any, group: string) => {
    const { tooltip, interaction } = options.children?.[0] ?? options
    const d = { ...line(group), group }
    const lines = tooltip.items.map((each: any) => each(d)).filter(interaction.tooltip.filter)
    // It knows its corner, whatever else the name says.
    for (const l of lines) assert.equal(l.name.split(' · ')[0], l.about)
    return [tooltip.title(d), ...lines.map((l: any) => `${l.name}: ${l.value}`)]
  }
  const mark = () => ({
    type: 'line',
    encode: { position: ['#Food', '#Price'], color: 'group' },
    interaction: { tooltip: { series: false }, elementHighlightByColor: true },
  })
  for (const options of [mark(), { children: [mark()] }] as any[]) {
    sayHowAround(options, items, say)
    assert.deepEqual(box(options, 'Ann'), ['Ann · Average of 3 rows', 'Food: 7', 'Price: 7'])
    assert.deepEqual(box(options, 'Bob'), ['Bob', 'Food · Average of 2 rows: 6', 'Price: 8'])
    // Nothing is said about a corner that a group lacks.
    assert.deepEqual(box(options, 'Cem'), ['Cem', 'Food: 5'])
    const { interaction } = options.children?.[0] ?? options
    assert.deepEqual([interaction.tooltip.series, interaction.elementHighlightByColor], [false, true])
  }
  // A single line has no name.
  const single: any = mark()
  const one = [{ name: 'Food', value: 7, $row: 3, how: 'sum', of: 3 } as const]
  sayHowAround(single, one, componentWords('zh-CN').together)
  assert.equal(single.tooltip.title({ '#Food': 7, group: '' }), '3 行合计')
})
