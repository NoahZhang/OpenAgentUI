import assert from 'node:assert/strict'
import { test } from 'node:test'
import { compile, defineCatalog, UiSession } from '../src/index.ts'
import { DOCS } from './docs.ts'
import { catalog, DISTRICTS, harness } from './helpers.ts'

test('moving a slider only sends what depends on it', () => {
  const h = harness()
  h.run(DOCS.dashboard)
  h.ui.length = 0
  h.fire('Slider', 'onChange', [8])
  assert.equal(h.ui.length, 1)
  const ops = h.ui[0]
  assert.ok(
    ops.every((op) => op.op === 'set'),
    'nothing is created, moved or removed',
  )
  assert.equal(ops.length, 3, 'the slider and the two numbers in the sentence')
  assert.match(h.store.text(), /如果增速是 8%，明年是 3321 亿元。/)
})

test('every number knows where it came from', () => {
  const h = harness()
  h.run(`<script>
const rows = useData('District')
const total = rows.reduce((s, r) => s + r.gdp, 0)
const [rate, setRate] = useState(5)
const next = total * (1 + rate / 100)
</script>
<Stat label="原样" value={rows[0].gdp} />
<Stat label="合计" value={total} />
<Stat label="推算" value={next} />
<Stat label="输入" value={rate} />
<Stat label="手写" value={3595} />
{rows.map(r => <Stat key={r.name} label={r.name} value={r.gdp.toFixed(1)} />)}`)
  const origins = [0, 1, 2, 3, 4, 5].map((i) => (h.find('Stat', i).props.$meta as any)?.value)
  assert.deepEqual(
    origins.map((m) => m.origin),
    ['data', 'derived', 'estimate', 'input', 'literal', 'data'],
  )
  for (const i of [0, 1, 2, 5]) assert.deepEqual(origins[i].from, ['District?{}'])
  assert.equal(origins[3].from, undefined)
})

test('a list says where it is from: data as it is, and one the model wrote when it has numbers in it', () => {
  const h = harness()
  h.run(`<script>
const rows = useData('District')
</script>

<Chart type="bar" data={rows} />
<Chart type="bar" data={[{ name: '临港区', gdp: 5200 }]} />
<Chart type="bar" data={[{ name: '临港区' }]} />
`)
  const origins = [0, 1, 2].map((i) => (h.find('Chart', i).props.$meta as any)?.data)
  assert.deepEqual(origins, [{ origin: 'data', from: ['District?{}'] }, { origin: 'literal' }, undefined])
})

test('numbers added up in a loop still know where they came from', () => {
  const ways: Record<string, string> = {
    'a loop that fills objects in a list': `const groups = []
for (const r of rows) {
  let g = groups.find(x => x.name === r.name)
  if (!g) {
    g = { name: r.name, sum: 0 }
    groups.push(g)
  }
  g.sum += r.gdp
}
const value = groups[0].sum`,
    'a running total': `let value = 0
for (const r of rows) value += r.gdp`,
    'an object used as a table': `const by = {}
rows.forEach(r => { by[r.name] = (by[r.name] || 0) + r.gdp })
const value = Object.values(by)[0]`,
    'a map': `const by = new Map()
for (const r of rows) by.set(r.name, (by.get(r.name) ?? 0) + r.gdp)
const value = [...by.values()].reduce((a, b) => a + b, 0)`,
    grouping: `const by = Object.groupBy(rows, r => r.name)
const value = Object.values(by)[0].reduce((s, r) => s + r.gdp, 0)`,
    'a loop with an index': `const list = []
for (let i = 0; i < rows.length; i++) list.push(rows[i].gdp * 2)
const value = list[0]`,
  }
  for (const [name, script] of Object.entries(ways)) {
    const h = harness()
    h.run(`<script>
const rows = useData('District')
${script}
</script>

<Stat label="x" value={value} />
`)
    assert.deepEqual(h.diagnostics, [], name)
    const node = h.find('Stat')
    assert.ok(node.props.value > 0, name)
    assert.deepEqual((node.props.$meta as any).value, { origin: 'derived', from: ['District?{}'] }, name)
  }
})

