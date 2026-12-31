import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { test } from 'node:test'
import type { Writer } from '@openagentui/core'
import type { City } from '../../../examples/city/server/city.ts'
import { chatExamples } from '../../../examples/city/shared/sample/examples.ts'
import { call, folder, settings, start, unique, until, visit } from '../../../examples/city/test/serve.ts'
import { CITY } from '../city/kind.ts'
import { FLIGHTS } from '../flights/kind.ts'
import { SCREEN_SOURCES } from '../server/sources.ts'
import { steady } from '../src/steady.ts'
import { SUBJECTS } from '../subjects.ts'
import { ownScreens } from './own.ts'

const EXAMPLES = CITY.examples('en')
const OVERVIEW = EXAMPLES[0]
const GOALS = EXAMPLES.find((e) => e.id === 'overview-goals')!
const usual = { mode: 'screen' }
const screen = { ...usual, about: 'city' }
/** Whether anybody opens to somebody who comes with this address. */
const knock = ({ port }: City, query: string) =>
  new Promise<'open' | 'refused'>((done) => {
    const c = new WebSocket(`ws://127.0.0.1:${port}/ws?${query}`)
    c.onopen = () => {
      c.close()
      done('open')
    }
    c.onerror = () => done('refused')
  })

test('it opens on something, and keeps to itself in a database that others use, too', async () => {
  const dir = await folder()
  const name = `${unique}-open`
  const open = () => start(settings(dir, { opening: undefined }), ownScreens)
  const wall = await open()
  const first = visit(wall, name, screen)
  await first.finished()
  assert.equal(first.steps()[0].ask, OVERVIEW.ask)
  assert.match(first.steps()[0].source, /<Scene>/)
  assert.equal((await call(wall, '/api/health')).body.app, 'openagentui-screen')

  // A screen of the same name about something else is another one. Flights are what it is usually about.
  const flights = visit(wall, name, usual)
  const same = visit(wall, name, { ...usual, about: 'flights' })
  await flights.finished()
  await until(() => same.steps().length > 0)
  assert.equal(flights.steps()[0].ask, FLIGHTS.examples('en')[0].ask)
  assert.deepEqual(same.steps(), flights.steps())
  assert.equal(first.steps().length, 1)
  await wall.close()

  // A chat of the same name, about the same city, is something else.
  const city = await start(settings(dir))
  const chat = visit(city, name)
  await until(() => chat.events.length > 0)
  assert.equal(chat.steps().length, 0)
  const { ask } = chatExamples('en')[0]
  chat.port.ask(ask)
  await chat.finished()
  await city.close()

  const later = await open()
  const again = visit(later, name, screen)
  const flying = visit(later, name, usual)
  await until(() => again.events.length > 0 && flying.events.length > 0)
  assert.deepEqual(again.steps(), first.steps(), 'and it is still there')
  assert.deepEqual(flying.steps(), flights.steps())
})

test('made-up data goes on by itself, and is read as often as something happens in it', async (t) => {
  const wall = await start(settings(await folder(), { refresh: 60 }), ownScreens)
  const refreshes = async (query: Record<string, string>) => {
    const { events, port } = visit(wall, `${unique}-moves`, query)
    await until(() => events.length > 0)
    const [hello] = events
    return { port, refresh: hello.t === 'hello' && (hello.app as { refresh: number }).refresh }
  }
  assert.equal((await refreshes(screen)).refresh, 60, 'nothing happens in the city')
  const { port, refresh } = await refreshes(usual)
  assert.equal(refresh, 20)
  const latest = async () => ((await port.query('Event', {})) as { airport: string }[])[0].airport
  assert.equal(await latest(), 'Delhi')
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() + 60_000 })
  assert.equal(await latest(), 'Tokyo')
})

