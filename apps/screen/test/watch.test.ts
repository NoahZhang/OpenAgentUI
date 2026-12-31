import assert from 'node:assert/strict'
import { type TestContext, test } from 'node:test'
import type { CatalogInput, Json } from '@openagentui/core'
import { beyond } from '../../../packages/react/src/changes.ts'
import { formatIn } from '../../../packages/react/src/format.ts'
import { Surface } from '../../../packages/react/src/surface.ts'
import { marksIn } from '../src/marks.ts'
import { type Alarm, Watch, type Watched } from '../src/watch.ts'

const part = (props: string, children: 'none' | 'flow' = 'none') => ({ desc: 'x', props, children })
const catalog: CatalogInput = {
  components: {
    Left: part('', 'flow'),
    Panel: part('title: string', 'flow'),
    List: part('items: any[]'),
    Stat: part('label: string; value: number; unit?: string; warnBelow?: number'),
  },
  sources: {
    Event: { desc: 'x', fields: { title: { type: 'string' }, airport: { type: 'string' } } },
    Airport: { desc: 'x', fields: { name: { type: 'string' }, onTime: { type: 'number' } } },
  },
  unsourced: 'allow',
}

interface Event {
  title: string
  airport: string
  wait?: number
  tone?: string
}
const list = (heading = 'Watch out', note = '${e.airport}, ${e.wait} minutes') => `<script>
const events = useData('Event')
const [picked] = useState(null)
</script>

<Left>
<Panel title="${heading}">
<List items={events.filter(e => !picked || e.airport === picked).map(e => ({ title: e.title, note: \`${note}\`, tone: e.tone ?? (e.wait ? 'warn' : 'good'), airport: e.airport }))} />
</Panel>
</Left>
`
const stat = (limit: number, airport: string) => `<script>
const airports = useData('Airport')
</script>

<Stat label="On time" value={airports.find(a => a.name === '${airport}').onTime} unit="%" warnBelow={${limit}} />
`

/** A platform that things happen on, and somebody who looks after these documents. */
async function watching(t: TestContext, ...documents: Watched[]) {
  t.mock.timers.enable({ apis: ['Date'], now: 0 })
  const data: { Event: Event[]; Airport: { name: string; onTime: number }[] } = {
    Event: [{ title: 'Fog', airport: 'London', wait: 12 }],
    Airport: [
      { name: 'London', onTime: 84 },
      { name: 'Tokyo', onTime: 91 },
    ],
  }
  const state = { data, down: new Set<string>(), asked: [] as string[] }
  const opened: Surface[] = []
  const watch = new Watch({
    open: (query) => {
      const surface = new Surface({ catalog, query })
      opened.push(surface)
      return surface
    },
    query: async (source: string, _params: Json) => {
      state.asked.push(source)
      if (state.down.has(source)) throw new Error('offline')
      return structuredClone(data[source as 'Event'])
    },
    marks: (store) => marksIn(store, 'en', { formatIn, beyond }),
  })
  t.after(() => watch.close())
  const said = (alarms: Alarm[]) =>
    alarms.map((a) => `${a.level} ${a.title}: ${a.note} (${a.pictures.map((p) => p ?? 'screen').join(', ')})`)
  /** Some minutes later. */
  const look = async (minutes = 1) => {
    t.mock.timers.setTime(Date.now() + minutes * 60_000)
    return said(await watch.look())
  }
  await watch.follow(documents)
  return { ...state, watch, look, opened }
}

test('how things are is no news, what gets worse is, and only once', async (t) => {
  const { data, look } = await watching(t, { source: list() })
  assert.deepEqual(await look(), [])
  data.Event.push({ title: 'Snow', airport: 'Oslo', wait: 30 }, { title: 'Calm', airport: 'Rome' })
  assert.deepEqual(await look(), ['warn Snow: Oslo, 30 minutes (screen)'])
  data.Event[1].wait = 35
  assert.deepEqual(await look(), [], 'it only takes longer')
  data.Event[1].tone = 'bad'
  assert.deepEqual(await look(), ['bad Snow: Oslo, 35 minutes (screen)'], 'now it is worse')
  data.Event[1].tone = undefined
  assert.deepEqual(await look(), [])
  data.Event.push({ title: 'Snow', airport: 'Rome', wait: 5 })
  assert.deepEqual(await look(), ['warn Snow: Rome, 5 minutes (screen)'], 'the same somewhere else')
})