test('an empty container that never met data has no origin to show', () => {
  const h = harness()
  h.run(`<script>
const rows = useData('District')
const mine = { a: 1 }
mine.b = 2
const names = [...new Set(rows.map(r => r.name[0]))]
</script>

<Stat label="x" value={mine.a + mine.b} />
<Stat label="y" value={names.length} />
`)
  assert.equal((h.find('Stat', 0).props.$meta as any).value.origin, 'literal')
  assert.deepEqual((h.find('Stat', 1).props.$meta as any).value, { origin: 'derived', from: ['District?{}'] })
  assert.equal(h.find('Stat', 1).props.value, 3)
})

test("picking a field with the user's choice is still plain data", () => {
  const h = harness()
  h.run(`<script>
const rows = useData('District')
const [field, setField] = useState('gdp')
</script>
<Stat label="甲" value={rows[0][field]} /><Stat label="乙" value={field === 'gdp' ? rows[1].gdp : rows[1].growth} />`)
  assert.equal((h.find('Stat', 0).props.$meta as any).value.origin, 'data')
  assert.equal((h.find('Stat', 1).props.$meta as any).value.origin, 'data')
})

test('missing data shows as pending, then fills in; failed data shows the reason', () => {
  const h = harness({ data: false })
  h.run(DOCS.dashboard)
  assert.equal(h.needs.length, 1, 'the same request is made once')
  assert.deepEqual(h.find('Stat').props.$pending, ['value'])
  assert.deepEqual(h.find('Chart').props.$pending, ['data'])
  assert.ok(h.find('#hole'))
  h.runtime.setData(h.needs[0].key, { value: [{ name: '甲', gdp: 10, growth: 6 }] })
  h.runtime.flush()
  assert.equal(h.find('Stat').props.value, 10)
  assert.equal(h.find('#hole'), undefined)
  h.runtime.setData(h.needs[0].key, { error: '连接断开' })
  h.runtime.flush()
  assert.equal(h.find('Stat').props.$error, '连接断开')
})

test('a missing row shows a dash instead of crashing', () => {
  const h = harness()
  h.run(`<script>
const rows = useData('District')
const one = rows.find(r => r.name === '不存在')
</script>
<Stat label="甲" value={one.gdp} />{one.gdp * 2}|{one.name}|{\`\${one.gdp} 亿\`}|{(one.gdp / 3).toFixed(1)}`)
  assert.equal(h.store.text(), '—||— 亿|—')
  assert.equal(h.diagnostics.filter((d) => d.level === 'error').length, 0)
})

test('actions only leave the sandbox from a handler, and only registered ones', () => {
  const h = harness()
  h.run(
    `<Button onClick={() => dispatch('focus', { name: '东湾区' })}>看</Button><Button onClick={() => dispatch('deleteAll')}>删</Button>`,
  )
  h.fire('Button', 'onClick')
  h.fire('Button', 'onClick', [], 1)
  assert.deepEqual(h.actions, [{ name: 'focus', params: { name: '东湾区' } }])
  assert.match(h.diagnostics.map((d) => d.message).join(), /no action called "deleteAll"/)

  const bad = harness()
  bad.run(`{dispatch('focus', { name: '甲' })}`)
  assert.deepEqual(bad.actions, [])
})

test('an action that does not come with what it declares never reaches the app, and that is reported', () => {
  const shop = defineCatalog({
    components: { Button: { desc: 'a button', props: 'onClick: () => void', children: 'inline' } },
    actions: {
      order: { desc: 'order a book', params: 'title: string; copies: number' },
      reset: { desc: 'start over' },
    },
  })
  const click = (code: string) => {
    const h = harness({ catalog: shop })
    h.run(
      `<script>\nconst [n, setN] = useState(1)\n</script>\n\n<Button onClick={() => { setN(2); ${code} }}>go</Button> {n}`,
    )
    h.fire('Button', 'onClick')
    assert.match(h.store.text(), /2$/, 'the rest of the handler counts')
    return { actions: h.actions, problems: h.diagnostics.map((d) => `${d.level} ${d.code}: ${d.message}`) }
  }
  for (const [code, why] of [
    [`dispatch('order', { title: ['not', 'text'], copies: 'many', secret: true })`, 'unknown parameter "secret"'],
    [`dispatch('order', { title: 'A', copies: 'many' })`, 'parameter "copies" has the wrong type'],
    [`dispatch('order', { title: 'A', copies: 0 / 0 })`, 'missing parameter "copies"'],
    [`dispatch('order')`, 'missing parameter "title"'],
    [`dispatch('order', 42)`, 'parameters must be an object'],
    [`dispatch('reset', { all: true })`, 'unknown parameter "all"'],
  ])
    assert.deepEqual(click(code), {
      actions: [],
      problems: [`error handler: dispatch('${code.includes('reset') ? 'reset' : 'order'}'): ${why}`],
    })
  // What only has another type is converted, as it is for a prop.
  assert.deepEqual(click(`dispatch('order', { title: 7, copies: '3' }); dispatch('reset')`), {
    actions: [
      { name: 'order', params: { title: '7', copies: 3 } },
      { name: 'reset', params: {} },
    ],
    problems: [],
  })
})

