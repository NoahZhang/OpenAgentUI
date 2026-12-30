import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  compile,
  type Diagnostic,
  type PropMeta,
  Runtime,
  StreamCompiler,
  toJavaScript,
  UiStore,
} from '../src/index.ts'
import { timeByWork } from './clock.ts'
import { allNodes, catalog, DISTRICTS, harness } from './helpers.ts'

const S = (script: string, rest: string) =>
  `<script>\nconst rows = useData('District')\n${script}\n</script>\n\n${rest}\n`
const show = (source: string) => {
  const h = harness()
  h.run(source)
  return h
}
const messages = (h: ReturnType<typeof harness>) => h.diagnostics.map((d) => d.message)
/** Where each Stat says its value is from. */
const origins = (h: ReturnType<typeof harness>) =>
  [...allNodes(h.store)]
    .filter((n) => n.type === 'Stat')
    .map((n) => (n.props.$meta as Record<string, PropMeta>)?.value?.origin)
const stats = (...values: string[]) => values.map((v) => `<Stat label="x" value={${v}} />`).join('\n\n')

// --- What it compiles to -------------------------------------------------------------------

test('a document becomes JavaScript that still reads like what was written', () => {
  const { ops, diagnostics } = compile(
    `<script>
const rows = useData('District')
const total = rows.reduce((s, r) => s + r.gdp, 0) // all of them
const [rate, setRate] = useState(5)
const by = {}
rows.forEach(r => { by[r.name] = r.gdp })
function next(x) { return x * (1 + rate / 100) }
</script>

合计 {total} 亿，明年 {next(total)}

<Slider value={rate} onChange={setRate} />

{rows.map(r => <Stat key={r.name} label={r.name + '市'} value={r.gdp ?? 100} tone={r.growth > 5 ? 'good' : 'bad'} />)}
`,
    catalog,
  )
  assert.deepEqual(diagnostics, [])
  assert.equal(
    toJavaScript(ops),
    `$step(["next"], () => { $.next = function next(x) { return x * (1 + $.rate / 100) } });
$step(["rows"], () => { $.rows = useData(1, 'District') });
$step(["total"], () => { $.total = $.rows?.reduce((s, r) => s + r?.gdp, 0) });
$step(["rate","setRate"], () => { [$.rate, $.setRate] = useState("rate", 5) });
$step(["by"], () => { $.by = {} });
$step([], () => { $.rows?.forEach(r => { $.by[r?.name] = r?.gdp }) }, ["by"]);
$show("n1", () => $.total);
$show("n2", () => $.next($.total));
$set("n3.value", () => $.rate);
$set("n3.onChange", () => $.setRate);
$show("n4", () => $.rows?.map(r => $h(2, "Stat", { key: r?.name, label: $text(r?.name, '市'), value: r?.gdp ?? $at(3, 100), tone: r?.growth > 5 ? 'good' : 'bad' })));`,
  )
})

test('names mean the same as in the original', () => {
  const h = show(
    S(
      `const total = 100
const f = (total) => { { let total = 3; total++ } return total }
const o = { total, rows: rows.length, ['k' + 1]: 2, f(x) { return x * 2 } }
const { total: t2, k1, f: twice, missing = 7, ...others } = o
const [first, , third = {}] = rows
let a = 1, b = 2
;[a, b] = [b, a]
var late = 4
const fib = n => n < 2 ? n : fib(n - 1) + fib(n - 2)
const g = rows.map((rows, i) => { const total = i; return total })`,
      '{f(1)}|{t2}|{k1}|{twice(4)}|{missing}|{others.rows}|{first.name}|{third.name}|{a}{b}|{late}|{fib(10)}|{g.join()}|{(() => { const rows = [1]; return rows.length })()}|{total}',
    ),
  )
  assert.equal(h.store.text(), '1|100|2|8|7|3|临港区|禾丰区|21|4|55|0,1,2|1|100')
  assert.deepEqual(h.diagnostics, [])
})

