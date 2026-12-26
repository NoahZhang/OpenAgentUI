import assert from 'node:assert/strict'
import { test } from 'node:test'
import { checkDocument, defineCatalog, runsBack } from '../src/index.ts'
import { harness } from './helpers.ts'

/**
 * A chart like the standard one: its columns lie in one place when they have the same name and the same group. A line may run
 * back. A pie has no groups, and a grid has a place for every name in every group.
 */
const catalog = defineCatalog({
  components: {
    Chart: {
      desc: 'a chart',
      props:
        "type: 'column' | 'bar' | 'line' | 'pie' | 'grid' | 'scatter'; data: any[]; x?: string; y?: string | string[]; group?: string; stack?: boolean; title?: string",
      children: 'none',
      distinct: [
        { rows: 'data', by: ['x'], also: 'group', value: 'y', when: { type: ['column', 'bar'] }, unless: 'stack' },
        { rows: 'data', by: ['x'], also: 'group', value: 'y', when: { type: ['line'] }, curve: true },
        { rows: 'data', by: ['x'], value: 'y', when: { type: ['pie'] } },
        { rows: 'data', by: ['x', 'group'], value: 'y', when: { type: ['grid'] } },
      ],
    },
    Button: { desc: 'a button', props: 'onClick: () => void', children: 'inline' },
  },
  sources: { Sales: { desc: 'sales', fields: { store: { type: 'string' }, sales: { type: 'number' } } } },
})
const SALES = [
  { store: 'River', day: 'Mon', sales: 320, cost: 90 },
  { store: 'River', day: 'Tue', sales: 350, cost: 80 },
  { store: 'Bay', day: 'Mon', sales: 280, cost: 70 },
]
const problems = async (props: string, data: unknown = SALES) =>
  (await checkDocument(`<Chart data={${JSON.stringify(data)}} ${props} />`, { catalog, read: async () => SALES }))
    .problems

test('rows that would be drawn in one place are a problem, and are drawn all the same', async () => {
  const source = `<Chart type="column" data={${JSON.stringify(SALES)}} x="store" y="sales" title="Per store" />`
  const { problems, store } = await checkDocument(source, { catalog, read: async () => [] })
  assert.deepEqual(problems, [
    '<Chart Per store> data has several rows with the same store ("River"). Add them up or average them first, or tell them apart with group',
  ])
  const [chart] = store.get('root')!.kids.map((id) => store.get(id)!)
  assert.deepEqual([chart.type, (chart.props.data as unknown[]).length], ['Chart', 3])
})

test('a group tells rows apart, unless there are several of one group as well', async () => {
  assert.deepEqual(await problems('type="bar" x="store" y="sales" group="day"'), [])
  assert.deepEqual(await problems('type="bar" x="store" y="sales" group="day"', [...SALES, SALES[2]]), [
    '<Chart> data has several rows with the same store and day ("Bay", "Mon"). Add them up or average them first',
  ])
})

test('some kinds of charts have no use for a group, and some cannot do without', async () => {
  const same = '<Chart> data has several rows with the same store ("River"). Add them up or average them first'
  assert.deepEqual(await problems('type="pie" x="store" y="sales"'), [same])
  assert.deepEqual(await problems('type="pie" x="store" y="sales" group="day"'), [same])
  assert.deepEqual(await problems('type="grid" x="store" y="sales"'), [], 'nobody knows what its groups will be')
  assert.deepEqual(await problems('type="grid" x="store" y="sales" group="day"'), [])
  assert.deepEqual(await problems('type="grid" x="store" y="sales" group="day"', [...SALES, SALES[2]]), [
    '<Chart> data has several rows with the same store and day ("Bay", "Mon"). Add them up or average them first',
  ])
})

test('only what is drawn in one place counts', async () => {
  assert.deepEqual(await problems('type="scatter" x="store" y="sales"'), [], 'other kinds of charts')
  assert.deepEqual(await problems('type="column" x="store" y="sales" stack'), [], 'one on top of the other')
  assert.deepEqual(await problems('type="column" x="day" y="sales"', SALES.slice(0, 2)), [], 'one row for each')
  assert.deepEqual(await problems('type="column" y="sales"'), [], 'nobody knows what x will be')
  // Some lists have a row for every number. Nothing is drawn where there is none.
  const apart = [
    { store: 'River', sales: 320 },
    { store: 'River', sales: null, cost: 90 },
    { store: 'River', sales: '', cost: '–' },
    null,
    'River',
  ]
  assert.deepEqual(await problems('type="column" x="store" y={["sales", "cost"]}', apart), [])
})

test('numbers that rise for a while and fall for a while run back, and repeated ones do not', () => {
  for (const curve of [
    [0, 1, 2, 1, 0],
    [-2, -1, 0, 1, 2, 2, 1, 0, -1, -2],
    [3, 2, 1, 2, 3],
    [0, 0.5, 1, 0.5, 0, -0.5, -1, -0.5, 0],
    ['0', '1', '2', '1', '0'],
  ])
    assert.ok(runsBack(curve), curve.join(' '))
  for (const rows of [
    [],
    [1],
    [1, 2, 3],
    [3, 2, 1],
    [1, 1, 2, 2, 3, 3], // two shops on each day
    [1, 2, 3, 1, 2, 3], // two shops, one after the other
    [1, 2, 1, 2],
    [2, 1, 2, 1, 2, 1],
    [1, 2, 4, 1, 2, 3, 4, 1, 3, 4],
    [5, 2, 7, 1, 6, 3, 2, 5], // in no order
    [0, 1, 2, 3, 2.5], // a last step back is no way
    ['2026-03-01', '2026-03-02', '2026-03-03', '2026-03-02', '2026-03-01'],
    ['Mon', 'Tue', 'Wed', 'Tue', 'Mon'],
    [undefined, null, 'x', {}],
  ])
    assert.ok(!runsBack(rows), rows.join(' '))
})

