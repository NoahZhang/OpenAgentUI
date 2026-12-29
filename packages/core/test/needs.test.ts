import assert from 'node:assert/strict'
import { test } from 'node:test'
import { checkDocument, defineCatalog } from '../src/index.ts'
import { harness } from './helpers.ts'

/** Columns have names below them and numbers beside them. In a grid, y may also be names. Flows have their fields fixed. */
const catalog = defineCatalog({
  components: {
    Chart: {
      desc: 'a chart',
      props: "type?: 'column' | 'grid' | 'flow'; data: any[]; x?: string; y?: string | string[]; group?: string",
      children: 'none',
      distinct: [{ rows: 'data', by: ['x'], also: 'group', value: 'y', when: { type: ['column'] } }],
      needs: [
        { rows: 'data', names: ['x', 'group'], numbers: ['y'], when: { type: ['column'] } },
        { rows: 'data', names: ['x', 'y', 'group'], either: ['y', 'group'], when: { type: ['grid'] } },
        { rows: 'data', names: ['source', 'target'], numbers: ['value'], fixed: true, when: { type: ['flow'] } },
      ],
    },
    Button: { desc: 'a button', props: 'onClick: () => void', children: 'inline' },
  },
  sources: {
    Sales: { desc: 'sales', fields: { store: { type: 'string' }, day: { type: 'string' }, sales: { type: 'number' } } },
  },
})
const SALES = [
  { store: 'River', day: 'Mon', sales: 320 },
  { store: 'Bay', day: 'Tue', sales: 280 },
]
type Rows = readonly unknown[]
const problems = async (props: string, data: Rows = SALES, type = 'column') =>
  (
    await checkDocument(`<Chart type="${type}" data={${JSON.stringify(data)}} ${props} />`, {
      catalog,
      read: async () => [],
    })
  ).problems

/** The same with rows of the source, and with all that is said about them. */
function said(source: string, rows: Rows): [string, string][] {
  const h = harness({ catalog, data: false })
  h.run(`<script>\nconst rows = useData('Sales')\n</script>\n\n${source}`)
  h.runtime.setData(h.needs[0].key, { value: JSON.parse(JSON.stringify(rows)) })
  h.runtime.flush()
  return h.diagnostics.map((d) => [d.level, d.message])
}

test('a field that no row has is a problem, which names those that are there', async () => {
  const { problems: found, store } = await checkDocument(
    `<Chart type="column" data={${JSON.stringify(SALES)}} x="store" y="slaes" />`,
    { catalog, read: async () => [] },
  )
  assert.deepEqual(found, ['<Chart> y names "slaes", which is not in data. Its fields are store, day, sales'])
  const [chart] = store.get('root')!.kids.map((id) => store.get(id)!)
  assert.deepEqual([chart.type, chart.props.data], ['Chart', SALES], 'the component gets its rows all the same')
  // All rows are the same in a field that none of them has. That is not what is wrong with them.
  assert.deepEqual(await problems('x="sotre" y="sales"'), [
    '<Chart> x names "sotre", which is not in data. Its fields are store, day, sales',
  ])
  assert.equal((await problems('x="sotre" y="slaes" group="dya"')).length, 3)
  assert.deepEqual(await problems('x="store" y="sales" group="day"'), [])
  assert.deepEqual(await problems('x="store" y="sales" group=""'), [], 'no group')
  assert.match((await problems('x="constructor" y="sales"'))[0], /"constructor", which is not in data/)
})

test('only the first of many fields are listed', async () => {
  const wide = [Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`day${i + 1}`, i]))]
  const [found] = await problems('y="day"', wide)
  assert.match(found, /Its fields are day1, day2, .*, day12 and more$/)
  assert.match((await problems('y="day"', [{}]))[0], /is not in data\. Its rows are empty$/)
})

test('numbers have to be numbers, at least in one row', async () => {
  const sold = (...sales: unknown[]) => sales.map((s, i) => ({ store: `Shop ${i}`, sales: s }))
  assert.deepEqual(await problems('x="store" y="sales"', sold('320 cups', '280 cups')), [
    '<Chart> y names "sales", which has no numbers in data, but values like "320 cups". Turn them into numbers first, or name another field',
  ])
  assert.match((await problems('x="store" y="sales"', sold(null, '1,280')))[0], /values like "1,280"/)
  assert.match((await problems('x="sales" y="store"', sold(320)))[0], /y names "store", which has no numbers in data/)
  assert.deepEqual(await problems('x="store" y="sales"', sold('320', '')), [], 'a number that is written as text')
  assert.deepEqual(await problems('x="store" y="sales"', sold(null, 'none', 0)), [])
  assert.deepEqual(await problems('x="store" y="sales"', sold(null, '')), [
    '<Chart> y names "sales", which is empty in every row of data',
  ])
})

test('rows have to have fields', async () => {
  assert.deepEqual(await problems('x="store" y="sales"', [3, 5, 8]), [
    '<Chart> data needs rows with fields, not [3,5,8]',
  ])
  assert.deepEqual(await problems('x="store" y="sales"', []), [], 'there may be nothing today')
  assert.deepEqual(await problems('x="store" y="sales"', [null, ...SALES]), [])
})