test('data that is no longer read is reported, so a live source can stop', () => {
  const h = harness()
  h.run(`<script>
const [name, setName] = useState('东湾区')
const rows = useData('District', { where: { name } })
</script>
<Button onClick={() => setName('禾丰区')}>换</Button>{rows[0].gdp}`)
  assert.match(h.store.text(), /1085/)
  h.fire('Button', 'onClick')
  h.runtime.flush()
  assert.match(h.store.text(), /870/)
  assert.deepEqual(h.dropped, ['District?{"where":{"name":"东湾区"}}'])
})

// --- Editing ---------------------------------------------------------------------------

function edit(h: ReturnType<typeof harness>, base: string, answer: string) {
  const s = new UiSession({
    catalog,
    base,
    onProgram: (ops, fresh) => (fresh ? h.runtime.replace(ops) : h.runtime.apply(ops)),
  })
  for (const ch of answer) s.push(ch)
  const result = s.end()
  h.runtime.flush()
  h.runtime.flush()
  return result
}

test('an edit changes only what it is about and keeps what the user set', () => {
  const h = harness()
  h.run(DOCS.dashboard)
  h.fire('Slider', 'onChange', [8])
  const slider = h.find('Slider').id
  const chart = h.find('Chart').id
  h.ui.length = 0
  const r = edit(
    h,
    DOCS.dashboard,
    `<<<<<<< SEARCH
  <Stat label="GDP 合计" value={total} unit="亿元" />
=======
  <Stat label="区市" value={rows.length} />
  <Stat label="GDP 总量" value={total} unit="亿元" />
>>>>>>> REPLACE
`,
  )
  assert.equal(r.kind, 'edits')
  assert.deepEqual(r.failed, [])
  assert.equal(h.find('Slider').props.value, 8, 'the slider stays where the user left it')
  assert.equal(h.find('Slider').id, slider)
  assert.equal(h.find('Chart').id, chart)
  assert.equal(h.find('Stat', 0).props.label, '区市')
  assert.equal(h.find('Stat', 1).props.label, 'GDP 总量')
  const sent = h.ui.flat()
  assert.ok(sent.length <= 5, `sent ${sent.length} updates`)
  assert.equal(sent.filter((op) => op.op === 'put').length, 1)
})

test('what an edit puts elsewhere stays what it is, with all that is in it', () => {
  const h = harness()
  const panel = (title: string, inside: string) => `<Panel title="${title}">\n  ${inside}\n</Panel>\n`
  const [a, b] = [panel('A', '<Stat label="one" value="1" />'), panel('B', '<Chart type="bar" data={[]} />')]
  h.run(a + b)
  const [first, second] = h.store.get('root')!.kids
  h.ui.length = 0
  h.runtime.replace(compile(b + a, catalog).ops)
  h.runtime.flush()
  assert.deepEqual(h.ui.flat(), [{ op: 'kids', id: 'root', kids: [second, first] }])

  // With two of the same name, nobody can tell. Then they go by their places, as they do while an answer is written.
  const twins = panel('A', '<Stat label="two" value="2" />')
  h.runtime.replace(compile(a + twins, catalog).ops)
  h.runtime.flush()
  const before = h.store.get('root')!.kids
  h.runtime.replace(compile(twins + a, catalog).ops)
  h.runtime.flush()
  assert.deepEqual(h.store.get('root')!.kids, before)
})

test('every version says for itself what is wrong with it', () => {
  const h = harness()
  const wrong = '<Button onClick={() => nothing.here}>go</Button> {nowhere.to.be.found}\n'
  h.run(wrong)
  const first = h.diagnostics
  assert.match(first.map((d) => d.message).join(), /nowhere/)
  h.runtime.replace(compile(wrong, catalog).ops)
  h.runtime.flush()
  assert.deepEqual(h.diagnostics, first)
  assert.notEqual(h.diagnostics, first, 'said again, although nothing has changed')

  // Pressed when the next one had come, but was not on screen yet.
  const { onClick } = h.find('Button').props
  h.runtime.replace(compile('<Button onClick={() => {}}>go</Button>\n', catalog).ops)
  h.runtime.event(onClick.$h, [])
  h.runtime.flush()
  assert.deepEqual(h.diagnostics, [])
})

