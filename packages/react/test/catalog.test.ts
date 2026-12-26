import assert from 'node:assert/strict'
import { test } from 'node:test'
import { checkDocument, defineCatalog, mergeCatalogs, systemPrompt } from '@openagentui/core'
import { standardCatalog } from '../src/catalog.ts'

const inside = (language: string) => defineCatalog(mergeCatalogs(standardCatalog, { language, components: {} }))
const problems = async (source: string) =>
  (await checkDocument(source, { catalog: inside('en'), read: async () => [] })).problems

test('Tabs take nothing but tabs, and a Tab stands nowhere else', async () => {
  const two = (name: string) =>
    `<Tabs><${name} title="First">Text one.</${name}><${name} title="Second">Text two.</${name}></Tabs>`
  assert.deepEqual(await problems(two('Tab')), [])
  const [wrong] = await problems(two('Panel'))
  assert.equal(wrong, 'Only <Tab> can stand directly in <Tabs>, not <Panel>')
  assert.deepEqual(await problems('<Tabs><Tab title="First">Text one.</Tab><Panel>Text two.</Panel></Tabs>'), [wrong])
  assert.deepEqual(await problems('<Panel><Tab title="First">Text one.</Tab></Panel>'), [
    '<Tab> can only stand directly in <Tabs>, not in <Panel>',
  ])
})

test('a chart wants one row for each, and the model is told so', async () => {
  const sales = "[{ store: 'River', day: 'Mon', sales: 320 }, { store: 'River', day: 'Tue', sales: 350 }]"
  const chart = (props: string) => problems(`<Chart data={${sales}} x="store" y="sales" ${props} />`)
  for (const type of ['column', 'bar', 'line', 'area', 'radar'])
    assert.deepEqual(await chart(`type="${type}" title="Sales"`), [
      '<Chart Sales> data has several rows with the same store ("River"). Add them up or average them first, or tell them apart with group',
    ])
  // A stack lays columns on top of each other. Areas only with a group.
  assert.equal((await chart('type="area" stack')).length, 1)
  for (const props of [
    'type="line" group="day"',
    'type="area" group="day" stack',
    'type="column" group="day"',
    'type="column" group="day" stack',
    'type="bar" stack',
    'type="radar" group="day"',
  ])
    assert.deepEqual(await chart(props), [], props)
  // A pie and a funnel cannot tell them apart.
  for (const props of ['type="pie"', 'type="funnel"', 'type="pie" group="day"'])
    assert.deepEqual(await chart(props), [
      '<Chart> data has several rows with the same store ("River"). Add them up or average them first',
    ])
  const { en, 'zh-CN': zh } = Object.fromEntries(
    ['en', 'zh-CN'].map((language) => [language, systemPrompt({ catalog: inside(language) })]),
  )
  assert.match(en, /- <Chart> .*\n.*column, bar, line, area, pie, radar, funnel and heatmap take one row for each x/)
  assert.match(zh, /- <Chart> .*\n.*column、bar、line、area、pie、radar、funnel 和 heatmap 里每个 x 只放一行/)
})

test('a line may run back over the same numbers', async () => {
  const field = [-2, -1, 0, 1, 2, 1, 0, -1, -2]
  const rows = JSON.stringify(field.map((h, i) => ({ h, b: Math.tanh(h + (i < 4 ? -1 : 1)) })))
  const chart = (type: string) => problems(`<Chart type="${type}" data={${rows}} x="h" y="b" />`)
  assert.deepEqual([await chart('line'), await chart('area')], [[], []])
  assert.equal((await chart('column')).length, 1)
})

test('a cell of a heat map wants one row, where it is certain what the cells are', async () => {
  const visits = [1, 2].flatMap((week) => ['Mon', 'Tue'].map((day) => ({ week, day, hour: 8, visits: 40 })))
  const heat = (props: string) => problems(`<Chart type="heatmap" data={${JSON.stringify(visits)}} ${props} />`)
  assert.deepEqual(await heat('x="hour" group="day" y="visits"'), [
    '<Chart> data has several rows with the same hour and day (8, "Mon"). Add them up or average them first',
  ])
  assert.deepEqual(await heat('x="day" group="week" y="visits"'), [])
  // It finds its rows by itself here, or gets them as y.
  assert.deepEqual(await heat('x="week" y="visits"'), [])
  assert.deepEqual(await heat('x="week" y="day" size="visits"'), [])
  assert.deepEqual(await heat('x="week" y="day" group="visits"'), [])
})

test('the model is told so, with an example that has no problems', async () => {
  const prompt = systemPrompt({ catalog: inside('en') })
  assert.match(prompt, /- <Tabs>\n.*Only <Tab> directly between the tags\.\n {2}Example: <Tabs>/)
  assert.match(prompt, /- <Tab> \{ title: string \}\n.*Stands only directly in <Tabs>\./)
  assert.match(systemPrompt({ catalog: inside('zh-CN') }), /- <Tabs>\n.*标签中间只能直接放 <Tab>。/)
  assert.deepEqual(await problems(standardCatalog.components.Tabs.example as string), [])
})

test('every example is one that the compiler accepts', async () => {
  for (const language of ['en', 'zh-CN'])
    for (const [name, { example }] of Object.entries(standardCatalog.components)) {
      const source = typeof example === 'string' ? example : example?.[language as 'en']
      if (!source) continue
      // What it is used with stands behind it.
      const tag = source.replace(/(\/>|<\/\w+>)(?!.*(?:\/>|<\/\w+>)).*$/s, '$1')
      const { problems } = await checkDocument(tag, { catalog: inside(language), read: async () => [] })
      const real = problems.filter((p) => !/is not defined|cannot be found|there is no/i.test(p))
      assert.deepEqual(real, [], `${name}: ${tag}`)
    }
})