test('the language is all there: dates, patterns, loops, exceptions, and numbers the way people write them', () => {
  const h = show(
    S(
      `let n = 0
while (n < 5) n++
do { n-- } while (n > 2)
function kind(x) {
  switch (x) {
    case 1: return '一'
    case 2: { const y = '二'; return y }
    default: return '多'
  }
}
let safe
try { safe = JSON.parse('{bad') } catch { safe = '坏的' }
let said
try { throw new Error('自己抛的') } catch ({ message }) { said = message }
const m = '2026-10'.match(/(\\d+)-(\\d+)/)
const d = new Date('2026-03-05T10:20:30')
const names = ['重庆', '北京', '安徽'].sort((a, b) => a.localeCompare(b, 'zh-CN'))`,
      `{n}|{kind(1)}{kind(2)}{kind(3)}|{safe}|{said}|{m[1]}年{m[2]}月|{d.getFullYear()}|{d.toLocaleDateString()}|{(1234567.891).toLocaleString()}|{(0.256).toLocaleString('zh-CN', { style: 'percent', maximumFractionDigits: 1 })}|{new Intl.NumberFormat('zh-CN', { notation: 'compact' }).format(123456)}|{names.join()}|{new Set([1, 1, 2]).size}`,
    ),
  )
  assert.equal(
    h.store.text(),
    '2|一二多|坏的|自己抛的|2026年10月|2026|2026/3/5|1,234,567.891|25.6%|12万|安徽,北京,重庆|2',
  )
  assert.deepEqual(h.diagnostics, [])
})

// --- What is not there -------------------------------------------------------------------------

test('waiting for data is not a mistake that a program can handle', () => {
  const h = harness({ data: false })
  h.run(
    S(
      `let n\ntry { n = rows.length } catch (e) { n = '失败' }\nconst by = {}\nfor (const r of rows) by[r.name] = 1`,
      '{n}|{Object.keys(by).length}',
    ),
  )
  assert.equal([...allNodes(h.store)].filter((n) => n.type === '#hole' && n.props.kind === 'pending').length, 2)
  h.runtime.setData(h.needs[0].key, { value: DISTRICTS })
  h.runtime.flush()
  assert.equal(h.store.text(), '3|3')
})

test('something half filled is not shown as if it were complete', () => {
  const h = show(
    S(
      `let sum = 0\nfor (const r of rows) { sum += r.gdp; if (r.name === '东湾区') r.nope() }`,
      '合计 {sum}|{rows.length}',
    ),
  )
  assert.equal(h.store.text(), '合计 |3')
  assert.deepEqual(messages(h), ['script: r.nope is not a function'])
})

test('messages say what to do, not what the engine thinks', () => {
  assert.deepEqual(messages(show(S('const x = rows.foo().bar', '{x}'))), ['script: rows.foo is not a function'])
  assert.deepEqual(messages(show(S('', '{later(3)}'))), ['expression: "later" is not defined'])
  assert.match(
    messages(show(S("rows.push({ name: 'x' })", '{rows.length}')))[0],
    /Data cannot be changed; copy it first/,
  )

  const h = show(
    S(
      'let count = 0\nconst [n, setN] = useState(1)',
      '<Button onClick={() => { count++ }}>一</Button><Button onClick={() => { n = 5 }}>二</Button>',
    ),
  )
  h.fire('Button', 'onClick')
  h.fire('Button', 'onClick', [], 1)
  assert.match(messages(h)[0], /"count" is worked out anew every time.*useState/)
  assert.match(messages(h)[1], /"n" cannot be assigned to.*useState/)
})

test('everything that needs no calculation is drawn before the engine is there', async () => {
  const store = new UiStore()
  const runtime = new Runtime({ catalog, onUi: (ops) => store.apply(ops) }) // loads the engine by itself
  runtime.apply(compile('# 标题\n\n<Panel title="甲">{1 + 2}</Panel>\n', catalog).ops)
  runtime.flush()
  assert.equal(store.text(), '标题')
  assert.ok([...allNodes(store)].some((n) => n.type === '#hole' && n.props.kind === 'pending'))
  while (store.text() !== '标题3') await new Promise((r) => setTimeout(r, 2))
  runtime.dispose()
})

