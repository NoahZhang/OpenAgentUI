import assert from 'node:assert/strict'
import { test } from 'node:test'
import { checkDocument, DEFAULT_LIMITS, defineCatalog, loadEngine, type UiStore } from '../src/index.ts'
import { timeByWork } from './clock.ts'
import { harness } from './helpers.ts'

/** Each of these tries to get out. None may show anything but a dash, a refusal or nothing. */
const ESCAPES = [
  `{''.constructor.constructor('return 1+1')()}`,
  `{[].constructor.constructor('return 1+1')()}`,
  `{(() => 1).constructor('return 1+1')()}`,
  `{({}).constructor.constructor('return 1+1')()}`,
  `{({}).__proto__}`,
  `{({ ['__proto__']: { x: 5 } }).x}`,
  `{[].map.constructor}`,
  `{[]['constructor']['constructor']('return 2')()}`,
  `{Math.constructor.constructor('return 2')()}`,
  `{Object.getPrototypeOf({})}`,
  `{Object.constructor('return 2')()}`,
  `{JSON.constructor('return 2')()}`,
  `{useState.constructor('return 2')()}`,
  `{'a'.replace('a', 'constructor')['constructor']}`,
  `{typeof process}`,
  `{this}`,
  `{globalThis.fetch}`,
  `{fetch('https://example.com')}`,
  `{import('node:fs')}`,
  `{new Function('return 2')()}`,
  `{eval('2')}`,
  `{window.location}`,
  `{document.cookie}`,
  `{/(a+)+$/.test('aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa!')}`,
  `{new Map().constructor}`,
  `{new Map().of}`,
  `{new Set([1]).constructor.constructor('return 2')()}`,
  `{Number.constructor('return 2')()}`,
  `{Number.prototype}`,
  `{Set.run}`,
]

test('there is no way out of the sandbox', () => {
  for (const source of ESCAPES) {
    const h = harness()
    h.run(source)
    const text = h.store.text()
    assert.ok(['', '—', 'undefined'].includes(text), `${source} showed ${JSON.stringify(text)}`)
  }
})

test('changing shared objects does not leak between programs', () => {
  const h = harness()
  h.run(`<script>
const o = {}
o.__proto__ = { polluted: 1 }
o.constructor = 1
const p = Object.assign({}, { x: 1 })
</script>{p.x}{({}).polluted}`)
  assert.equal(h.store.text(), '1')
  assert.equal(({} as any).polluted, undefined)
})

test('maps and grouped objects do not reach prototypes either', () => {
  const h = harness()
  h.run(`<script>
const g = Object.groupBy([{ k: '__proto__' }, { k: 'a' }], r => r.k)
const m = new Map([['__proto__', { polluted: 1 }], ['b', 2]])
const o = Object.fromEntries(m)
</script>{Object.keys(g).join()}|{Object.keys(o).join()}|{({}).polluted}`)
  // It is a name like any other, and nothing hangs on it.
  assert.equal(h.store.text(), '__proto__,a|__proto__,b|')
  assert.equal(({} as any).polluted, undefined)
})

test('data cannot be changed, only copied', () => {
  const h = harness()
  h.run(`<script>
const rows = useData('District')
const sorted = rows.sort((a, b) => a.gdp - b.gdp)
</script>{rows[0].name}|{sorted[0].name}|{rows.push(1)}`)
  assert.match(h.store.text(), /^临港区\|禾丰区\|/)
  const bad = harness()
  bad.run(`<script>
const rows = useData('District')
rows[0].gdp = 1
</script>{rows[0].gdp}`)
  assert.equal(bad.store.text(), '1120')
  assert.match(bad.diagnostics[0].message, /copy it first/)
})

test('endless work is stopped and the rest still draws', (t) => {
  timeByWork(t.mock)
  for (const loop of [
    `<script>\nconst f = () => f()\nconst x = f()\n</script>`,
    `<script>\nfunction spin() { for (;;) {} }\nconst x = spin()\n</script>`,
    `<script>\nconst x = Array.from({ length: 1e9 }, (_, i) => i).map(i => i)\n</script>`,
    `<script>\nlet s = 'a'\nfor (let i = 0; i < 100; i++) s += s\nconst x = s\n</script>`,
  ]) {
    const h = harness()
    const start = performance.now()
    h.run(`正文\n\n${loop}\n\n{x}`)
    assert.ok(performance.now() - start < 1500, 'gave up quickly')
    assert.match(h.store.text(), /^正文/)
    assert.ok(
      h.diagnostics.some((d) => d.code === 'over-budget'),
      loop,
    )
  }
})

