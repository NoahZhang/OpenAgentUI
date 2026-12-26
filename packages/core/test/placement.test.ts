import assert from 'node:assert/strict'
import { test } from 'node:test'
import { checkDocument, defineCatalog } from '../src/index.ts'
import { allNodes, harness } from './helpers.ts'

/** Tabs and Tab as in the standard components, and a screen that has a scene with things around it. */
const catalog = defineCatalog({
  components: {
    Tabs: { desc: 'views', children: ['Tab'] },
    Tab: { desc: 'one of them', props: 'title: string', parents: ['Tabs'] },
    Panel: { desc: 'a titled area', props: 'title?: string' },
    Row: { desc: 'side by side' },
    Stat: { desc: 'one number', props: 'value: number', children: 'none' },
    Button: { desc: 'a button', props: 'onClick: () => void', children: 'inline' },
    Scene: { desc: 'the middle of the screen', props: 'title?: string', parents: ['root'] },
    Layer: { desc: 'something on top', parents: ['root', 'Scene'] },
    Menu: { desc: 'a list to choose from', children: ['Choice', 'Line'] },
    Choice: { desc: 'one of them', children: 'inline' },
    Line: { desc: 'a line', children: 'none', parents: ['Menu', 'Panel'] },
    Figure: { desc: 'a picture', children: ['Stat', 'svg'] },
  },
  sources: { Shops: { desc: 'shops', fields: { name: { type: 'string' }, sold: { type: 'number' } } } },
  frames: true,
})
const SHOPS = [
  { name: 'A', sold: 3 },
  { name: 'B', sold: 5 },
]
const check = (source: string, read: () => Promise<unknown> = async () => SHOPS) =>
  checkDocument(source, { catalog, read })
const problems = async (source: string) => (await check(source)).problems

const TAB = '<Tab title="One">one</Tab>'
const ROWS = "<script>\nconst rows = useData('Shops')\nconst [on, setOn] = useState(true)\n</script>\n\n"

test('what cannot stand in a component is a problem, and is drawn all the same', async () => {
  const wrong = await check(
    '<Tabs><Panel title="First">Text one.</Panel><Panel title="Second">Text two.</Panel></Tabs>',
  )
  assert.deepEqual(wrong.problems, ['Only <Tab> can stand directly in <Tabs>, not <Panel>'])
  assert.equal(wrong.store.text(), 'Text one.Text two.')
  const right = await check('<Tabs><Tab title="First">Text one.</Tab><Tab title="Second">Text two.</Tab></Tabs>')
  assert.deepEqual(right.problems, [])

  for (const [inside, what] of [
    [`${TAB}<Panel>two</Panel>`, '<Panel>'],
    ['<Stat value={2 * 3} />', '<Stat>'],
    [`Words ${TAB}`, 'text'],
    [`\n${TAB}\n\nSome words.\n\n${TAB}\n`, 'text'],
    [`\n## Words\n\n- one\n- two\n\n${TAB}\n`, 'text'],
    ['{1 + 1}', 'text'],
    ['\n```js\nlet a\n```\n', 'text'],
    ['\n```html run\n<p>hello</p>\n```\n', 'an HTML page'],
    ['<svg viewBox="0 0 9 9"><circle r="2" /></svg>', '<svg>'],
  ]) {
    const { problems, store } = await check(`<Tabs>${inside}</Tabs>`)
    assert.deepEqual(problems, [`Only <Tab> can stand directly in <Tabs>, not ${what}`], inside)
    assert.equal([...allNodes(store)].filter((n) => n.type === 'Tab').length, inside.split(TAB).length - 1, inside)
  }
  assert.deepEqual(await problems('<Menu><Choice>a</Choice><Line /><Panel>b</Panel></Menu>'), [
    'Only <Choice> and <Line> can stand directly in <Menu>, not <Panel>',
  ])
})

test('a list of what may stand in a component can name drawings', async () => {
  const drawing = '<svg viewBox="0 0 9 9"><circle r="2" /></svg>'
  assert.deepEqual(await problems(`<Figure>${drawing}</Figure>`), [])
  assert.deepEqual(await problems(`<Figure><Panel>${drawing}</Panel></Figure>`), [
    'Only <Stat> and <svg> can stand directly in <Figure>, not <Panel>',
  ])
})

