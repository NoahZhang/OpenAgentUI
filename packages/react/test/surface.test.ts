import assert from 'node:assert/strict'
import { test } from 'node:test'
import { compile, defineCatalog } from '@openagentui/core'
import { Surface } from '../src/surface.ts'

const CATALOG = {
  components: { Stat: { desc: 'one number', props: 'label: string; value: number', children: 'none' as const } },
  sources: { Sales: { desc: 'sales', fields: { cups: { type: 'number' as const } }, params: 'shop?: string' } },
}
const DOC = `<script>
const here = useData('Sales', { shop: 'a' })
const there = useData('Sales', { shop: 'b' })
</script>

<Stat label="a" value={here[0].cups} />

<Stat label="b" value={there[0].cups} />
`
async function until(check: () => unknown) {
  const end = Date.now() + 3000
  while (!check()) {
    if (Date.now() > end) throw new Error('Waited too long')
    await new Promise((r) => setTimeout(r, 2))
  }
}

test('reading again changes numbers in place, and a failure keeps the last ones', async () => {
  let cups = 10
  let down = false
  const surface = new Surface({
    catalog: CATALOG,
    query: async (_source, params) => {
      if (down && (params as { shop: string }).shop === 'b') throw new Error('offline')
      return [{ cups }]
    },
  })
  surface.program(compile(DOC, defineCatalog(CATALOG)).ops, true)
  const values = () =>
    surface.store
      .get('root')!
      .kids.map((id) => surface.store.get(id)!.props.value)
      .join()
  await until(() => values() === '10,10')
  const ids = surface.store.get('root')!.kids
  const first = surface.readAt!
  assert.ok(first > 0)

  cups = 11
  assert.deepEqual((await surface.refresh()).failed, [])
  await until(() => values() === '11,11')
  assert.deepEqual(surface.store.get('root')!.kids, ids) // the same elements, not new ones

  cups = 12
  down = true
  const { failed } = await surface.refresh()
  await until(() => values() === '12,11')
  assert.deepEqual(
    failed.map((f) => f.params),
    [{ shop: 'b' }],
  )
  assert.equal(surface.readAt, failed[0].at) // as old as what could not be read
  surface.close()
})

test('it can be told what other data has changed, and what somebody has', async () => {
  let cups = 10
  const Slider = { desc: 'x', props: 'value: number; onChange: (n: number) => void', children: 'none' as const }
  const surface = new Surface({ catalog: { ...CATALOG, components: { Slider } }, query: async () => [{ cups }] })
  surface.write(`<script>
const rows = useData('Sales')
const [times, setTimes] = useState(1)
</script>

<Slider value={rows[0].cups * times} onChange={setTimes} />
`)
  const slider = () => surface.store.get(surface.store.get('root')!.kids[0])!
  await until(() => slider()?.props.value === 10)
  assert.equal(slider().news, undefined)
  cups = 11
  await surface.refresh()
  await surface.caughtUp()
  assert.deepEqual([slider().props.value, slider().news], [11, 1])
  surface.handler((slider().props.onChange as { $h: string }).$h)(2)
  await surface.caughtUp()
  assert.deepEqual([slider().props.value, slider().news], [22, 1])
  surface.close()
})

test('data that never arrived shows as missing, and comes in with a later round', async () => {
  let down = true
  const surface = new Surface({
    catalog: CATALOG,
    query: async () => {
      if (down) throw new Error('offline')
      return [{ cups: 7 }]
    },
  })
  surface.program(compile(DOC, defineCatalog(CATALOG)).ops, true)
  const first = () => surface.store.get(surface.store.get('root')!.kids[0])?.props
  await until(() => /offline/.test(String(first()?.$error)))
  assert.equal(surface.readAt, undefined)
  down = false
  await surface.refresh()
  await until(() => first()?.value === 7)
  assert.equal(first()?.$error, undefined)
  surface.close()
})

test('a document can be shown with something set in it, also when it is there already', async () => {
  const surface = new Surface({ catalog: CATALOG })
  const PICKED = `<script>\nconst [cups] = useState(1)\n</script>\n\n<Stat label="a" value={cups} />\n`
  const value = () => surface.store.get(surface.store.get('root')!.kids[0])?.props.value
  surface.write(PICKED)
  await until(() => value() === 1)
  assert.deepEqual([surface.state, surface.changed], [{ cups: 1 }, {}])
  surface.write(PICKED, true, { cups: 3 })
  assert.deepEqual(surface.changed, { cups: 3 })
  await until(() => value() === 3)
  assert.deepEqual([surface.state, surface.changed], [{ cups: 3 }, { cups: 3 }])
  surface.write(PICKED)
  surface.write(PICKED, true, {})
  await until(() => value() === 1)
  assert.deepEqual([surface.state, surface.changed], [{ cups: 1 }, {}])
  surface.program(compile(PICKED, defineCatalog(CATALOG)).ops, true, 1, { cups: 5 })
  await until(() => value() === 5)
  surface.close()
})

test('nothing is left of what is gone, however often the document changes', async () => {
  const components = {
    A: { desc: 'a', props: 'onClick: () => void', children: 'none' as const },
    B: { desc: 'b', props: 'onClick: () => void', children: 'none' as const },
  }
  const surface = new Surface({ catalog: { components } })
  const handler = () => (surface.store.get(surface.store.get('root')!.kids[0])!.props.onClick as { $h: string }).$h
  const known = (surface as unknown as { handlers: Map<string, unknown> }).handlers
  for (const type of ['A', 'B', 'A', 'B']) {
    surface.write(`<${type} onClick={() => {}} />\n`)
    await surface.caughtUp()
    const fn = surface.handler(handler())
    assert.equal(surface.handler(handler()), fn, 'the same function for as long as it is there')
    assert.deepEqual([...known.keys()], [handler()])
  }
  surface.close()
})

