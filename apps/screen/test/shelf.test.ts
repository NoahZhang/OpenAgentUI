import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Conversation, type Step, type Writer } from '@openagentui/core'
import type { City } from '../../../examples/city/server/city.ts'
import { cityCatalog } from '../../../examples/city/shared/catalog.ts'
import {
  added,
  changed,
  documentOf,
  EMPTY,
  inTurn,
  nameFor,
  type Picture,
  pictureOf,
  type Shelf,
  stepOf,
  without,
} from '../../../examples/city/shared/shelf.ts'
import { call, folder, settings, start, unique, until, visit } from '../../../examples/city/test/serve.ts'
import { FLIGHTS } from '../flights/kind.ts'
import { inPage } from '../src/in-page.ts'
import { ownScreens } from './own.ts'

const OVERVIEW = FLIGHTS.examples('en')[0]
const LOOK = 'data:image/jpeg;base64,/9j/4AAQ=='

/** A screen, with what a page does to it over HTTP and what it hears of that. */
async function opened(wall: City, name: string, lang = 'en') {
  const page = visit(wall, name, { mode: 'screen', lang })
  await until(() => page.events.length > 0)
  const shelf = (): Shelf =>
    (page.events.findLast((e) => e.t === 'hello' || e.t === 'update') as unknown as { app: { shelf: Shelf } }).app.shelf
  const does = async (method: string, path: string, body: unknown = {}) => {
    const { status, body: said } = await call(wall, `/api/screens/${name}${path}?lang=${lang}`, body, { method })
    return { status, ...said }
  }
  const programs = () => page.events.filter((e) => e.t === 'program' && e.fresh).length
  const shown = () => page.events.findLast((e) => e.t === 'program' && e.fresh) as { state?: unknown }
  return { ...page, shelf, does, programs, shown }
}

test('what is on a screen is kept with what was picked in it, and comes back without a model', async () => {
  const dir = await folder()
  const name = `${unique}-keep`
  const wall = await start(settings(dir), ownScreens)
  const main = await opened(wall, name)
  const other = await opened(wall, name)
  assert.deepEqual(main.shelf(), EMPTY)
  main.port.ask(OVERVIEW.ask)
  await main.finished()
  const { source } = main.steps()[0]

  const all = await main.does('POST', '/pictures', { state: {} })
  const london = await main.does('POST', '/pictures', { state: { picked: 'London' }, look: LOOK })
  assert.deepEqual([all.status, london.status], [200, 200])
  const [first, second] = main.shelf().pictures
  assert.equal(first.title, OVERVIEW.ask)
  assert.equal(first.state, undefined, 'nothing was picked in it')
  assert.deepEqual([second.id, second.title, second.source], [london.id, 'London', source])
  assert.deepEqual([second.state, second.look], [{ picked: 'London' }, LOOK])
  assert.deepEqual(second.data?.[0], { source: 'Airport', params: { sort: '-inbound' } })
  await until(() => other.shelf().pictures.length === 2)

  // Everybody sees it, and it is one step, however many of them are looked at.
  for (const { id } of [first, second]) assert.equal((await other.does('POST', '/show', { id })).status, 200)
  await until(() => main.steps().length === 2 && main.shown().state)
  assert.deepEqual(main.shown().state, { picked: 'London' })
  assert.deepEqual(main.steps()[1], { ask: OVERVIEW.ask, source, by: 'kept', state: { picked: 'London' } })
  main.port.undo()
  await until(() => main.steps().length === 1)
  assert.deepEqual(main.shown().state, {}, 'back to what was there before')

  await main.does('PATCH', '', { title: 'Lobby', seconds: 20 })
  assert.deepEqual([main.shelf().title, main.shelf().seconds], ['Lobby', 20])
  await main.does('POST', '/show', { id: london.id, state: { picked: 'Paris' } })
  await wall.close()

  const back = await opened(await start(settings(dir), ownScreens), name)
  await until(() => back.programs() > 0)
  assert.deepEqual(back.shown().state, { picked: 'Paris' }, 'as it was on the page that has shown it')
  assert.deepEqual(back.shelf(), { ...main.shelf() })
  await back.does('PATCH', '', { seconds: 0 })
  assert.equal(back.shelf().seconds, undefined)
  assert.equal(back.shelf().title, 'Lobby')
})