test('a line that runs back has other points there, and every group has a line of its own', async () => {
  const up = [0, 1, 2, 3].map((field) => ({ iron: 'soft', field, force: field ** 2 }))
  const down = [2, 1, 0].map((field) => ({ iron: 'soft', field, force: 9 - field }))
  const curve = [...up, ...down]
  assert.deepEqual(await problems('type="line" x="field" y="force"', curve), [])
  // Columns do not run anywhere.
  const column = '<Chart> data has several rows with the same field (2). Add them up or average them first'
  assert.deepEqual(await problems('type="column" x="field" y="force"', curve), [
    `${column}, or tell them apart with group`,
  ])
  // Next to such a line there may be one with several rows for each number, in whatever order they come.
  const twice = [
    '<Chart> data has several rows with the same field and iron (0, "hard"). Add them up or average them first',
  ]
  const hard = [0, 1, 2, 3].flatMap((field) =>
    [1, 2].map((time) => ({ iron: 'hard', field, time, force: field * time })),
  )
  const mixed = hard.flatMap((row, i) => [row, ...(curve[i] ? [curve[i]] : [])])
  const line = 'type="line" x="field" y="force"'
  for (const rows of [mixed, [...curve, ...hard], [...hard, ...curve]])
    assert.deepEqual(await problems(`${line} group="iron"`, rows), twice)
  assert.deepEqual(await problems(`${line} group="iron"`, [...curve, ...hard.filter((row) => row.time === 1)]), [])
  assert.deepEqual(await problems(line, hard), [
    '<Chart> data has several rows with the same field (0). Add them up or average them first, or tell them apart with group',
  ])
  // Several measures run along the same rows.
  assert.deepEqual(await problems('type="line" x="field" y={["force", "field"]}', curve), [])
})

test('several measures are looked at one by one, and a group would not help', async () => {
  const twice = [
    { store: 'River', sales: 320, cost: 90 },
    { store: 'River', cost: 80 },
  ]
  const same = '<Chart> data has several rows with the same store ("River"). Add them up or average them first'
  assert.deepEqual(await problems('type="column" x="store" y={["sales", "cost"]}', twice), [same])
  // Not even where there is one: every measure is a group already.
  assert.deepEqual(await problems('type="column" x="store" y={["sales", "cost"]} group="day"'), [same])
  assert.deepEqual(await problems('type="column" x="store" y={["sales"]} group="day"'), [])
})

test('names and numbers are read the way that a chart writes them', async () => {
  const years = [
    { year: 2024, sales: '320' },
    { year: '2024', sales: 350 },
  ]
  const [problem] = await problems('type="column" x="year" y="sales"', years)
  assert.match(problem, /same year \("2024"\)/)
  // A field that is not there has the same name in every row, which is none.
  assert.match((await problems('type="column" x="shop" y="sales"'))[0], /same shop \(undefined\)/)
})

test('the problem comes and goes with the rows, and its words do not depend on how many there are', () => {
  const h = harness({ catalog, data: false })
  h.run(`<script>
const rows = useData('Sales')
const [days, setDays] = useState(1)
</script>

<Button onClick={() => setDays(days + 1)}>one more day</Button>

<Chart type="column" data={rows.slice(0, days)} x="store" y="sales" />`)
  const found = () => h.diagnostics.map((d) => [d.level, d.code, d.message])
  assert.deepEqual(found(), [], 'nothing has arrived yet')
  h.runtime.setData(h.needs[0].key, { value: [SALES[0], SALES[1], { ...SALES[1], day: 'Wed' }] })
  h.runtime.flush()
  assert.deepEqual(found(), [])
  h.fire('Button', 'onClick')
  const two = found()
  assert.deepEqual(
    two.map(([level, code]) => [level, code]),
    [['error', 'repeated']],
  )
  h.fire('Button', 'onClick')
  assert.deepEqual(found(), two)
})

test('nobody is blamed while something else about the chart is still on its way', () => {
  const list = JSON.stringify(SALES)
  for (const more of ['group={rows[0].by}', '{...rows[0].more}']) {
    const h = harness({ catalog, data: false })
    h.run(`<script>
const rows = useData('Sales')
</script>

<Chart type="column" data={${list}} x="store" y="sales" ${more} />`)
    const found = () => h.diagnostics.filter((d) => d.code === 'repeated').length
    assert.equal(found(), 0, more)
    h.runtime.setData(h.needs[0].key, { value: [{ by: 'day', more: { group: 'day' } }] })
    h.runtime.flush()
    assert.equal(found(), 0, more)
    h.runtime.setData(h.needs[0].key, { value: [{ by: 'store', more: { group: 'store' } }] })
    h.runtime.flush()
    assert.equal(found(), 1, more)
  }
})