test('it says when a document is drawn, and not only that it has got it', async () => {
  const surface = new Surface({ catalog: CATALOG, query: async () => [{ cups: 7 }] })
  const stats = () => surface.store.get('root')!.kids.map((id) => surface.store.get(id)!.props)
  surface.write('<Stat label="a" value={1} />\n')
  await surface.caughtUp() // also while the compiler is still on its way
  assert.deepEqual(
    stats().map((p) => p.value),
    [1],
  )
  surface.write(DOC)
  await surface.caughtUp()
  assert.deepEqual(
    stats().map((p) => p.$pending),
    [['value'], ['value']],
    'what it reads comes when it comes',
  )
  await surface.caughtUp()
  const closed = surface.caughtUp()
  surface.close()
  await Promise.all([closed, surface.caughtUp()]) // nobody waits for ever
})

test('web pages reach the program, and people can see which one something is from', async () => {
  const surface = new Surface({ catalog: CATALOG })
  let changes = 0
  surface.onRead(() => changes++)
  const page = { n: 3, url: 'https://example.com/3', title: '一则消息', site: '示例网', text: '共 5,200 杯' }
  surface.setPages([page])
  surface.program(
    compile('<Stat label="a" value={cite(5200, 3)} />\n\n不是 5300[^3]\n', defineCatalog(CATALOG)).ops,
    true,
  )
  const root = () => surface.store.get('root')!.kids.map((id) => surface.store.get(id)!)
  await until(() => root().length === 2)
  assert.deepEqual((root()[0].props.$meta as any).value, { origin: 'web', from: ['web:3'] })
  assert.deepEqual(surface.store.get(root()[1].kids[1])?.props, { n: 3, wrong: true })
  assert.equal(surface.page(3), page)
  assert.equal(changes, 1)
  surface.close()
})

test('what is wrong is said together with the version of the program it is about', async () => {
  const heard: string[] = []
  const surface = new Surface({
    catalog: CATALOG,
    onProblems: (list, version) => heard.push(`${version}: ${list.map((d) => d.message).join()}`),
  })
  const wrong = (name: string) => `<Stat label="a" value={${name}.cups} />\n`
  const ops = (source: string) => compile(source, defineCatalog(CATALOG)).ops
  surface.program(ops(wrong('here')), true, 7)
  await until(() => heard.some((h) => /^7: .*"here"/.test(h)))
  surface.program(ops(wrong('here')), true, 8) // the same mistake again
  await until(() => heard.some((h) => /^8: .*"here"/.test(h)))
  surface.program(ops(wrong('there')), true, 9)
  await until(() => heard.some((h) => /"there"/.test(h)))
  assert.deepEqual(
    heard.filter((h) => h.includes('"there"')).map((h) => h[0]),
    ['9'],
  )
  // A document that came as text is not a version of anything.
  surface.write(wrong('nowhere'))
  await until(() => heard.some((h) => /^undefined: .*"nowhere"/.test(h)))
  surface.close()
})

test('what moves gets its next picture when the last one has arrived, and stands still once closed', async () => {
  const surface = new Surface({ catalog: CATALOG })
  surface.program(
    compile(
      '<script>\nconst t = useTime()\n</script>\n\n<svg viewBox="0 0 9 9"><circle r={1 + t} /></svg>\n',
      defineCatalog(CATALOG),
    ).ops,
    true,
  )
  const r = () => {
    const svg = surface.store.get(surface.store.get('root')!.kids[0])
    return svg?.kids.length ? Number(surface.store.get(svg.kids[0])!.props.r) : 0
  }
  await until(() => r() > 1.1)
  surface.close()
  const last = r()
  await new Promise((done) => setTimeout(done, 80))
  assert.equal(r(), last)
})

test('only the newest move of a pointer waits, and letting go comes after it', async () => {
  const said: unknown[] = []
  const catalog = { ...CATALOG, actions: { at: { desc: 'a place', params: 'x: number' }, end: { desc: 'let go' } } }
  const surface = new Surface({ catalog, onAction: (name, params) => said.push([name, params]) })
  surface.program(
    compile(
      `<svg viewBox="0 0 9 9"><circle r="1" onDrag={p => dispatch('at', { x: p.x })} onDragEnd={() => dispatch('end')} /></svg>\n`,
      defineCatalog(catalog),
    ).ops,
    true,
  )
  const circle = () => surface.store.get(surface.store.get(surface.store.get('root')!.kids[0])?.kids[0] ?? '')
  await until(() => circle()?.props.onDrag)
  const { onDrag, onDragEnd } = circle()!.props as Record<string, { $h: string }>
  const to = (x: number) => () => [{ $pointer: { x, y: 0, dx: 0, dy: 0, left: 0, top: 0, width: 9, height: 9 } }]
  surface.latest(onDrag.$h, to(1))
  // As if the picture for that one were still on its way from the worker.
  ;(surface as unknown as { answered: number }).answered = -1
  for (const x of [2, 3, 4]) surface.latest(onDrag.$h, to(x))
  surface.handler(onDragEnd.$h)()
  assert.deepEqual(said, [
    ['at', { x: 1 }],
    ['at', { x: 4 }],
    ['end', {}],
  ])
  surface.close()
})