test('kept pictures can be named, put into another order, left out, replaced and dropped', async () => {
  const wall = await start(settings(await folder()), ownScreens)
  const main = await opened(wall, `${unique}-order`)
  main.port.ask(OVERVIEW.ask)
  await main.finished()
  const ids: string[] = []
  for (const title of ['A', 'B', 'C']) ids.push((await main.does('POST', '/pictures', { title })).id)
  const titles = () =>
    main
      .shelf()
      .pictures.map((p) => p.title)
      .join('')
  assert.equal(titles(), 'ABC')
  const [a, b, c] = ids
  await main.does('PATCH', `/pictures/${c}`, { to: 0 })
  assert.equal(titles(), 'CAB')
  await main.does('PATCH', `/pictures/${a}`, { title: ' Paris ', rests: true })
  assert.equal(titles(), 'CParisB')
  assert.equal(main.shelf().pictures[1].rests, true)
  await main.does('PATCH', `/pictures/${a}`, { rests: false })
  assert.equal('rests' in main.shelf().pictures[1], false)

  main.port.ask(FLIGHTS.examples('en').find((e) => e.id === 'ontime')!.ask)
  await main.finished(2)
  await main.does('PATCH', `/pictures/${a}`, { now: { look: LOOK } })
  assert.equal(main.shelf().pictures[1].source, main.steps()[1].source)
  assert.deepEqual([main.shelf().pictures[1].title, main.shelf().pictures[1].look], ['Paris', LOOK])
  await main.does('DELETE', `/pictures/${b}`)
  assert.equal(titles(), 'CParis')

  for (const [method, path, body, status] of [
    ['PATCH', `/pictures/${b}`, { title: 'D' }, 404],
    ['POST', '/show', { id: b }, 404],
    ['PATCH', `/pictures/${a}`, { title: '  ' }, 400],
    ['POST', '/pictures', { look: 'javascript:alert(1)' }, 400],
    ['POST', '/pictures', { look: 'data:image/svg+xml;base64,PHN2Zz4=' }, 400],
    ['PATCH', '', { seconds: -1 }, 400],
    ['PUT', '', {}, 405],
  ] as const)
    assert.equal((await main.does(method, path, body)).status, status, `${method} ${path} ${JSON.stringify(body)}`)
  assert.equal(titles(), 'CParis')
})