test('what a screen is about decides its data, and nobody gets something else than what they asked for', async () => {
  const wall = await start(settings(await folder()), ownScreens)
  const health = async (about: string, lang = 'en') => (await call(wall, `/api/health?lang=${lang}${about}`)).body
  assert.equal((await health('')).ontology, 'Flights around the world')
  assert.equal((await health('', 'zh-CN')).ontology, '全球航班')
  assert.equal((await health('&about=city')).ontology, 'Seaward City')
  for (const other of ['weather', '', 'constructor']) {
    assert.equal((await call(wall, `/api/health?about=${other}`)).status, 404, other)
    assert.equal(await knock(wall, `screen=main&about=${other}`), 'refused', other)
  }

  const name = `${unique}-e`
  const flights = visit(wall, name, usual)
  flights.port.ask(FLIGHTS.examples('en')[0].ask)
  await flights.finished()
  const listed = async (about: string) =>
    (await call(wall, `/api/screens${about}`)).body.screens.some((s: any) => s.screen === name)
  await until(() => listed('?uses=Airport'))
  assert.equal(await listed('?about=city'), false, 'the lists are separate, too')
})

test('a screen can be changed and taken back, and is found by the data it shows', async () => {
  const dir = await folder()
  const name = `${unique}-a`
  const wall = await start(settings(dir), ownScreens)
  const main = visit(wall, name, screen)
  const using = async (type: string) =>
    (await call(wall, `/api/screens?about=city&uses=${type}`)).body.screens.find((s: any) => s.screen === name)
  main.port.ask(OVERVIEW.ask)
  await main.finished()
  const listed = await until(() => using('Enterprise'))
  assert.equal(listed.ask, OVERVIEW.ask)
  assert.deepEqual(
    listed.outline.inputs.map((i: any) => i.name),
    ['metric', 'picked'],
  )
  assert.equal(await using('Indicator'), undefined)

  // Change it, take it back, change it again.
  main.port.ask(GOALS.ask)
  await main.finished(2)
  await until(() => using('Indicator'))
  main.port.undo()
  await main.finished(3)
  await until(async () => !(await using('Indicator')))
  main.port.ask(GOALS.ask)
  await main.finished(4)
  await until(() => using('Indicator'))
  await wall.close()

  const back = visit(await start(settings(dir), ownScreens), name, screen)
  await until(() => back.events.some((e) => e.t === 'program'))
  assert.deepEqual(
    back.steps().map((s) => s.ask),
    [OVERVIEW.ask, GOALS.ask],
  )
  assert.match(back.steps()[1].source, /<Panel title="Quality of life"/)
})

test('the model hears what a screen has to say about the places, and only the repaired one is kept', async () => {
  const good = `<script>\nconst rows = useData('District')\n</script>\n\n## Where it is made\n\n<Scene>\n  <CityMap regions={rows} height="gdp" />\n</Scene>\n`
  const answers = [good.replace(/<\/?Scene>\n/g, ''), good]
  const asked: string[] = []
  const write: Writer = async function* ({ system, turns }) {
    asked.push(turns.at(-1)!.content)
    assert.match(system, /<Scene>/)
    assert.match(system, /gdp: number \(GDP, in \$m\)/)
    yield answers.shift()!
  }
  const name = `${unique}-b`
  const wall = await start(settings(await folder()), { ...ownScreens, write })
  const main = visit(wall, name, screen)
  steady(main.port).join(() => {}) // what the page does
  main.port.ask('Where is it made?')
  await main.finished(2)
  assert.match(asked[1], /Scene/)
  assert.deepEqual(
    main.steps().map((s) => s.source),
    [good],
  )
  const row = await until(async () =>
    (await call(wall, '/api/screens?about=city')).body.screens.find((s: any) => s.screen === name),
  )
  assert.deepEqual(
    row.outline.data.map((d: any) => d.source),
    ['District'],
  )
})

test('screens are separate, names are checked, and there are no chats here', async () => {
  const wall = await start(settings(await folder()), ownScreens)
  const a = visit(wall, `${unique}-c`, screen)
  const b = visit(wall, `${unique}-d`, screen)
  a.port.ask(OVERVIEW.ask)
  await a.finished()
  assert.equal(
    b.events.some((e) => e.t === 'program'),
    false,
  )
  assert.equal(await knock(wall, `screen=${encodeURIComponent("x'; drop table talk")}`), 'refused')
  assert.equal(await knock(wall, 'chat=main'), 'refused')
  assert.equal((await call(wall, '/api/chats')).status, 404)
})

test('everything the page is built from is where it is looked for', () => {
  for (const path of SCREEN_SOURCES) assert.ok(existsSync(path), path)
  // Otherwise a change there would not reach a page that was built before.
  for (const name of Object.keys(SUBJECTS)) assert.ok(SCREEN_SOURCES.includes(`apps/screen/${name}`), name)
})