test('what goes there and back is said again when it was fine for ten minutes', async (t) => {
  const { data, look } = await watching(t, { source: stat(80, 'London') })
  const read = (onTime: number, minutes?: number) => {
    data.Airport[0].onTime = onTime
    return look(minutes)
  }
  assert.deepEqual(await read(79), ['warn On time: 79%, below 80% (screen)'])
  assert.deepEqual(await read(80), [])
  assert.deepEqual(await read(78, 5), [])
  assert.deepEqual(await read(77, 30), [], 'all the time')
  assert.deepEqual(await read(81), [])
  assert.deepEqual(await read(82, 11), [])
  assert.deepEqual(await read(79), ['warn On time: 79%, below 80% (screen)'])
})

test('one thing in several documents is said once, but the same name of a number means something else in each', async (t) => {
  const { data, look, asked } = await watching(
    t,
    { source: list() },
    { picture: 'a', source: list('Today', '${e.airport}') },
    { picture: 'b', source: stat(80, 'London') },
    { picture: 'c', source: stat(90, 'Tokyo') },
  )
  data.Event.push({ title: 'Snow', airport: 'Oslo', wait: 30 })
  data.Airport[0].onTime = 70
  data.Airport[1].onTime = 85
  asked.length = 0
  assert.deepEqual(await look(), [
    'warn Snow: Oslo, 30 minutes (screen, a)',
    'warn On time: 70%, below 80% (b)',
    'warn On time: 85%, below 90% (c)',
  ])
  assert.deepEqual(asked.toSorted(), ['Airport', 'Event'], 'nothing is read twice')
})

test('the worst comes first', async (t) => {
  const { data, look } = await watching(t, { source: list() })
  data.Event.push({ title: 'Rain', airport: 'Oslo', wait: 3 }, { title: 'Fire', airport: 'Rome', tone: 'bad' })
  assert.deepEqual(
    (await look()).map((said) => said.split(':')[0]),
    ['bad Fire', 'warn Rain'],
  )
})

test('a document is looked after as it was kept', async (t) => {
  const { data, look } = await watching(t, { picture: 'a', source: list(), state: { picked: 'London' } })
  data.Event.push({ title: 'Snow', airport: 'Oslo', wait: 30 }, { title: 'Ice', airport: 'London', wait: 9 })
  assert.deepEqual(await look(), ['warn Ice: London, 9 minutes (a)'])
})

test('data that only comes later, or comes back, has not just happened', async (t) => {
  const { data, look, down, watch } = await watching(t)
  down.add('Event')
  await watch.follow([{ source: list() }])
  assert.deepEqual(await look(), [])
  down.clear()
  assert.deepEqual(await look(), [], 'it is there for the first time')
  data.Event.push({ title: 'Snow', airport: 'Oslo', wait: 30 })
  down.add('Event')
  assert.deepEqual(await look(30), [])
  down.clear()
  assert.deepEqual(await look(), ['warn Snow: Oslo, 30 minutes (screen)'], 'only this is new since the last time')
})

test('it follows what is there, and goes on with what was there before', async (t) => {
  const { data, look, watch, opened } = await watching(t, { source: list() })
  const kept = { picture: 'a', source: list() }
  await watch.follow([{ source: list() }, kept])
  assert.equal(opened.length, 1, 'they are the same')
  data.Event.push({ title: 'Rain', airport: 'Rome', wait: 5 })
  assert.deepEqual(await look(), ['warn Rain: Rome, 5 minutes (screen, a)'], 'and it can be seen in both')
  await watch.follow([{ source: stat(80, 'London') }, kept])
  data.Event.push({ title: 'Snow', airport: 'Oslo', wait: 30 })
  const [alarm] = await watch.look()
  assert.deepEqual([opened.length, alarm.title, alarm.pictures], [2, 'Snow', ['a']])
  assert.equal(watch.isSo(alarm), true)
  data.Event.pop()
  assert.deepEqual(await look(), [])
  assert.equal(watch.isSo(alarm), false, 'it is over')
  await watch.follow([])
  data.Airport[0].onTime = 0
  assert.deepEqual(await look(), [])
})