test('what belongs in a component is a problem anywhere else', async () => {
  const only = '<Tab> can only stand directly in <Tabs>, not'
  for (const [source, where] of [
    [TAB, 'at the top level'],
    [`Words ${TAB} words`, 'at the top level'],
    [`<Panel>${TAB}</Panel>`, 'in <Panel>'],
    [`<Tabs><Tab title="One">${TAB}</Tab></Tabs>`, 'in <Tab>'],
    [`<Row><Tabs>${TAB}</Tabs>${TAB}</Row>`, 'in <Row>'],
  ]) {
    const { problems, store } = await check(source)
    assert.deepEqual(problems, [`${only} ${where}`], source)
    assert.match(store.text(), /one/, source)
  }
  assert.deepEqual(await problems('<Row><Line /></Row>'), [
    '<Line> can only stand directly in <Menu> or <Panel>, not in <Row>',
  ])
  // Both are wrong: the panel that is no tab, and the tab in it.
  assert.deepEqual(await problems(`<Tabs><Panel>${TAB}</Panel></Tabs>`), [
    'Only <Tab> can stand directly in <Tabs>, not <Panel>',
    `${only} in <Panel>`,
  ])
})

test('what comes out counts, however it was written', async () => {
  for (const inside of [
    '',
    TAB,
    `\n  ${TAB}\n  ${TAB}\n`,
    '\n  {rows.map(r => <Tab key={r.name} title={r.name}>{r.sold}</Tab>)}\n',
    `${TAB}{rows.map(r => <Tab key={r.name} title={r.name}>{r.sold}</Tab>)}`,
    `\n  {on && ${TAB}}\n  {on ? null : ${TAB}}\n  {!on && <Panel>two</Panel>}\n`,
    `\n  <>\n    ${TAB}\n    ${TAB}\n  </>\n`,
    `\n  {<>${TAB}${TAB}</>}\n`,
    `\n  <div>\n    ${TAB}\n  </div>\n`,
    `\n  {[${TAB}, ${TAB}]}\n`,
    // Nothing of this can be seen.
    `${TAB} ${TAB}`,
    `${TAB}{' '}${TAB}`,
    `${TAB}&nbsp;${TAB}`,
    `${TAB}\u3000${TAB}`,
    `${TAB}<br/>${TAB}`,
    `\n${TAB}\n\n---\n\n${TAB}\n`,
    `\n  <!-- one -->\n  {/* two */}\n  ${TAB}\n  {null}{undefined}{false}\n`,
  ])
    assert.deepEqual(await problems(`${ROWS}<Tabs>${inside}</Tabs>`), [], inside)

  const own = `<script>
const One = ({ name, children }) => <Tab title={name}>{children}</Tab>
const All = ({ children }) => <Tabs>{children}</Tabs>
const Some = () => useData('Shops').map(r => <Tab key={r.name} title={r.name}>{r.sold}</Tab>)
</script>

`
  assert.deepEqual(await problems(`${own}<All>\n  <One name="A">one</One>\n  <Some />\n</All>`), [])
  assert.deepEqual(await problems(`${own}<Row>\n  <One name="A">one</One>\n</Row>`), [
    '<Tab> can only stand directly in <Tabs>, not in <Row>',
  ])
  // Once is enough, however many there are.
  assert.deepEqual(
    await problems(`${ROWS}<Tabs>\n  {rows.map(r => <Panel title={r.name}>{r.sold}</Panel>)}\n</Tabs>`),
    ['Only <Tab> can stand directly in <Tabs>, not <Panel>'],
  )
})

test('groups leave nothing behind, so that a component gets what belongs in it directly', () => {
  const kids = (source: string, type: string) => {
    const h = harness({ catalog })
    h.run(source)
    return h.find(type).kids.map((id: string) => h.store.get(id)!.type)
  }
  assert.deepEqual(kids(`<Tabs>\n  <>\n    ${TAB}\n    <div>${TAB}</div>\n  </>\n</Tabs>`, 'Tabs'), ['Tab', 'Tab'])
  assert.deepEqual(kids('<Menu>\n  <><Choice>a</Choice> <Choice>b</Choice></>\n</Menu>', 'Menu'), ['Choice', 'Choice'])
  assert.deepEqual(kids('<>\n  <Scene>the city</Scene>\n  <Layer>words</Layer>\n</>', 'root'), ['Scene', 'Layer'])
  // Where nothing is said about places, a group stays what it was.
  assert.deepEqual(kids('<Row>\n  <><Choice>a</Choice><Choice>b</Choice></>\n</Row>', 'Row'), ['Fragment'])
})

