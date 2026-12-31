import assert from 'node:assert/strict'
import { readFile, stat, writeFile } from 'node:fs/promises'
import { connect as dial } from 'node:net'
import type { NetworkInterfaceInfo } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { WebSocket } from 'ws'
import type { City } from '../../../examples/city/server/city.ts'
import { call, cleanup, folder, settings, start, until } from '../../../examples/city/test/serve.ts'
import { addressesOf, type RemoteOptions, remoteControl } from '../server/remote.ts'
import type { Errand, FromPhone, FromWall, Invitation, ToPhone, ToWall } from '../shared/remote.ts'
import { paced } from '../src/remote/paced.ts'
import { ownScreens } from './own.ts'

const WALL = 'wall-0123456789abcdefghij'
/** The big screen on this computer, with an entrance for phones that nobody else can reach. */
const wallWith = async (dir: string, own: Partial<RemoteOptions> = {}): Promise<City> =>
  start(settings(dir), {
    ...ownScreens,
    also: remoteControl({ file: join(dir, 'phones.json'), host: '127.0.0.1', ...own }),
  })

/** One end of the line. What has arrived is in `heard`. */
function connect<To, From extends { t: string }>(address: string, origin = address.replace(/^ws/, 'http')) {
  const ws = new WebSocket(new URL('/remote', address), { origin: new URL(origin).origin })
  const heard: From[] = []
  const state = { open: false, over: false }
  ws.on('open', () => (state.open = true))
  ws.on('message', (raw) => heard.push(JSON.parse(String(raw))))
  ws.on('close', () => (state.over = true))
  ws.on('error', () => (state.over = true))
  cleanup.push(() => ws.terminate())
  return {
    heard,
    state,
    ws,
    say: async (m: To) => {
      await until(() => state.open || state.over)
      ws.send(JSON.stringify(m))
    },
    last: () => heard.at(-1),
    /** The next one of this sort, or the last one that has come already. */
    get: <T extends From['t']>(t: T) =>
      until(() => heard.findLast((m) => m.t === t)) as Promise<Extract<From, { t: T }>>,
  }
}
const screenAt = async ({ port }: City, id = WALL) => {
  const line = connect<FromWall, ToWall>(`ws://127.0.0.1:${port}`)
  await line.say({ t: 'wall', id })
  await until(() => line.heard.length)
  return line
}
const phoneAt = (address: string) => connect<FromPhone, ToPhone>(address.replace(/^http/, 'ws'))
const invite = async (city: City, wall = WALL) => {
  const { status, body } = await call(city, '/api/remote', { wall })
  assert.equal(status, 200, JSON.stringify(body))
  return body as Invitation
}
const pairs = async (city: City, wall = WALL) => {
  const { code, addresses } = await invite(city, wall)
  const phone = phoneAt(addresses[0])
  await phone.say({ t: 'pair', code, name: 'iPhone' })
  const { token } = await phone.get('paired')
  return { phone, token, code, address: addresses[0] }
}
const board = (title: string, pictures: { id: string; title: string }[] = []) =>
  ({ t: 'board', board: { title, pictures } }) as unknown as FromWall
const PICTURE = { t: 'look', id: 'p1', look: 'data:image/jpeg;base64,AAAA' } as const

test('a phone gets in with a code that works once, and says what the screen should do', async () => {
  const dir = await folder()
  const city = await wallWith(dir)
  const screen = await screenAt(city)
  assert.deepEqual(screen.last(), { t: 'phones', phones: [] })
  await screen.say(board('Flights', [{ id: 'p1', title: 'London' }]))
  await screen.say(PICTURE)

  const { phone, token, code, address } = await pairs(city)
  assert.deepEqual((await phone.get('board')).board.title, 'Flights', 'it gets to know at once what is there')
  assert.deepEqual(await phone.get('look'), PICTURE)
  const [there] = (await screen.get('phones')).phones
  assert.deepEqual([there.name, there.here], ['iPhone', true])

  const errands: Errand[] = [
    { do: 'pick', name: 'London' },
    { do: 'pick', name: null },
    { do: 'look', view: { lng: 1.5, lat: 2, zoom: 1 } },
    { do: 'set', id: 'u3', value: ['a', 'b'] },
    { do: 'ask', text: 'What is in the air?' },
    { do: 'play', on: true },
  ]
  for (const errand of errands) await phone.say({ t: 'do', errand })
  await until(() => screen.heard.filter((m) => m.t === 'do').length === errands.length)
  assert.deepEqual(
    screen.heard.flatMap((m) => (m.t === 'do' ? [m.errand] : [])),
    errands,
  )
  await screen.say({ t: 'view', view: { lng: 3, lat: 4 } })
  assert.deepEqual((await phone.get('view')).view, { lng: 3, lat: 4 })

  const second = phoneAt(address)
  await second.say({ t: 'pair', code, name: 'Somebody else' })
  await second.get('unknown')
  await until(() => second.state.over)

  // Nothing in the file lets anybody in, and nobody else may read it.
  await until(async () => (await readFile(join(dir, 'phones.json'), 'utf8').catch(() => '')).includes('iPhone'))
  assert.doesNotMatch(await readFile(join(dir, 'phones.json'), 'utf8'), new RegExp(token))
  if (process.platform !== 'win32') assert.equal((await stat(join(dir, 'phones.json'))).mode & 0o077, 0)
})