test('state goes with the program it belongs to', () => {
  const h = harness()
  h.run(`<script>\nconst [rate, setRate] = useState(5)\n</script>\n\n<Slider value={rate} onChange={setRate} />\n`)
  h.fire('Slider', 'onChange', [9])
  assert.deepEqual(h.runtime.state, { rate: 9 })
  h.runtime.replace(compile(`<script>\nconst [other] = useState(1)\n</script>\n\n{other}\n`, catalog).ops)
  h.runtime.flush()
  assert.deepEqual(h.runtime.state, { other: 1 })
})

test('it is known what somebody has set, also where the first value is worked out', () => {
  const h = harness()
  const first = `<script>
const rows = useData('District')
const [name, setName] = useState(rows[0].name)
const [rate, setRate] = useState(5)
const [list, setList] = useState([1])
</script>

<Slider value={rate} onChange={v => { setRate(v); setList([1, 2]) }} />
<Button onClick={() => setName('X')}>x</Button> {name} {list.length}
`
  h.run(first)
  assert.deepEqual(h.runtime.set, [])
  h.fire('Slider', 'onChange', [9])
  assert.deepEqual(h.runtime.set, ['rate', 'list'])
  h.fire('Button', 'onClick')
  assert.deepEqual(h.runtime.set, ['name', 'rate', 'list'])
  h.runtime.replace(compile(first, catalog).ops, { name: 'X' })
  assert.deepEqual(h.runtime.set, ['name'])
  h.runtime.flush()
  assert.deepEqual([h.runtime.set, h.runtime.state.rate], [['name'], 5])
})

test('what a program begins with is not lost while its data is still on the way', () => {
  const { runtime, store } = harness({ data: false })
  const { ops } = compile(
    `<script>\nconst rows = useData('District')\nconst [name] = useState(rows[0].name)\n</script>\n\n{name}\n`,
    catalog,
  )
  runtime.replace(ops, { name: 'X', gone: 1 })
  runtime.flush()
  runtime.setData('District?{}', { value: DISTRICTS })
  runtime.flush()
  assert.deepEqual([runtime.state, runtime.set, store.text()], [{ name: 'X' }, ['name'], 'X'])
  runtime.replace(ops, {})
  runtime.flush()
  assert.deepEqual([runtime.state, runtime.set], [{ name: DISTRICTS[0].name }, []])
})

test('a program can begin with something set, whatever was set before', () => {
  const two = `<script>\nconst [rate, setRate] = useState(5)\nconst [name, setName] = useState('a')\n</script>\n\n<Slider value={rate} onChange={setRate} /> {name}\n`
  const { ops } = compile(two, catalog)
  const h = harness()
  h.run(two)
  h.fire('Slider', 'onChange', [9])
  assert.deepEqual(h.runtime.state, { rate: 9, name: 'a' })
  h.runtime.replace(ops, { name: 'b', other: 1 })
  assert.deepEqual(
    h.runtime.state,
    { name: 'b', other: 1 },
    'known at once, should it have to start over before it is drawn',
  )
  h.runtime.flush()
  assert.deepEqual(h.runtime.state, { rate: 5, name: 'b' }, 'what is not given begins as the program says')
  assert.equal(h.find('Slider').props.value, 5)

  // From there on it is like anything that people have set.
  h.fire('Slider', 'onChange', [7])
  h.runtime.replace(compile(`${two}\n## x\n`, catalog).ops)
  h.runtime.flush()
  assert.deepEqual(h.runtime.state, { rate: 7, name: 'b' })
  h.runtime.replace(ops, {})
  h.runtime.flush()
  assert.deepEqual(h.runtime.state, { rate: 5, name: 'a' })
})