test('the key of a group goes on to the only thing in it', () => {
  const h = harness({ catalog })
  h.run(`${ROWS}<Button onClick={() => setOn(!on)}>turn</Button>

<Tabs>
  {(on ? ['A', 'B'] : ['B', 'A']).map(name => <div key={name}><Tab title="same">{name}</Tab></div>)}
</Tabs>`)
  const tabs = () => [0, 1].map((i) => [h.find('Tab', i).id, h.store.text(h.find('Tab', i).id)])
  const [a, b] = tabs()
  assert.deepEqual([a[1], b[1]], ['A', 'B'])
  h.fire('Button', 'onClick')
  assert.deepEqual(tabs(), [b, a])
})

test('what has not arrived is not in the wrong place, and neither is what never will', async () => {
  const source = `${ROWS}<Tabs>\n  {rows.map(r => <Panel key={r.name}>{r.sold}</Panel>)}\n</Tabs>`
  const h = harness({ catalog, data: false })
  const found = () => h.diagnostics.map((d) => [d.level, d.code, d.message])
  h.run(source)
  assert.deepEqual(found(), [])
  h.runtime.setData(h.needs[0].key, { value: SHOPS })
  h.runtime.flush()
  assert.deepEqual(found(), [['error', 'misplaced', 'Only <Tab> can stand directly in <Tabs>, not <Panel>']])
  const failed = await check(source, () => Promise.reject(new Error('offline')))
  assert.deepEqual(failed.problems, [])
})

test('a problem is gone once everything stands where it should', () => {
  const h = harness({ catalog })
  h.run(`${ROWS}<Button onClick={() => setOn(!on)}>switch</Button>

<Tabs>
  <Tab title="One">one</Tab>
  {on ? <Tab title="Two">two</Tab> : <Panel title="Two">two</Panel>}
</Tabs>`)
  const messages = () => h.diagnostics.map((d) => d.message)
  assert.deepEqual(messages(), [])
  const first = h.find('Tab').id
  h.fire('Button', 'onClick')
  assert.deepEqual(messages(), ['Only <Tab> can stand directly in <Tabs>, not <Panel>'])
  h.fire('Button', 'onClick')
  assert.deepEqual(messages(), [])
  assert.equal(h.find('Tab').id, first, 'the other tab is still the same one')
})

test('an app can have components that only stand at the top level', async () => {
  for (const source of [
    '<Scene>the city</Scene>',
    '# A title\n\n<Scene>the city</Scene>\n\n<Layer>words</Layer>',
    '<>\n  <Scene>the city</Scene>\n  <Layer>words</Layer>\n</>',
    '<div>\n  <Scene>the city</Scene>\n</div>',
    `${ROWS}{on && <Scene>the city</Scene>}\n\n{rows.map(r => <Scene key={r.name} title={r.name}>{r.sold}</Scene>)}`,
    '<script>\nconst City = () => <Scene>the city</Scene>\n</script>\n\n<City />',
    '<Scene>\n  <Layer>\n    <Panel>words</Panel>\n  </Layer>\n</Scene>',
  ])
    assert.deepEqual(await problems(source), [], source)

  const only = '<Scene> can only stand at the top level, not'
  const either = '<Layer> can only stand at the top level or directly in <Scene>, not'
  for (const [source, wrong] of [
    ['<Row><Scene>the city</Scene></Row>', `${only} in <Row>`],
    ['<Row>\n  <>\n    <Scene>the city</Scene>\n  </>\n</Row>', `${only} in <Row>`],
    ['<Scene><Scene>the city</Scene></Scene>', `${only} in <Scene>`],
    ['Words <Scene>the city</Scene> words', `${only} in text`],
    ['- <Scene>the city</Scene>', `${only} in text`],
    ['<Scene>\n  <Panel>\n    <Layer>words</Layer>\n  </Panel>\n</Scene>', `${either} in <Panel>`],
  ])
    assert.deepEqual(await problems(source), [wrong], source)
})