test('it finds the way back: after a while, and after the server was started again', async () => {
  const dir = await folder()
  const port = 20_000 + Math.floor(Math.random() * 20_000)
  let city = await wallWith(dir, { port })
  let screen = await screenAt(city)
  const { phone, token, address } = await pairs(city)
  phone.ws.close()
  await until(() => {
    const m = screen.last()
    return m?.t === 'phones' && !m.phones[0].here
  })
  const again = phoneAt(address)
  await again.say({ t: 'phone', token })
  await until(() => {
    const m = screen.last()
    return m?.t === 'phones' && m.phones[0].here
  })
  await screen.say(board('Flights'))
  await again.get('board')
  assert.ok(!again.heard.some((m) => m.t === 'away'), 'the screen was there all the time')
  screen.ws.close()
  await until(() => again.last()?.t === 'away')
  await city.close()
  await until(() => again.state.over)

  city = await wallWith(dir, { port })
  screen = await screenAt(city)
  await until(() => fetch(address).then(() => true, () => false)) // biome-ignore format: one line
  const later = phoneAt(address)
  await later.say({ t: 'phone', token })
  await screen.say(board('Later'))
  assert.equal((await later.get('board')).board.title, 'Later')
})

test('a phone that reads another code is still one phone', async () => {
  const city = await wallWith(await folder())
  const screen = await screenAt(city)
  const { phone, token } = await pairs(city)
  const { code, addresses } = await invite(city)
  const again = phoneAt(addresses[0])
  await again.say({ t: 'pair', code, name: 'iPhone', token })
  await again.get('paired')
  await until(() => phone.state.over)
  await until(() => {
    const m = screen.last()
    return m?.t === 'phones' && m.phones.length === 1 && m.phones[0].here
  })
})

test('a phone that nobody has used for months does not belong to the screen any more', async () => {
  const dir = await folder()
  const file = join(dir, 'phones.json')
  let city = await wallWith(dir)
  await screenAt(city)
  const { token, address } = await pairs(city)
  await city.close()
  const kept = JSON.parse(await readFile(file, 'utf8'))
  kept[0].seen -= 61 * 24 * 60 * 60 * 1000
  await writeFile(file, JSON.stringify([null, { id: 'x', wall: WALL }, ...kept]))
  city = await wallWith(dir)
  assert.ok(await fetch(address).then(() => false, () => true), 'there is no entrance for it') // biome-ignore format: one line
  await screenAt(city)
  const { addresses } = await invite(city)
  const back = phoneAt(addresses[0])
  await back.say({ t: 'phone', token })
  await back.get('unknown')
})

test('when it is taken away, nothing is left of it, not even the entrance', async () => {
  const city = await wallWith(await folder())
  const screen = await screenAt(city)
  const { phone, token, address } = await pairs(city)
  const [{ id }] = (await screen.get('phones')).phones
  await screen.say({ t: 'drop', phone: id })
  await phone.get('unknown')
  await until(() => phone.state.over)
  await until(() => {
    const m = screen.last()
    return m?.t === 'phones' && !m.phones.length
  })
  await until(() => fetch(address).then(() => false, () => true)) // biome-ignore format: one line

  // The next one opens it again, and what was taken away stays so.
  const other = await pairs(city)
  const back = phoneAt(other.address)
  await back.say({ t: 'phone', token })
  await back.get('unknown')

  // A code that nobody has used is good for nothing once the panel on the screen is closed.
  const { code } = await invite(city)
  await call(city, '/api/remote/over', { code })
  const late = phoneAt(other.address)
  await late.say({ t: 'pair', code, name: 'Late' })
  await late.get('unknown')
})