test('a new screen begins empty or as a copy, is found by its name, and is deleted when nobody looks', async () => {
  const dir = await folder()
  const wall = await start(settings(dir, { opening: undefined }), ownScreens)
  const list = async (from = wall): Promise<any[]> => (await call(from, '/api/screens')).body.screens
  const make = async (body: unknown) => call(wall, '/api/screens?lang=en', body)
  const main = await opened(wall, `${unique}-from`)
  await main.finished()
  await main.does('POST', '/pictures', { state: { picked: 'London' } })
  await main.does('PATCH', '', { title: 'Main hall', seconds: 30 })

  const title = `Arrivals ${unique}`
  const blank = (await make({ title })).body.screen
  assert.equal(blank, `arrivals-${unique}`)
  assert.equal((await make({ title })).body.screen, `${blank}-2`, 'another one of the same name')
  const empty = await opened(wall, blank)
  assert.equal(empty.steps().length, 1, 'nobody is asked to draw anything on it')
  assert.deepEqual([empty.steps()[0].by, empty.steps()[0].source], ['hand', FLIGHTS.blank])
  assert.deepEqual(empty.shelf(), { title, pictures: [] })

  const copy = (await make({ title: '大厅', copy: `${unique}-from`, state: { picked: 'Paris' } })).body.screen
  assert.match(copy, /^screen(-\d+)?$/, 'a name for the address')
  const second = await opened(wall, copy)
  assert.deepEqual(second.steps(), [{ ...main.steps()[0], by: 'kept', state: { picked: 'Paris' } }])
  assert.deepEqual(second.shelf(), { ...main.shelf(), title: '大厅' })
  await second.does('POST', '/pictures', { title: 'Only here' })
  assert.equal(main.shelf().pictures.length, 1, 'from there on each of them is its own')

  const found = (await list()).find((s) => s.screen === copy)
  assert.deepEqual([found.title, found.open], ['大厅', true])
  assert.equal((await list()).find((s) => s.screen === `${blank}-2`).open, false)
  assert.equal((await second.does('DELETE', '')).status, 409, 'somebody looks at it')
  second.port.close()
  await until(async () => (await second.does('DELETE', '')).status === 200)
  assert.equal(
    (await list()).some((s) => s.screen === copy),
    false,
  )

  assert.equal((await make({ title: '' })).status, 400)
  // Nothing comes into being by a mistake.
  for (const [method, path] of [
    ['PATCH', ''],
    ['POST', '/pictures'],
    ['POST', '/show'],
  ])
    assert.equal((await call(wall, `/api/screens/${unique}-nowhere${path}`, { title: 'x' }, { method })).status, 404)
  assert.equal((await make({ title: 'x', copy: `${unique}-nowhere` })).status, 404)
  assert.equal(
    (await list()).some((s) => s.screen.endsWith('nowhere')),
    false,
  )
  assert.match((await make({ title: 'Main' })).body.screen, /^main-\d+$/, 'the usual one has that name')
  // In another language it is another screen, but it hangs in the same place.
  assert.equal((await opened(wall, blank, 'zh-CN')).shelf().title, title)
})

test('there are as many screens as anybody needs, and not more', async () => {
  const dir = await folder()
  const kinds = { city: { ...ownScreens.kinds.city, id: `many-${unique}` } } // or the other tests would find no place
  const wall = await start(settings(dir, { opening: undefined }), { ...ownScreens, kinds })
  const make = (n: number) => call(wall, '/api/screens?about=city', { title: `${unique} ${n}` })
  let made = 0
  while ((await make(made)).status === 200) made++
  assert.equal(made, 50)
  assert.match((await make(99)).body.error, /50 screens/)
  // Not by an address either. Those that are there can still be opened.
  const knock = (name: string) =>
    new Promise<string>((done) => {
      const c = new WebSocket(`ws://127.0.0.1:${wall.port}/ws?screen=${name}&about=city&lang=en`)
      c.onopen = () => (c.close(), done('open'))
      c.onerror = () => done('refused')
    })
  assert.equal(await knock(`${unique}-more`), 'refused')
  assert.equal(await knock(`${unique}-3`), 'open')
  assert.equal((await call(wall, `/api/screens/${unique}-0?about=city`, {}, { method: 'DELETE' })).status, 200)
  assert.equal(await knock(`${unique}-more`), 'open')
})

test('only pages of ours may do any of this', async () => {
  const wall = await start(settings(await folder()), ownScreens)
  const name = `${unique}-ours`
  const main = await opened(wall, name)
  main.port.ask(OVERVIEW.ask)
  await main.finished()
  for (const headers of [{ origin: 'https://example.org' }, { origin: '' }, { origin: 'null' }])
    for (const [method, path] of [
      ['POST', '/api/screens'],
      ['PATCH', `/api/screens/${name}`],
      ['DELETE', `/api/screens/${name}`],
      ['POST', `/api/screens/${name}/pictures`],
      ['POST', `/api/screens/${name}/show`],
    ])
      assert.equal((await call(wall, path, { title: 'x' }, { method, ...headers })).status, 403, `${method} ${path}`)
  assert.deepEqual(main.shelf(), EMPTY)
})