test('a program that brings the engine down is started again without the piece that did it', async () => {
  const store = new UiStore()
  let problems: Diagnostic[] = []
  const runtime: Runtime = new Runtime({
    catalog,
    onUi: (ops) => store.apply(ops),
    onNeedData: (key) => runtime.setData(key, { value: DISTRICTS }),
    onDiagnostics: (list) => (problems = list),
  })
  const until = async (text: string) => {
    for (let i = 0; store.text() !== text; i++) {
      if (i > 1000) throw new Error(`Still ${store.text()}`)
      await new Promise((r) => setTimeout(r, 2))
    }
  }
  const slider = () => ([...allNodes(store)].find((n) => n.type === 'Slider').props.onChange as { $h: string }).$h
  runtime.apply(
    compile(S('const [n, setN] = useState(1)', '<Slider value={n} onChange={setN} />{n}|{rows.length}'), catalog).ops,
  )
  await until('1|3')
  runtime.event(slider(), [7])
  await until('7|3')
  // Lists in lists, far deeper than the engine can write down.
  runtime.replace(
    compile(
      S(
        'const [n, setN] = useState(1)\nlet a = []\nfor (let i = 0; i < 1e5; i++) a = [a]\nconst t = JSON.stringify(a)',
        '<Slider value={n} onChange={setN} />{n}|{rows.length}|{t}',
      ),
      catalog,
    ).ops,
  )
  await until('7|3|')
  assert.deepEqual(
    problems.map((d) => d.code),
    ['over-budget'],
  )
  runtime.event(slider(), [9])
  await until('9|3|')
  runtime.dispose()
})

// --- State and time ---------------------------------------------------------------------------------

test('components of a program each keep their own state', () => {
  const h = show(
    S(
      `const Counter = ({ name, children }) => {
  const [n, setN] = useState(0)
  return <Row><Button onClick={() => setN(n + 1)}>{name}</Button>{n}{children}</Row>
}`,
      '{rows.map(r => <Counter key={r.name} name={r.name} />)}<Counter name="单独">（里面）</Counter>',
    ),
  )
  h.fire('Button', 'onClick', [], 1)
  h.fire('Button', 'onClick', [], 1)
  h.fire('Button', 'onClick', [], 3)
  assert.equal(h.store.text(), '临港区0东湾区2禾丰区0单独1（里面）')
  assert.deepEqual(h.runtime.state, {
    'Counter#临港区.n': 0,
    'Counter#东湾区.n': 2,
    'Counter#禾丰区.n': 0,
    'Counter.n': 1,
  })
})

test('time goes on while something uses it, and stands still when told to', async (t) => {
  let now = 1000
  t.mock.method(performance, 'now', () => now)
  const store = new UiStore()
  const moving: boolean[] = []
  const { loadEngine } = await import('../src/index.ts')
  const runtime = new Runtime({
    catalog,
    engine: await loadEngine(),
    onUi: (ops) => store.apply(ops),
    onMoving: (on) => moving.push(on),
    defer: () => {},
  })
  runtime.apply(
    compile(
      '<script>\nconst [on, setOn] = useState(true)\nconst t = useTime(on)\n</script>\n\n<Button onClick={() => setOn(!on)}>停</Button>{t}',
      catalog,
    ).ops,
  )
  runtime.flush()
  const shown = () => Number(store.text().slice(1))
  assert.deepEqual([shown(), moving], [0, [true]])
  now += 40
  runtime.frame()
  assert.equal(shown(), 0.04)
  now += 5000 // nobody was looking, or the computer stood still
  runtime.frame()
  assert.equal(shown(), 0.04)
  now += 10
  runtime.event(([...allNodes(store)].find((n) => n.type === 'Button').props.onClick as { $h: string }).$h, [])
  runtime.flush()
  assert.deepEqual(moving, [true, false])
  assert.equal(shown(), 0.05)
  now += 20
  runtime.frame()
  runtime.flush()
  assert.equal(shown(), 0.05, 'it stops at what was on screen')
  runtime.dispose()
})

// --- Where values come from ----------------------------------------------------------------------------

test('a helper does not mix up what it was given in different places', () => {
  const h = show(
    S(
      `const [rate] = useState(5)\nconst fmt = v => (v / 10).toFixed(1)\nconst total = rows.reduce((s, r) => s + r.gdp, 0)`,
      stats('fmt(total)', 'fmt(total * rate)', 'fmt(rate)'),
    ),
  )
  assert.deepEqual(origins(h), ['derived', 'estimate', 'estimate'])
  const card = show(
    S(
      `const Card = ({ title, value, max = 50 }) => <Row><Stat label={title} value={value} /><Stat label="上限" value={max} /></Row>`,
      `<Card title="甲" value={rows[0].gdp} />\n\n<Card title="乙" value={42} />\n\n<Card title="丙" value={rows[0].gdp * 2} max={rows[1].gdp} />`,
    ),
  )
  assert.deepEqual(origins(card), ['data', 'literal', 'literal', 'literal', 'derived', 'data'])
})