test('the entrance is open only while there is a screen that phones belong to', async () => {
  const dir = await folder()
  const port = 20_000 + Math.floor(Math.random() * 20_000)
  let city = await wallWith(dir, { port, grace: 0.3 })
  let screen = await screenAt(city)
  const { address } = await pairs(city)
  const isOpen = () => fetch(address).then(() => true, () => false) // biome-ignore format: one line
  screen.ws.close()
  await until(() => screen.state.over)
  screen = await screenAt(city)
  await new Promise((done) => setTimeout(done, 500))
  assert.equal(await isOpen(), true, 'it was only loaded again')
  screen.ws.close()
  await until(async () => !(await isOpen()))
  await city.close()

  // What is written down about others does not open it.
  city = await wallWith(dir, { port })
  await screenAt(city, WALL.toUpperCase())
  await new Promise((done) => setTimeout(done, 200))
  assert.equal(await isOpen(), false)
  await screenAt(city)
  await until(isOpen)
})

test('behind the entrance there is the page for phones, and nothing else', async () => {
  const city = await wallWith(await folder())
  await screenAt(city)
  const { address } = await pairs(city)
  const { port } = new URL(address)
  assert.notEqual(Number(port), city.port)
  const status = async (path: string, how?: RequestInit) => (await fetch(new URL(path, address), how)).status
  for (const path of ['/', '/remote.html', '/assets/x.js']) assert.equal(await status(path), 200, path)
  for (const path of [
    '/index.html',
    '/api/health',
    '/api/settings',
    '/api/remote',
    '/api/screens',
    '/assets/../api/health',
  ])
    assert.equal(await status(path), 404, path)
  assert.equal(await status('/', { method: 'POST' }), 404)
  // Neither the conversation nor a line for a screen.
  const talk = new WebSocket(`ws://127.0.0.1:${port}/ws?screen=main`, { origin: `http://127.0.0.1:${port}` })
  let refused = false
  talk.on('error', () => (refused = true))
  await until(() => refused)
  const wall = connect<FromWall, ToWall>(`ws://127.0.0.1:${port}`)
  await wall.say({ t: 'wall', id: WALL })
  await until(() => wall.state.over)
  assert.ok(!wall.heard.some((m) => m.t === 'phones'))
  const elsewhere = connect<FromPhone, ToPhone>(`ws://127.0.0.1:${port}`, 'https://example.com')
  await until(() => elsewhere.state.over)
  assert.equal(elsewhere.state.open, false, 'a page from elsewhere does not get in')
})

test('what no phone would ever send does not end the server', async () => {
  const city = await wallWith(await folder())
  await screenAt(city)
  const { address } = await pairs(city)
  const door = Number(new URL(address).port)
  const UPGRADE = 'Connection: Upgrade\r\nUpgrade: websocket\r\n'
  /** Gives the first line of the answer, or nothing where the line breaks off before one comes. */
  const send = (port: number, target: string, headers = '', breaksOff = false) =>
    new Promise<string>((done) => {
      const line = dial(port, '127.0.0.1')
      line.on('error', () => {})
      line.on('close', () => done(''))
      line.on('data', (said) => {
        done(String(said).split('\r\n')[0])
        line.destroy()
      })
      line.write(`GET ${target} HTTP/1.1\r\nHost: 127.0.0.1\r\n${headers}\r\n`)
      if (breaksOff) setTimeout(() => line.resetAndDestroy(), 50)
    })
  for (const target of ['//', '//[', 'http://[', '*', '/%', '/assets/%', '/assets/a%2fb.js', '/assets/', '/nothing'])
    for (const headers of ['', UPGRADE])
      assert.equal(await send(door, target, headers), 'HTTP/1.1 404 Not Found', `${target} ${headers}`)
  // Next to the page there may be others who want it, so there is no answer. It breaks off while nobody has taken it.
  assert.equal(await send(city.port, '/nothing', UPGRADE, true), '')
  assert.equal((await fetch(address)).status, 200)
  assert.equal((await call(city, '/api/health')).status, 200)
})