test('what a source leaves empty is nobody’s mistake', () => {
  const chart = '<Chart type="column" data={rows} x="store" y="sales" />'
  const empty = '<Chart> y names "sales", which is empty in every row of data'
  const without = (sales?: null) => SALES.map((row) => ({ ...row, sales }))
  assert.deepEqual(said(chart, without(null)), [['warn', empty]])
  assert.deepEqual(said(chart, without()), [['warn', empty]], 'left out altogether')
  assert.deepEqual(said(chart, SALES), [])
  // A field that the source does not have is one, and so is one that was lost on the way.
  const wrong = said('<Chart type="column" data={rows} x="store" y="slaes" />', without(null))
  assert.deepEqual(wrong, [
    ['error', '<Chart> y names "slaes", which is not in data. Its fields are store, day, sales'],
  ])
  const lost = said(
    '<Chart type="column" data={rows.map((r) => ({ store: r.store, n: r.slaes }))} x="store" y="sales" />',
    SALES,
  )
  assert.deepEqual(lost, [['error', '<Chart> y names "sales", which is not in data. Its fields are store']])
})

test('of several names that were worked out, one may have no row', () => {
  const byDay = `rows.map((r) => ({ day: r.day, [r.store]: r.sales }))`
  const chart = (y: string) => said(`<Chart type="column" data={${byDay}} x="day" y={${y}} />`, SALES)
  const missing = '<Chart> y names "Hill", which is not in data. Its fields are day, River, Bay'
  assert.deepEqual(chart("[...rows.map((r) => r.store), 'Hill']"), [['warn', missing]])
  assert.deepEqual(chart("['River', 'Hill']"), [['error', missing]], 'the model has seen that there is no such field')
  assert.deepEqual(chart("['Hill'].concat([])"), [['error', missing]], 'nothing is left to draw')
})

test('where one of several props has the numbers, the others may be names', async () => {
  const grid = (props: string, data?: Rows) => problems(props, data, 'grid')
  assert.deepEqual(await grid('x="day" group="store" y="sales"'), [])
  assert.deepEqual(await grid('x="day" group="sales" y="store"'), [])
  assert.deepEqual(await grid('x="day" y="store"'), [], 'the numbers can only be the sales')
  const cups = SALES.map((row) => ({ ...row, sales: `${row.sales} cups` }))
  const text = '<Chart> y names "sales", which has no numbers in data, but values like "320 cups"'
  for (const props of ['x="day" group="store" y="sales"', 'x="day" y="sales"']) {
    const found = await grid(props, cups)
    assert.equal(found.length, 1, props)
    assert.ok(found[0].startsWith(text), found[0])
  }
  // The rows are the stores already, so other numbers do not take the place of those that were meant.
  const more = cups.map((row, i) => ({ ...row, cost: i }))
  assert.equal((await grid('x="day" group="store" y="sales"', more)).length, 1)
  assert.deepEqual(await grid('x="day" y="sales"', more), [])
  // One that is not there is only named once.
  assert.deepEqual(await grid('x="day" group="store" y="slaes"'), [
    '<Chart> y names "slaes", which is not in data. Its fields are store, day, sales',
  ])
})

test('some rows have the same fields always, and no prop names them', async () => {
  const flow = (data: Rows) => problems('', data, 'flow')
  assert.deepEqual(await flow([{ source: 'Farm', target: 'Mill', value: 3 }]), [])
  assert.deepEqual(await flow([{ from: 'Farm', to: 'Mill', value: 3 }]), [
    '<Chart> needs "source", which is not in data. Its fields are from, to, value',
    '<Chart> needs "target", which is not in data. Its fields are from, to, value',
  ])
  assert.deepEqual(await flow([{ source: 'Farm', target: 'Mill', value: '3 tons' }]), [
    '<Chart> needs "value", which has no numbers in data, but values like "3 tons". Turn them into numbers first',
  ])
})

test('nobody has to name the numbers, as long as there are some', async () => {
  assert.deepEqual(await problems('x="store"'), [])
  assert.deepEqual(await problems('', SALES, 'grid'), [])
  const names = SALES.map(({ store, day }) => ({ store, day }))
  const none = '<Chart> finds no numbers in data. Its fields are store, day'
  assert.deepEqual([await problems('x="store"', names), await problems('', names, 'grid')], [[none], [none]])
  assert.deepEqual(
    await problems('x="year"', [{ year: 2026, store: 'Bay' }]),
    ['<Chart> finds no numbers in data. Its fields are year, store'],
    'the names below are numbers as well, but not those that are wanted',
  )
  const empty = SALES.map((row) => ({ ...row, sales: null }))
  assert.deepEqual(said('<Chart type="column" data={rows} x="store" />', empty), [
    ['warn', '<Chart> finds no numbers in data. Its fields are store, day, sales'],
  ])
})

test('nothing is said before everything is there, and nothing any more when it is right', () => {
  const h = harness({ catalog, data: false })
  h.run(`<script>
const rows = useData('Sales')
const [field, setField] = useState('slaes')
</script>

<Button onClick={() => setField('sales')}>the right one</Button>

<Chart type="column" data={${JSON.stringify(SALES)}} x="store" y={field} group={rows[0].by} />`)
  const found = () => h.diagnostics.map((d) => [d.level, d.code])
  assert.deepEqual(found(), [])
  h.runtime.setData(h.needs[0].key, { value: [{ by: 'day' }] })
  h.runtime.flush()
  assert.deepEqual(found(), [['error', 'missing-field']])
  h.fire('Button', 'onClick')
  assert.deepEqual(found(), [])
})