test('a number that stands in for missing data is found out, and only where it was used', () => {
  assert.deepEqual(
    origins(show(S('', stats('rows[0]?.gdp ?? 3595', 'rows.length ? rows[0].gdp : 3595', 'rows[9]?.gdp ?? 0')))),
    ['data', 'data', 'data'],
  )
  assert.deepEqual(
    origins(
      show(S('', stats('rows[9]?.gdp ?? 3595', 'rows.length > 5 ? rows[0].gdp : 3595', '(rows[9]?.gdp || 100) * 2'))),
    ),
    ['literal', 'literal', 'literal'],
  )
  assert.deepEqual(
    origins(show(S(`const list = rows.length > 5 ? rows : [{ name: '甲', gdp: 12 }]`, stats('list[0].gdp')))),
    ['literal'],
  )
  const pick = `function pick(name) {\n  const r = rows.find(x => x.name === name)\n  if (!r) return 999\n  return r.gdp\n}`
  assert.deepEqual(origins(show(S(pick, stats(`pick('东湾区')`)))), ['data'])
  assert.deepEqual(origins(show(S(pick, stats(`pick('东湾区')`, `pick('没有')`)))), ['data', 'literal'])
  const text = show(S('', '产值 {rows[9]?.gdp ?? 3595} 亿'))
  assert.match(messages(text)[0], /^"3595" stands in for missing data/)
})

test('a choice between two requests names the one that was made', () => {
  const h = show(`<script>
const [one] = useState(true)
const rows = one ? useData('District', { where: { name: '东湾区' } }) : useData('District', { where: { name: '禾丰区' } })
</script>

${stats('rows[0].gdp')}`)
  const meta = h.find('Stat').props.$meta as Record<string, PropMeta>
  assert.deepEqual(meta.value, { origin: 'data', from: ['District?{"where":{"name":"东湾区"}}'] })
})

test('a program too large to look through says nothing about origins instead of something wrong', (t) => {
  timeByWork(t.mock)
  const layers = Array.from({ length: 10 }, (_, i) => `const g${i + 1} = x => g${i}(x) + g${i}(x + 1)`)
  const steps = Array.from({ length: 30 }, (_, i) => `const s${i + 1} = g10(s${i}) % 7`)
  const h = harness()
  const c = new StreamCompiler({ catalog })
  h.runtime.apply(c.push(S('', stats('rows[0].gdp') + '\n')))
  h.runtime.flush()
  h.runtime.flush()
  assert.deepEqual(origins(h), ['data'])

  for (const line of [
    '<script>',
    'const g0 = x => x + 1',
    ...layers,
    'const s0 = rows.length',
    ...steps,
    '</script>',
    '',
    stats('s30'),
    '',
  ])
    h.runtime.apply(c.push(line + '\n'))
  h.runtime.apply(c.end())
  h.runtime.flush()
  assert.equal(h.find('Stat').props.value, 1120)
  assert.equal(h.find('Stat').props.$meta, undefined)
  assert.equal(h.find('Stat', 1).props.$meta, undefined)
  assert.deepEqual(h.diagnostics, [])
})

test('counting and picking rows is about the rows', () => {
  const h = show(
    S(
      `let n = 0
for (const r of rows) if (r.gdp > 1000) n++
const by = {}
for (const r of rows) by[r.name] = (by[r.name] || 0) + 1
let best = rows[0]
for (const r of rows) if (r.gdp > best.gdp) best = r`,
      stats(
        'n',
        "by['东湾区']",
        'rows.reduce((s, r) => (r.gdp > 1000 ? s + 1 : s), 0)',
        'best.gdp',
        'rows.reduce((a, b) => (a.gdp > b.gdp ? a : b)).gdp',
        'Math.max(...rows.map(r => r.gdp))',
      ),
    ),
  )
  assert.deepEqual(origins(h), ['derived', 'derived', 'derived', 'data', 'data', 'data'])
  assert.deepEqual(
    [...allNodes(h.store)].filter((n) => n.type === 'Stat').map((n) => n.props.value),
    [2, 1, 2, 1120, 1120, 1120],
  )
})

test('every element of a list names the request behind its own value', () => {
  const h = harness()
  h.run(
    `{['东湾区', '禾丰区'].map(name => <Stat key={name} label={name} value={useData('District', { where: { name } })[0].gdp} />)}`,
  )
  const from = [...allNodes(h.store)]
    .filter((n) => n.type === 'Stat')
    .map((n) => (n.props.$meta as Record<string, PropMeta>).value.from)
  assert.deepEqual(from, [['District?{"where":{"name":"东湾区"}}'], ['District?{"where":{"name":"禾丰区"}}']])
})