test('a picture that is shown while an answer is written ends the answer, and nothing is lost', async () => {
  let go = () => {}
  const write: Writer = async function* () {
    yield '## Half of it\n\n<Scene>\n</Scene>\n'
    await new Promise<void>((done) => (go = done))
    yield 'never'
  }
  const wall = await start(settings(await folder()), { ...ownScreens, write })
  const main = await opened(wall, `${unique}-while`)
  main.port.ask(OVERVIEW.ask)
  await main.finished()
  const { id } = await main.does('POST', '/pictures')
  main.port.ask('Something else')
  await until(() => main.events.some((e) => e.t === 'text' && e.delta.includes('Half')))
  assert.equal((await main.does('POST', '/show', { id })).status, 200)
  go()
  await until(() => main.steps().length === 3)
  assert.deepEqual(
    main.steps().map((s) => s.by),
    ['prepared', 'model', 'kept'],
  )
})

const document = { ask: 'Flights now', source: '## A\n' }
const picture = (id: string, more: Partial<Picture> = {}): Picture => ({ id, title: id, ...document, ...more })

test('a name for a picture comes from what was picked, and is not something out of the code', () => {
  const named = (state: Picture['state'], shelf = EMPTY) => nameFor({ ...document, state }, shelf)
  assert.equal(named(undefined), 'Flights now')
  assert.equal(named({ picked: null, rate: 3 }), 'Flights now')
  assert.equal(named({ metric: 'industryGrowth' }), 'Flights now')
  assert.equal(named({ metric: 'gdp', picked: '伦敦' }), '伦敦')
  assert.equal(named({ picked: 'New York' }), 'New York')
  const taken = (...titles: string[]) => ({ pictures: titles.map((title) => picture(title)) })
  assert.equal(named({ picked: 'New York' }, taken('New York')), 'Flights now')
  assert.equal(named({ picked: 'New York' }, taken('New York', 'Flights now', 'New York 2')), 'New York 3')
  assert.equal(named(undefined, taken('Flights now')), 'Flights now 2')
  assert.equal(nameFor({ ...document, ask: 'x'.repeat(200) }, EMPTY).length, 56)
  assert.equal(nameFor({ ...document, ask: ' ' }, EMPTY), '')
})

test('what is kept of a document is what the page says is set in it, and what it reads', () => {
  const outline = () => ({ blocks: [], data: [{ name: 'rows', source: 'Airport' }], inputs: [], actions: [] })
  const steps: Step[] = [
    { ask: 'Flights now', source: 's', by: 'model', state: { rate: 8 } },
    { ask: 'Arranged by hand', source: 't', by: 'hand', state: { rate: 9 } },
  ]
  const data = [{ source: 'Airport' }]
  assert.deepEqual(documentOf(steps, outline, { state: { picked: 'Rome' }, look: LOOK }), {
    ask: 'Flights now',
    source: 't',
    state: { picked: 'Rome' },
    data,
    look: LOOK,
  })
  assert.equal(documentOf(steps, outline, { state: {} })!.state, undefined, 'whatever was set in it before')
  assert.deepEqual(documentOf(steps, outline)!.state, { rate: 9 }, 'or as it was, where the page does not say')
  assert.equal(documentOf([], outline), undefined)
  const kept = { ...document, state: { rate: 9 } }
  assert.deepEqual(stepOf(kept), kept)
  assert.deepEqual(stepOf(kept, {}).state, {})
  assert.deepEqual(stepOf(document).state, {}, 'it begins as it was, and not with what people have set since')
})

test('a kept picture is known by its document and by all that is set in it', () => {
  const shelf: Shelf = { pictures: [picture('a'), picture('b', { state: { picked: 'x', rate: 1 } })] }
  const at = (source: string | undefined, state?: Picture['state']) => pictureOf(shelf, source, state)?.id
  assert.equal(at('## A\n'), 'a')
  assert.equal(at('## A\n', { rate: 1, picked: 'x' }), 'b')
  assert.equal(at('## A\n', { rate: 2 }), undefined)
  assert.equal(at('## B\n'), undefined)
  assert.equal(at(undefined), undefined)
})