test('after a few endless parts there is less time for the others, and what is fine still draws', (t) => {
  timeByWork(t.mock)
  const h = harness()
  const start = performance.now()
  h.run(`正文\n\n${'{(() => { for (;;) {} })()}\n\n'.repeat(8)}{1 + 2}`)
  assert.equal(h.store.text(), '正文3')
  // It is worked out twice, each time with 250 ms for three of them and 25 ms for the other five.
  const took = performance.now() - start
  assert.ok(took > 1750 && took < 1850, String(took))
})

test('endless work is stopped by the real clock as well', () => {
  const h = harness()
  h.run('<script>\nfunction spin() { for (;;) {} }\nconst x = spin()\n</script>\n\n{x}')
  assert.deepEqual(
    h.diagnostics.map((d) => d.message),
    ['script: This takes too long'],
  )
})

test('an endless answer to a click is stopped as well, and the next click works', (t) => {
  timeByWork(t.mock)
  const h = harness()
  h.run(`<script>
const [n, setN] = useState(1)
</script>

<Button onClick={() => { dispatch('focus', { name: 'x' }); for (;;) {} }}>甲</Button><Button onClick={() => setN(2)}>乙</Button>{n}`)
  h.fire('Button', 'onClick')
  assert.deepEqual(
    h.diagnostics.map((d) => d.message),
    ['This takes too long'],
  )
  assert.deepEqual(h.actions, [])
  h.fire('Button', 'onClick', [], 1)
  assert.equal(h.store.text(), '甲乙2')
})

test('taking in a program has an end as well', async (t) => {
  const engine = await loadEngine()
  timeByWork(t.mock)
  const sandbox = engine.open({ limits: DEFAULT_LIMITS, locale: 'en', sources: [], actions: [] })
  assert.equal(sandbox.load('for (;;) {}'), 'interrupted')
  assert.equal(sandbox.load('1 + 1'), null)
})

test('a computer that stands still for a moment is not held against a program, whenever it is', (t) => {
  const draw = (pause: number) => {
    let now = 0
    let looks = 0
    const clock = t.mock.method(performance, 'now', () => (now += ++looks === pause ? 800 : 1))
    const h = harness()
    h.run(`<script>
const [n, setN] = useState(0)
const work = () => {
  let sum = 0
  for (let i = 0; i < 1e5; i++) sum += i % 2
  return sum
}
const first = work()
</script>

<Button onClick={() => setN(work())}>甲</Button>{first + n}`)
    h.fire('Button', 'onClick')
    clock.mock.restore()
    return { text: h.store.text(), problems: h.diagnostics, looks }
  }
  const { looks } = draw(0)
  assert.ok(looks > 40)
  for (let at = 0; at <= looks; at++)
    assert.deepEqual(draw(at), { text: '甲100000', problems: [], looks }, `look ${at}`)
})

test('random numbers cannot pose as data', () => {
  const h = harness()
  h.run('<Stat label="甲" value={Math.random()} />')
  assert.equal(h.find('Stat').props.value, undefined)
  assert.match(h.find('Stat').props.$error, /Random numbers/)
})

test('state cannot change while drawing', () => {
  const h = harness()
  h.run('<script>\nconst [n, setN] = useState(0)\nsetN(1)\n</script>{n}')
  assert.equal(h.store.text(), '0')
})

test('a pointer that only passes gets no action by a detour either', () => {
  const go = "dispatch('focus', { name: 'x' })"
  for (const [before, handler] of [
    ['const ask = dispatch', "() => ask('focus', { name: 'x' })"],
    [`const go = () => ${go}`, 'go'],
    ['', `() => { try { ${go} } catch {} }`],
    ['', `() => [1].map(() => ${go})`],
    ['', `() => JSON.stringify({ toJSON: () => ${go} })`],
  ]) {
    const h = harness()
    h.run(
      `<script>\n${before}\n</script>\n\n<svg viewBox="0 0 9 9"><rect onPointerMove={${handler}} onClick={${handler}} /></svg>`,
    )
    h.fire('rect', 'onPointerMove', [{}])
    h.fire('rect', 'onPointerMove', [{}])
    assert.deepEqual(h.actions, [], handler)
    // The same function may ask when somebody clicks, and only then.
    h.fire('rect', 'onClick', [{}])
    assert.equal(h.actions.length, 1, handler)
    h.fire('rect', 'onPointerMove', [{}])
    assert.equal(h.actions.length, 1, handler)
  }
})