test('a phone can only ask for what there is to ask for, and only its own screen', async () => {
  const city = await wallWith(await folder())
  const screen = await screenAt(city)
  const neighbour = await screenAt(city, WALL.toUpperCase())
  const { phone } = await pairs(city)
  const send = (errand: unknown) => phone.ws.send(JSON.stringify({ t: 'do', errand }))
  for (const errand of [
    { do: 'settings' },
    { do: 'pick' },
    { do: 'pick', name: 'x'.repeat(201) },
    { do: 'ask', text: ' ' },
    { do: 'ask', text: 'x'.repeat(2001) },
    { do: 'look', view: { lng: 'far' } },
    { do: 'set', id: 'u1', value: { a: 1 } },
    'pick',
  ])
    send(errand)
  phone.ws.send('nonsense')
  phone.ws.send(JSON.stringify({ t: 'drop', phone: 'x' }))
  send({ do: 'undo', and: 'more' })
  await until(() => screen.heard.some((m) => m.t === 'do'))
  assert.deepEqual(
    screen.heard.filter((m) => m.t === 'do'),
    [{ t: 'do', errand: { do: 'undo' } }],
  )
  // Whoever asks without end is not heard any more, for a moment.
  for (let i = 0; i < 1000; i++) send({ do: 'undo' })
  send({ do: 'nothing' })
  await new Promise((done) => setTimeout(done, 200))
  assert.ok(screen.heard.length < 250, `${screen.heard.length}`)
  assert.ok(!neighbour.heard.some((m) => m.t === 'do'))
})

test('only a page of ours may let somebody in, and only for a screen that is there', async () => {
  const city = await wallWith(await folder())
  await screenAt(city)
  const status = async (body: unknown, headers?: Record<string, string>, path = '/api/remote') =>
    (await call(city, path, body, headers)).status
  assert.equal(await status({ wall: WALL }, { origin: 'https://example.com' }), 403)
  assert.equal(await status({ wall: WALL }, { 'x-forwarded-for': '10.0.0.7' }), 403, 'not through a proxy')
  assert.equal(await status({ wall: 'wall-that-nobody-has-opened' }), 404)
  assert.equal(await status({}), 404)
  assert.equal((await call(city, '/api/remote')).status, 405)
  assert.equal(await status({ wall: WALL }, {}, '/api/remotely'), 405, 'that is no part of this')
})

test('of two pages with the same id one stays, and after a reload it is the new one', async () => {
  const city = await wallWith(await folder())
  const first = await screenAt(city)
  const copy = await screenAt(city)
  assert.deepEqual(copy.last(), { t: 'taken' })
  await copy.say({ t: 'wall', id: WALL.toUpperCase() })
  await copy.get('phones')
  first.ws.terminate()
  const reloaded = await screenAt(city)
  assert.deepEqual(reloaded.last(), { t: 'phones', phones: [] })
})

test('of many things that a finger says only the newest go, and the last one always does', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const sent: Errand[] = []
  const say = paced((errand) => sent.push(errand))
  for (let i = 0; i <= 100; i++) {
    say({ do: 'set', id: 'a', value: i })
    if (i % 20 === 0) say({ do: 'set', id: 'b', value: -i })
    t.mock.timers.tick(5)
  }
  say({ do: 'undo' })
  assert.deepEqual(sent.at(-1), { do: 'undo' }, 'nothing else waits')
  for (let i = 0; i < 4; i++) t.mock.timers.tick(33)
  const values = (id: string) => sent.flatMap((e) => (e.do === 'set' && e.id === id ? [e.value as number] : []))
  assert.ok(values('a').length < 20, `${values('a').length} of 101`)
  assert.deepEqual([values('a')[0], values('a').at(-1), values('b').at(-1)], [0, 100, -100])
  assert.deepEqual(values('a'), values('a').toSorted((x, y) => x - y)) // biome-ignore format: one line
  say({ do: 'set', id: 'a', value: 7 })
  assert.equal(values('a').at(-1), 7, 'after a while, at once again')
})

test('the address that a phone is most likely to reach comes first', () => {
  const at = (address: string, more: Partial<NetworkInterfaceInfo> = {}) =>
    [{ address, family: 'IPv4', internal: false, ...more }] as NetworkInterfaceInfo[]
  const all = {
    lo0: at('127.0.0.1', { internal: true }),
    docker0: at('172.17.0.1'),
    utun4: at('10.8.0.2'),
    en7: at('169.254.3.4'),
    en1: at('10.0.0.5'),
    en0: [...at('192.168.1.20'), ...at('fe80::1', { family: 'IPv6' } as never)],
  }
  assert.deepEqual(addressesOf('0.0.0.0', all), ['192.168.1.20', '10.0.0.5', '172.17.0.1', '10.8.0.2'])
  assert.deepEqual(addressesOf('127.0.0.1', all), ['127.0.0.1'])
  assert.deepEqual(addressesOf('0.0.0.0', {}), [])
})