test('only what new data has changed is news', () => {
  const h = harness()
  const doc = `<script>
const rows = useData('District')
const [rate, setRate] = useState(1)
</script>

<Stat label="sum" value={rows.reduce((s, r) => s + r.gdp, 0) * rate} />
<Stat label="first" value={rows[0].growth} />
<Slider value={rate} onChange={setRate} />
{rows.map(r => <Stat key={r.name} label={r.name} value={r.growth} />)}
`
  const news = () => [h.find('Stat').news, h.find('Stat', 1).news, h.find('Slider').news]
  const read = (rows: unknown[]) => h.runtime.setData('District?{}', { value: rows })
  h.run(doc)
  assert.deepEqual(news(), [undefined, undefined, undefined], 'the first time it has only arrived')
  read(DISTRICTS)
  h.runtime.flush()
  assert.deepEqual(news(), [undefined, undefined, undefined], 'and nothing is new about the same numbers')

  const more = [{ ...DISTRICTS[0], gdp: 1130 }, ...DISTRICTS.slice(1)]
  read(more)
  h.runtime.flush()
  assert.deepEqual(news(), [1, undefined, undefined])
  h.fire('Slider', 'onChange', [2])
  assert.equal(h.find('Stat').props.value, 2 * 3085)
  assert.deepEqual(news(), [1, undefined, undefined], 'what somebody does is none')
  read(DISTRICTS)
  h.fire('Slider', 'onChange', [3]) // both at once: nobody can tell what has changed it
  assert.deepEqual(news(), [1, undefined, undefined])
  read([...more, { name: 'New', gdp: 1, growth: 2 }])
  h.runtime.flush()
  assert.deepEqual(news(), [2, undefined, undefined])
  assert.deepEqual([h.find('Stat', 2).news, h.find('Stat', 5).news], [undefined, 1], 'and so is what comes in with it')

  h.runtime.setData('District?{}', { error: 'offline' })
  h.runtime.flush()
  read(DISTRICTS)
  h.runtime.flush()
  assert.deepEqual(news(), [2, undefined, undefined], 'data that comes back has only been away')
  h.runtime.replace(compile(doc.replace('* rate}', '* rate + 1}'), catalog).ops)
  h.runtime.flush()
  assert.deepEqual(news(), [2, undefined, undefined], 'and another program is another program')
})

test('a new starting value in an edit takes effect', () => {
  const h = harness()
  h.run(DOCS.dashboard)
  h.fire('Slider', 'onChange', [8])
  edit(
    h,
    DOCS.dashboard,
    '<<<<<<< SEARCH\nconst [rate, setRate] = useState(5)\n=======\nconst [rate, setRate] = useState(3)\n>>>>>>> REPLACE\n',
  )
  assert.equal(h.find('Slider').props.value, 3)
})

test('an edit that does not fit is refused and explained', () => {
  const h = harness()
  h.run(DOCS.dashboard)
  const before = JSON.stringify(h.store.tree())
  const r = edit(
    h,
    DOCS.dashboard,
    '<<<<<<< SEARCH\n<Stat label="没有这一行" />\n=======\n<Text>x</Text>\n>>>>>>> REPLACE\n',
  )
  assert.equal(r.source, DOCS.dashboard)
  assert.match(r.failed[0], /not in the document/)
  assert.equal(JSON.stringify(h.store.tree()), before)
})

test('wrong indentation in an edit is forgiven, two possible places are not', () => {
  const base = '<Row>\n    <Stat label="甲" value={1} />\n    <Text>同</Text>\n    <Text>同</Text>\n</Row>'
  const ok = new UiSession({ catalog, base, onProgram() {} })
  ok.push(
    '<<<<<<< SEARCH\n<Stat label="甲" value={1} />\n=======\n<Stat label="甲" value={2} />\n<Stat label="乙" value={3} />\n>>>>>>> REPLACE',
  )
  assert.equal(
    ok.end().source,
    '<Row>\n    <Stat label="甲" value={2} />\n    <Stat label="乙" value={3} />\n    <Text>同</Text>\n    <Text>同</Text>\n</Row>',
  )
  const twice = new UiSession({ catalog, base, onProgram() {} })
  twice.push('<<<<<<< SEARCH\n<Text>同</Text>\n=======\n<Text>异</Text>\n>>>>>>> REPLACE')
  assert.match(twice.end().failed[0], /more than once/)
})

test('a compiled program survives JSON, so it can be sent over the network', () => {
  const h = harness()
  h.runtime.apply(JSON.parse(JSON.stringify(compile(DOCS.dashboard, catalog).ops)))
  h.runtime.flush()
  h.runtime.flush()
  const direct = harness()
  direct.run(DOCS.dashboard)
  assert.equal(JSON.stringify(h.store.tree()), JSON.stringify(direct.store.tree()))
})
