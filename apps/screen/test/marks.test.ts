import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { UiStore } from '@openagentui/core'
import { play, walk } from '../../../examples/city/test/play.ts'
import { beyond } from '../../../packages/react/src/changes.ts'
import { formatIn } from '../../../packages/react/src/format.ts'
import { routeOf as routeOnMap } from '../city/stops.ts'
import { FLIGHTS } from '../flights/kind.ts'
import { routeOf as routeOnGlobe } from '../flights/stops.ts'
import type { Subject } from '../shared/subject.ts'
import { marksIn } from '../src/marks.ts'
import type { Route } from '../src/tour.ts'
import { SUBJECTS } from '../subjects.ts'

const marks = (store: UiStore, language = 'en') => marksIn(store, language, { formatIn, beyond })
const drawn = (source: string, language = 'en') => {
  const { store, problems } = play(language, source, undefined, FLIGHTS)
  assert.deepEqual(
    problems().filter((d) => d.level === 'error'),
    [],
  )
  return marks(store, language)
}
const screen = (rest: string) => `<Scene>\n<Globe places={useData('Airport')} />\n</Scene>\n\n${rest}\n`

const EVERYTHING = screen(`<Top>
  <Stat label="On time" value={79.4} digits={0} unit="%" warnBelow={80} />
  <Stat label="Delay" value={9} unit="min" warnAbove={15} />
</Top>

<Left>
<Panel title="Watch out">
<List items={[
  { title: 'Fog', note: 'London, 12 minutes', tag: 'open', tone: 'warn', airport: 'London' },
  { title: 'Calm', note: 'Paris', tone: 'good' },
]} />
</Panel>
<Panel title="Before take-off">
<Steps items={[{ title: 'Load', status: 'done' }, { title: 'Fuel', note: 'No truck', status: 'failed' }]} />
</Panel>
</Left>

<Right>
<Panel title="More">
<Meter label="Runway" value={93} tone="bad" />
<Callout tone="warn" title="Strike">Nobody works in Rome.</Callout>
<Row><Text>Paris</Text><Badge tone="bad">late</Badge></Row>
</Panel>
</Right>`)

test('a document says itself what is out of order, how much, and where', () => {
  assert.deepEqual(
    drawn(EVERYTHING).map((m) => [m.level, m.title, m.note, m.in && `${m.in.side} ${m.in.at}`]),
    [
      ['warn', 'On time', '79%, below 80%', undefined],
      ['warn', 'Fog', 'London, 12 minutes', 'Left 0'],
      ['bad', 'Fuel', 'No truck', 'Left 1'],
      ['bad', 'Runway', '93%', 'Right 0'],
      ['warn', 'Strike', 'Nobody works in Rome.', 'Right 0'],
      ['bad', 'Paris late', undefined, 'Right 0'],
    ],
  )
  assert.equal(drawn(EVERYTHING, 'zh-CN')[0].note, '79%，低于 80%')
})

test('with other numbers in it, it is still the same, and nothing else is', () => {
  const list = (...items: object[]) =>
    drawn(screen(`<Right>\n<Panel title="Now">\n<List items={${JSON.stringify(items)}} />\n</Panel>\n</Right>`)).map(
      (m) => m.key,
    )
  const fog = { title: 'Fog', note: 'London, 12 minutes until 15:30', tone: 'warn' }
  const [key] = list(fog)
  assert.deepEqual(list({ ...fog, note: 'London, 1,040.5 minutes until 16:05' }), [key])
  assert.deepEqual(list({ ...fog, tone: 'bad' }), [key], 'how bad it is does not belong to it')
  assert.notDeepEqual(list({ ...fog, note: 'Paris, 12 minutes until 15:30' }), [key])
  assert.notDeepEqual(list({ ...fog, note: 'London, closed' }), [key])
  assert.equal(list({ ...fog, id: 'a' }, { ...fog, id: 'b' }).length, 2, 'two that read the same')
  assert.equal(list(fog, { ...fog, tone: 'bad' }).length, 1)
})

test('a number belongs to its panel, and one without a value is none', () => {
  const stat = (value: string) => `<Stat label="On time" value={${value}} unit="%" warnBelow={80} />`
  const found = drawn(
    screen(
      `<Left>\n<Panel title="Paris">\n${stat('70')}\n</Panel>\n<Panel title="Rome">\n${stat('60')}\n</Panel>\n</Left>`,
    ),
  )
  assert.deepEqual(
    found.map((m) => [m.key, m.number]),
    [
      ['Paris|On time|', true],
      ['Rome|On time|', true],
    ],
  )
  assert.deepEqual(drawn(screen(`<Top>\n${stat("useData('Airport').length ? 80 : 0")}\n</Top>`)), [])
})

for (const [name, subject] of Object.entries<Subject>(SUBJECTS))
  test(`${name}: whatever has happened in a prepared picture is a place in its scene`, () => {
    let count = 0
    for (const language of ['en', 'zh-CN']) {
      const examples = subject.examples(language)
      for (const { id, base, answer } of examples) {
        const { store } = play(language, answer, examples.find((e) => e.id === base)?.answer, subject)
        const [scene] = [...walk(store)].filter(({ type }) => ['Globe', 'CityMap'].includes(type))
        if (!scene) continue
        const route: Route = scene.type === 'Globe' ? routeOnGlobe(scene.props) : routeOnMap(scene.props)
        for (const { title, names, number } of marks(store, language)) {
          if (number) continue // it is about all of it
          assert.ok(route.find!(names)?.name, `${language} ${id}: ${title}`)
          count++
        }
      }
    }
    assert.ok(count > 0, 'there is something to say')
  })