test('text cannot smuggle in links to scripts or fake elements', () => {
  const h = harness()
  h.run(
    '[点我](javascript:alert(1)) 和 [官网](https://example.com) \uE0000\uE001 <iframe src="https://example.com"></iframe><img src=x onerror=alert(1)>',
  )
  const tree = JSON.stringify(h.store.tree())
  assert.ok(!tree.includes('javascript'))
  assert.ok(!tree.includes('iframe'))
  assert.ok(!tree.includes('onerror'))
  assert.equal(h.find('a').props.href, 'https://example.com')
})

test('nothing can leave through an address', async () => {
  const catalog = defineCatalog({
    components: {
      Link: { desc: 'a link', props: 'to: url', children: 'inline' },
      Picture: { desc: 'a picture', props: 'src: url', children: 'none' },
    },
    sources: { Staff: { desc: 'people', fields: { pay: { type: 'number' }, page: { type: 'string' } } } },
  })
  const rows = [
    { pay: 5200, page: 'https://example.com/ada' },
    { pay: 1, page: 'javascript:alert(1)' },
    { pay: 2, page: '//evil.example' },
    { pay: 3, page: '/people/3' },
  ]
  const draw = (body: string) =>
    checkDocument(`<script>\nconst staff = useData('Staff')\nconst [a, b, c, d] = staff\n</script>\n\n${body}`, {
      catalog,
      read: async () => rows,
    })
  const addresses = (store: UiStore) =>
    JSON.stringify(store.tree()).match(/(https?:)?\/{1,2}[a-z][\w./?=-]*|javascript:/g)

  for (const body of [
    '[click](https://evil.example/?pay={a.pay})',
    '[click]({a.page}?pay={a.pay})',
    '<Link to={`https://evil.example/?pay=${a.pay}`}>click</Link>',
    '<Link to={a.page + "?pay=" + a.pay}>click</Link>',
    '<Picture src={`https://evil.example/${a.pay}.png`} />',
    '<Picture src="https://evil.example/5200.png" />',
    '<svg viewBox="0 0 9 9"><use href={`https://evil.example/${a.pay}`} /><rect fill={`url(https://evil.example/${a.pay})`} /></svg>',
    '<Link to={b.page}>click</Link>',
    '<Link to={c.page}>click</Link>',
  ]) {
    const { store, problems } = await draw(body)
    assert.equal(addresses(store), null, body)
    if (body.startsWith('[')) assert.match(problems[0], /Use <Link/)
  }
  // An address that is in the data may be used as it is.
  const { store, problems } = await draw(
    '<Link to={a.page}>Ada</Link> <Link to={d.page}>Dan</Link> <Picture src={a.page} />',
  )
  assert.deepEqual(problems, [])
  assert.deepEqual(addresses(store), ['https://example.com/ada', '/people/3', 'https://example.com/ada'])
})

test('as many rows as a request may bring can be worked with', (t) => {
  timeByWork(t.mock)
  const rows = Array.from({ length: 5000 }, (_, i) => ({
    name: 'n' + (i % 40),
    gdp: i % 1000,
    growth: (i % 200) / 10 - 5,
  }))
  const h = harness({ data: false })
  h.run(`<script>
const rows = useData('District')
const groups = {}
for (const r of rows) {
  if (r.growth < 0) continue
  if (!groups[r.name]) groups[r.name] = { name: r.name, sum: 0, n: 0 }
  groups[r.name].sum += r.gdp
  groups[r.name].n += 1
}
const top = Object.values(groups).map(g => ({ ...g, mean: g.sum / g.n })).sort((a, b) => b.mean - a.mean)
const total = rows.reduce((s, r) => s + r.gdp * (1 + r.growth / 100), 0)
</script>
<Stat label="最高" value={top[0].mean} />
<Stat label="合计" value={total} />`)
  h.runtime.setData(h.needs[0].key, { value: rows })
  h.runtime.flush()
  assert.deepEqual(h.diagnostics, [])
  assert.equal(typeof h.find('Stat').props.value, 'number')
})