test('pictures take turns only when that is switched on, and those that rest are left out', () => {
  const { shelf } = added({ pictures: [picture('a'), picture('b')] }, 'C', document)
  assert.deepEqual(inTurn(shelf), [])
  const on = { ...changed(shelf, 'a', { rests: true })!, seconds: 20 }
  assert.deepEqual(
    inTurn(on).map((p) => p.title),
    ['b', 'C'],
  )
  assert.equal(without(on, 'b').pictures.length, 2)
  assert.equal(changed(shelf, 'nope', { title: 'x' }), undefined)
  const now = { ask: 'New', source: '## New\n' }
  const replaced = changed(changed(shelf, 'b', { rests: true })!, 'b', { now })!.pictures[1]
  assert.deepEqual(replaced, { id: 'b', title: 'b', ...now, rests: true }, 'only the document is another one')
})

test('a page without a server keeps its pictures in the browser', async () => {
  const stored = new Map<string, string>()
  const before = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => void stored.set(key, value),
    },
  })
  try {
    const { ontology, query } = FLIGHTS.sample!('en')
    const catalog = cityCatalog(ontology, 'en', FLIGHTS)
    const open = () => {
      const talk = new Conversation({
        catalog,
        system: '',
        app: { ontology, sample: true } as never,
        prepared: FLIGHTS.examples('en'),
        read: async (source, params) => query(source, params as never),
        pace: 0,
      })
      const keeping = inPage(talk, 'shelf-test', () => catalog)
      const apps: any[] = []
      const leave = talk.join((e) => (e.t === 'hello' || e.t === 'update') && apps.push(e.app))
      return {
        talk,
        keeping,
        leave,
        app: () => apps.at(-1),
        titles: () =>
          apps
            .at(-1)
            .shelf.pictures.map((p: Picture) => p.title)
            .join(' '),
      }
    }
    const page = open()
    await null
    assert.deepEqual([page.app().sample, page.app().shelf], [true, EMPTY])
    page.talk.update({ app: { ontology, sample: true, search: true } as never })
    await null
    assert.deepEqual([page.app().search, page.app().shelf], [true, EMPTY], 'also after something else has changed')
    assert.equal(await page.keeping.keep({}), '', 'there is nothing to keep yet')
    page.talk.ask(OVERVIEW.ask)
    await page.talk.settled()
    const all = await page.keeping.keep({ state: {}, look: LOOK })
    const paris = await page.keeping.keep({ state: { picked: 'Paris' } })
    assert.equal(page.titles(), `${OVERVIEW.ask} Paris`)
    await page.keeping.change(all, { title: 'All', to: 1 })
    await page.keeping.turns(20)
    assert.equal(page.titles(), 'Paris All')
    await page.keeping.show(paris)
    await page.keeping.show(all, { picked: 'Rome' })
    assert.deepEqual(
      page.talk.steps.map(({ by, state }) => [by, state]),
      [
        ['prepared', undefined],
        ['kept', { picked: 'Rome' }],
      ],
    )
    await page.keeping.change(paris, { now: { state: { picked: 'Rome' } } })
    assert.deepEqual(page.app().shelf.pictures[0].state, { picked: 'Rome' })
    assert.equal(page.keeping.screens, undefined)
    page.leave()

    const again = open()
    await null
    assert.deepEqual(again.app().shelf, page.app().shelf, 'and they are there the next time')
    assert.equal(again.app().shelf.seconds, 20)
    await again.keeping.drop(paris)
    await again.keeping.turns(0)
    assert.equal(again.titles(), 'All')
    assert.equal(again.app().shelf.seconds, undefined)
    stored.set('city-shelf-test', '{"pictures":')
    const broken = open()
    await null
    assert.deepEqual(broken.app().shelf, EMPTY, 'whatever may stand there')
  } finally {
    if (before) Object.defineProperty(globalThis, 'localStorage', before)
    else Reflect.deleteProperty(globalThis, 'localStorage')
  }
})
