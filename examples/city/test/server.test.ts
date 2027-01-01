import assert from 'node:assert/strict'
import { type ChildProcess, spawn, spawnSync } from 'node:child_process'
import { mkdir, stat, writeFile } from 'node:fs/promises'
import { createServer, request } from 'node:http'
import type { AddressInfo } from 'node:net'
import { join } from 'node:path'
import { test } from 'node:test'
import type { Writer } from '@openagentui/core'
import { CITY_SOURCES, fingerprint, isCurrent, MARKER } from '../server/built.ts'
import type { Config } from '../server/config.ts'
import { openModel, openSearch, PROTOCOLS, type SearchSettings, type ServiceSettings } from '../server/model.ts'
import { connectOntology } from '../server/ontology-mcp.ts'
import { builtPages, POLICY } from '../server/pages.ts'
import { Settings } from '../server/settings.ts'
import { sampleCity } from '../shared/sample/data.ts'
import { chatExamples } from '../shared/sample/examples.ts'
import { call, cleanup, dial, folder, NONE, settings, start, tick, UPGRADE, unique, until, visit } from './serve.ts'

const { ontology } = sampleCity('en')
const [SHORT, FASTEST] = chatExamples('en')

test('a question goes through MCP, the compiler and the database, and is there after a restart', async () => {
  const dir = await folder()
  const name = `${unique}-a`
  const city = await start(settings(dir))
  const chat = visit(city, name)
  chat.port.ask(FASTEST.ask)
  await chat.finished()
  const hello = chat.events[0]
  assert.equal(hello.t === 'hello' && (hello.app as any).ontology.types.length, ontology.types.length)
  const trend = await until(() => chat.events.find((e) => e.t === 'data' && e.source === 'DistrictTrend'))
  assert.equal(
    trend?.t === 'data' && 'value' in trend.result && (trend.result.value as any[])[0].district,
    'Harbourside',
  )
  await city.close()

  const back = visit(await start(settings(dir)), name)
  await until(() => back.events.length > 0)
  assert.deepEqual(back.steps(), chat.steps())
  assert.match(back.steps()[0].source, /<Chart type="line"/)
})

test('a model answer that breaks is repaired once and stored as repaired', async () => {
  const good = `<script>\nconst rows = useData('District')\n</script>\n\n<Stat label="GDP" value={rows.reduce((s, d) => s + d.gdp, 0)} unit="$m" />\n`
  const answers = [
    good.replace('d.gdp', 'd.gdp * factor'),
    `<<<<<<< SEARCH\nd.gdp * factor\n=======\nd.gdp\n>>>>>>> REPLACE\n`,
  ]
  const asked: string[] = []
  const write: Writer = async function* ({ system, turns }) {
    asked.push(turns.at(-1)!.content)
    assert.match(system, /CityMap/)
    assert.match(system, /gdp: number \(GDP, in \$m\)/)
    yield answers.shift()!
  }
  const dir = await folder()
  const name = `${unique}-b`
  const city = await start(settings(dir), { write })
  const chat = visit(city, name)
  chat.port.ask('How large is the GDP?')
  await chat.finished(2)
  assert.match(asked[1], /factor/)
  assert.deepEqual(
    chat.steps().map((x) => x.source),
    [good],
  )
  await city.close()
  const back = visit(await start(settings(dir)), name)
  await until(() => back.events.length > 0)
  assert.deepEqual(back.steps(), chat.steps())
})

test('whoever waits can read what the model thinks, and nobody can later', async () => {
  const write: Writer = async function* () {
    yield { thought: 'They only ' }
    yield { thought: 'say hello.' }
    yield '## Hello\n'
  }
  const dir = await folder()
  const name = `${unique}-thoughts`
  const city = await start(settings(dir), { write })
  const chat = visit(city, name)
  chat.port.ask('Hello')
  await chat.finished()
  const thoughts = chat.events.flatMap((e) => (e.t === 'thought' ? e.delta : []))
  assert.equal(thoughts.join(''), 'They only say hello.')
  assert.equal(chat.steps()[0].source, '## Hello\n')
  await city.close()

  const back = visit(await start(settings(dir)), name)
  await until(() => back.events.length > 0)
  assert.deepEqual(back.steps(), chat.steps())
  assert.doesNotMatch(JSON.stringify(back.events), /They only/)
})

test('an answer that never comes to an end holds up nobody, and is repaired', async () => {
  const good = '## Every company, sorted\n'
  const endless = `${good}
{(() => {
  let list = Array.from({ length: 10000 }, (_, i) => ({ name: 'Company ' + i }))
  for (;;) list = JSON.parse(JSON.stringify(list))
})()}
`
  const asked: string[] = []
  const write: Writer = async function* ({ turns }) {
    yield asked.push(turns.at(-1)!.content) === 1 ? endless : good
  }
  const city = await start(settings(await folder()), { write })
  const chat = visit(city, `${unique}-endless`)
  chat.port.ask('Sort every company')
  await chat.finished()
  let others = 0
  await until(async () => {
    assert.equal((await call(city, '/api/health')).status, 200)
    others++
    return chat.events.filter((e) => e.t === 'finish').length > 1
  })
  assert.ok(others > 10, `only ${others} others got an answer in the meantime`)
  assert.match(asked[1], /did not come to an end/)
  assert.deepEqual(
    chat.steps().map((x) => x.source),
    [good],
  )
})

/** Writes a line and then thinks for longer than anybody waits. */
const slow: Writer = async function* ({ signal }) {
  yield '## So far\n\n'
  await new Promise((done) => signal?.addEventListener('abort', done, { once: true }))
}

test('an answer that is being written when the server closes is there afterwards, as far as it was', async () => {
  const dir = await folder()
  const name = `${unique}-stop`
  const city = await start(settings(dir), { write: slow })
  const chat = visit(city, name)
  chat.port.ask('How large is the GDP?')
  await until(() => chat.events.some((e) => e.t === 'text'))
  await city.close()
  const back = visit(await start(settings(dir)), name)
  await until(() => back.events.length > 0)
  assert.deepEqual(
    back.steps().map((x) => x.source.trim()),
    ['## So far'],
  )
})

test('a chat that is deleted while it is being answered does not come back', async () => {
  const city = await start(settings(await folder()), { write: slow })
  const name = `${unique}-gone`
  const chat = visit(city, name)
  chat.port.ask('How large is the GDP?')
  await until(() => chat.events.some((e) => e.t === 'text'))
  assert.equal(
    (
      await call(city, `/api/chats/${name}?lang=en`, undefined, {
        method: 'DELETE',
        origin: `http://127.0.0.1:${city.port}`,
      })
    ).status,
    200,
  )
  await tick(100)
  const { body } = await call(city, '/api/chats?lang=en')
  assert.deepEqual(
    body.chats.filter((c: any) => c.id === name),
    [],
  )
})

test('chats are separate, and names are checked', async () => {
  const city = await start(settings(await folder()))
  const a = visit(city, `${unique}-c`)
  const b = visit(city, `${unique}-d`)
  a.port.ask(SHORT.ask)
  await a.finished()
  assert.equal(
    b.events.some((e) => e.t === 'program'),
    false,
  )
  const status = (query: string) =>
    new Promise((done) => {
      const c = new WebSocket(`ws://127.0.0.1:${city.port}/ws?${query}`)
      c.onopen = () => done('open')
      c.onerror = () => done('refused')
    })
  assert.equal(await status(`chat=${encodeURIComponent("x'; drop table talk")}`), 'refused')
  assert.equal(await status('screen=main'), 'refused', 'there are only chats here')
  assert.equal((await call(city, '/api/screens')).status, 404)
})

test('chats are listed by their first question, in their language, and can be deleted', async () => {
  const dir = await folder()
  const city = await start(settings(dir))
  const name = `${unique}-chat`
  const chat = visit(city, name)
  chat.port.ask(SHORT.ask)
  await chat.finished()
  chat.port.ask(FASTEST.ask)
  await chat.finished(2)
  assert.deepEqual(
    chat.steps().map((x) => x.ask),
    [SHORT.ask, FASTEST.ask],
  )
  const chinese = visit(city, name, { lang: 'zh-CN' })
  await until(() => chinese.events.length > 0)
  assert.equal((chinese.events[0] as any).app.ontology.name, '望海市')
  assert.equal(chinese.steps().length, 0) // the same name in another language is another chat
  chinese.port.ask(chatExamples('zh-CN')[0].ask)
  await chinese.finished()

  const list = async (lang: string) =>
    (await call(city, `/api/chats?lang=${lang}`)).body.chats.filter((c: any) => c.id === name).map((c: any) => c.title)
  await until(async () => (await list('en')).length === 1 && (await list('zh-CN')).length === 1)
  assert.deepEqual(await list('en'), [SHORT.ask])
  assert.deepEqual(await list('zh-CN'), [chatExamples('zh-CN')[0].ask])

  // Another first question gives it another name.
  chat.port.edit(1, FASTEST.ask)
  await chat.finished(3)
  await until(async () => (await list('en'))[0] === FASTEST.ask)
  assert.equal(chat.steps().length, 1)

  const at = `/api/chats/${name}?lang=en`
  assert.equal((await call(city, at, undefined, { method: 'DELETE', origin: 'https://evil.example' })).status, 403)
  assert.equal((await call(city, at, undefined, { method: 'DELETE' })).status, 403) // from no page at all
  assert.equal((await list('en')).length, 1)
  const home = `http://127.0.0.1:${city.port}`
  assert.equal((await call(city, at, undefined, { method: 'DELETE', origin: home })).status, 200)
  assert.deepEqual(await list('en'), [])
  assert.equal((await list('zh-CN')).length, 1)
  const later = visit(city, name)
  await until(() => later.events.length > 0)
  assert.equal(later.steps().length, 0)
})

test('a chat model reads what was said before', async () => {
  const seen: { system: string; turns: string[] }[] = []
  const write: Writer = async function* ({ system, turns }) {
    seen.push({ system, turns: turns.map((t) => t.role) })
    yield `Answer ${seen.length}`
  }
  const city = await start(settings(await folder()), { write })
  const chat = visit(city, `${unique}-talk`)
  chat.port.ask('First')
  await chat.finished()
  chat.port.ask('Second')
  await chat.finished(2)
  assert.match(seen[0].system, /You answer in a chat/)
  assert.deepEqual(
    seen.map((s) => s.turns),
    [['user'], ['user', 'assistant', 'user']],
  )
})

test('a chat waits for the first question', async () => {
  const city = await start(settings(await folder(), { opening: undefined }))
  const chat = visit(city, `${unique}-wait`)
  await until(() => chat.events.length > 0)
  await tick(100)
  assert.deepEqual(
    chat.events.map((e) => e.t),
    ['hello'],
  )
})

// --- The ontology platform, over HTTP ----------------------------------------------------

function mockPlatform(port: number): Promise<ChildProcess> {
  const child = spawn(process.execPath, [join(import.meta.dirname, '../server/mock-mcp.ts')], {
    env: { ...process.env, MOCK_MCP_PORT: String(port) },
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  cleanup.push(() => child.kill())
  return new Promise((done, fail) => {
    child.stdout!.once('data', () => done(child))
    child.once('exit', (code) => fail(new Error(`mock platform ended with ${code}`)))
  })
}
const freePort = () =>
  new Promise<number>((done) => {
    const s = createServer().listen(0, '127.0.0.1', () => {
      const { port } = s.address() as AddressInfo
      s.close(() => done(port))
    })
  })
const TOOLS = { describeTool: 'describe_ontology', queryTool: 'query_objects' }

test('over HTTP, and again after the platform was restarted', async () => {
  const port = await freePort()
  const first = await mockPlatform(port)
  const platform = await connectOntology({ url: `http://127.0.0.1:${port}/mcp`, ...TOOLS })
  cleanup.push(() => platform.close())
  assert.deepEqual(await platform.describe(), ontology)
  const rows = await platform.query('Enterprise', { where: { district: ['Eastbay'] }, sort: '-revenue', limit: 2 })
  assert.deepEqual(
    rows.map((r) => r.name),
    ['Eastpoint Offshore', 'Whale Isle Foods'],
  )
  await assert.rejects(platform.query('Nothing', {}), /no object type called/)

  first.removeAllListeners('exit')
  first.kill()
  await until(() => first.exitCode !== null || first.signalCode !== null)
  await assert.rejects(platform.query('Project', {}), /cannot be reached/)
  await mockPlatform(port)
  assert.equal((await platform.query('Project', {})).length, 6)
})

test('an older platform that only has the event-stream transport', async () => {
  let stream: import('node:http').ServerResponse | null = null
  let auth: string | undefined
  const legacy = createServer(async (request, response) => {
    if (request.method === 'GET' && request.url === '/sse') {
      auth = request.headers.authorization
      stream = response
      response.writeHead(200, { 'content-type': 'text/event-stream' })
      return void response.write('event: endpoint\ndata: /messages?id=1\n\n')
    }
    if (request.method === 'POST' && request.url?.startsWith('/messages')) {
      let raw = ''
      for await (const part of request) raw += part
      const m = JSON.parse(raw)
      response.writeHead(202).end()
      const answer = (result: unknown) =>
        stream!.write(`event: message\ndata: ${JSON.stringify({ jsonrpc: '2.0', id: m.id, result })}\n\n`)
      if (m.method === 'initialize')
        answer({
          protocolVersion: '2024-11-05',
          capabilities: { tools: {} },
          serverInfo: { name: 'old', version: '1' },
        })
      // Results as text only, and rows under another name, the way older platforms do it.
      if (m.method === 'tools/call')
        answer({
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                m.params.name === 'get_schema'
                  ? { types: [{ name: 'Shop', label: 'Shops', properties: { sales: { type: 'number' } } }] }
                  : { items: [{ sales: 3, asked: m.params.arguments }] },
              ),
            },
          ],
        })
      return
    }
    response.writeHead(405).end()
  })
  await new Promise<void>((r) => legacy.listen(0, '127.0.0.1', r))
  cleanup.push(() => (legacy.closeAllConnections(), legacy.close()))
  const platform = await connectOntology({
    url: `http://127.0.0.1:${(legacy.address() as AddressInfo).port}/sse`,
    token: 'secret',
    describeTool: 'get_schema',
    queryTool: 'find',
  })
  cleanup.push(() => platform.close())
  assert.equal(auth, 'Bearer secret')
  assert.deepEqual(await platform.describe(), {
    name: 'Ontology',
    types: [{ name: 'Shop', label: 'Shops', desc: '', properties: { sales: { type: 'number' } } }],
  })
  assert.deepEqual(await platform.query('Shop', { sort: '-sales' }), [
    { sales: 3, asked: { type: 'Shop', sort: '-sales' } },
  ])
})

test('a page that was built from other code is built again', async () => {
  const repo = await folder()
  const dist = join(repo, 'dist')
  for (const dir of ['packages/core/src', 'packages/react/src', 'examples/city/shared', 'examples/city/src', 'dist'])
    await mkdir(join(repo, dir), { recursive: true })
  for (const file of [
    'package-lock.json',
    'packages/core/src/a.ts',
    'examples/city/index.html',
    'examples/city/vite.config.ts',
    'examples/city/src/App.tsx',
  ])
    await writeFile(join(repo, file), file)
  assert.equal(isCurrent(dist, CITY_SOURCES, repo), false) // as the versions before this check left it
  await writeFile(join(dist, MARKER), fingerprint(CITY_SOURCES, repo))
  assert.equal(isCurrent(dist, CITY_SOURCES, repo), true)
  await writeFile(join(repo, 'examples/city/src/.DS_Store'), 'x')
  assert.equal(isCurrent(dist, CITY_SOURCES, repo), true)
  await writeFile(join(repo, 'packages/core/src/a.ts'), 'changed')
  assert.equal(isCurrent(dist, CITY_SOURCES, repo), false)
})

test('the policy of the page lets the sandbox start, and no other code', () => {
  assert.equal(/script-src ([^;]*)/.exec(POLICY)![1], "'self' 'wasm-unsafe-eval'")
})

test('what nobody would ask for does not end the server', async () => {
  const city = await start(settings(await folder()))
  for (const target of ['//', '//[', 'http://[', 'http://x:99999/']) {
    assert.equal(await dial(city.port, target), 'HTTP/1.1 400 Bad Request', target)
    assert.equal(await dial(city.port, target, UPGRADE), 'HTTP/1.1 404 Not Found', target)
  }
  const dir = await folder()
  await writeFile(join(dir, 'index.html'), 'page')
  const pages = createServer(builtPages(dir))
  cleanup.push(() => pages.close())
  await new Promise<void>((done) => pages.listen(0, '127.0.0.1', done))
  const { port } = pages.address() as AddressInfo
  for (const target of ['/%', '/assets/%', '/%00', '/..%2fsettings.json', '//['])
    assert.equal(await dial(port, target), 'HTTP/1.1 400 Bad Request', target)
  assert.equal(await dial(port, '/nothing'), 'HTTP/1.1 404 Not Found')
  assert.equal(await dial(port, '/'), 'HTTP/1.1 200 OK')
  assert.equal((await call(city, '/api/health')).status, 200)
})

test('whatever has a name can write, by either protocol', () => {
  const open = (m: Partial<Config['model']>) => {
    const model = openModel({ ...NONE, ...m }, 'en')
    return model && `${model.protocol} ${model.name}`
  }
  assert.equal(open({}), null)
  assert.equal(open({ openai: { key: 'k' } }), null) // a key does not say which model
  assert.equal(open({ openai: { baseURL: 'http://127.0.0.1:11434/v1', model: 'at-home' } }), 'openai at-home') // no key needed
  assert.equal(open({ anthropic: { model: 'a' } }), 'anthropic a')
  const both = { openai: { model: 'o' }, anthropic: { model: 'a' } }
  assert.equal(open(both), 'openai o')
  assert.equal(open({ ...both, use: 'anthropic' }), 'anthropic a')
  assert.equal(open({ openai: { model: 'o' }, use: 'anthropic' }), null)
})

test('the environment describes one service, and a protocol that nobody knows is not guessed', () => {
  const service = { baseURL: 'http://gpu-1:8000', key: 'the-key', model: 'm', effort: 'low' }
  const read = (protocol?: string) => {
    const { PATH, HOME, SystemRoot } = process.env
    const { stdout, stderr } = spawnSync(
      process.execPath,
      [
        '--input-type=module',
        '-e',
        `import { config } from ${JSON.stringify(new URL('../server/config.ts', import.meta.url).href)}
        console.log(JSON.stringify([config.model, config.search]))`,
      ],
      {
        encoding: 'utf8',
        env: {
          ...{ PATH, HOME, SystemRoot },
          ...(protocol === undefined ? {} : { MODEL_PROTOCOL: protocol }),
          MODEL_BASE_URL: service.baseURL,
          MODEL_API_KEY: service.key,
          MODEL_NAME: service.model,
          MODEL_EFFORT: service.effort,
          SEARCH_API_KEY: 'another-key',
        },
      },
    )
    const [model, search] = JSON.parse(stdout)
    assert.deepEqual(search, { off: false, key: 'another-key' })
    assert.doesNotMatch(stderr, /the-key/)
    return { model, warning: /\[city\] .*/.exec(stderr)?.[0] } // Node.js may have something to say there as well
  }
  assert.deepEqual(read(), { model: { ...NONE, openai: service }, warning: undefined })
  assert.deepEqual(read('Anthropic'), { model: { ...NONE, anthropic: service }, warning: undefined })
  const wrong = read('antropic')
  assert.deepEqual(wrong.model, NONE)
  assert.match(wrong.warning!, /MODEL_PROTOCOL has to be openai or anthropic/)
})

// --- Setting up a model on screen ------------------------------------------------------------

/** A model service that knows one key, and both protocols. Remembers what it was sent. */
async function service(key: string, says = '## Hello\n', thinks?: string) {
  const seen: { path: string; key?: string; body: any }[] = []
  const server = createServer(async (request, response) => {
    let raw = ''
    for await (const part of request) raw += part
    const got = request.headers.authorization?.replace('Bearer ', '')
    seen.push({ path: request.url!, key: got, body: JSON.parse(raw) })
    if (got !== key)
      return response
        .writeHead(401, { 'content-type': 'application/json' })
        .end(`{"error":{"message":"your key ${got} is wrong"}}`)
    response.writeHead(200, { 'content-type': 'text/event-stream' })
    const delta = { content: says, reasoning_content: thinks }
    response.end(request.url === '/v1/messages' ? message(says) : completion(delta))
  })
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  cleanup.push(() => new Promise((r) => server.close(r)))
  return { baseURL: `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`, seen }
}

/** The answer in one piece, by the OpenAI protocol. */
const completion = (delta: object) =>
  `data: ${JSON.stringify({ choices: [{ delta, finish_reason: 'stop' }] })}\n\ndata: [DONE]\n\n`
/** And by the Anthropic one. */
const message = (text: string) =>
  [
    { type: 'message_start', message: { id: 'm', type: 'message', role: 'assistant', content: [], usage: {} } },
    { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
    { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text } },
    { type: 'content_block_stop', index: 0 },
    { type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: {} },
    { type: 'message_stop' },
  ]
    .map((event) => `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`)
    .join('')

for (const use of PROTOCOLS)
  test(`a model can be set up on screen by the ${use} protocol, and is used at once and after a restart`, async () => {
    const dir = await folder()
    const api = await service('a-very-secret-key-1234')
    const city = await start(settings(dir))
    const { events, port } = visit(city, `${unique}-${use}`)
    await until(() => events.length > 0)
    assert.equal(events[0].t === 'hello' && events[0].open, false)
    assert.equal((events[0] as any).app.settings, true)
    port.ask('Anything')
    await until(() => events.some((e) => e.t === 'fail'))

    const form = { use, baseURL: api.baseURL, model: 'm', key: 'a-very-secret-key-1234' }
    const wrong = await call(city, '/api/settings/test', { ...form, key: 'another-secret-key-5678' })
    assert.deepEqual([wrong.status, wrong.body.ok], [200, false])
    assert.match(wrong.body.message, /does not accept the key/)
    assert.match(wrong.body.reason, /your key … is wrong/) // the reason, without the key in it
    const right = await call(city, '/api/settings/test', form)
    assert.equal(right.body.ok, true)
    const { body: before } = await call(city, '/api/settings')
    assert.deepEqual([before.use, before.model, before.search], [null, null, 'needs-key']) // trying is not saving

    const saved = await call(city, '/api/settings', form)
    assert.deepEqual([saved.status, saved.body.use, saved.body.model], [200, use, 'm'])
    const { key, ...rest } = saved.body.services[use]
    assert.deepEqual(key, { end: '1234', from: 'saved' })
    assert.deepEqual(rest, { baseURL: api.baseURL, model: 'm', effort: '' })
    assert.doesNotMatch(JSON.stringify(saved.body), /secret/)
    // Windows has no such modes. There, the folder of the user decides.
    if (process.platform !== 'win32')
      assert.equal(((await stat(join(dir, 'settings.json'))).mode & 0o777).toString(8), '600')
    await until(() => events.some((e) => e.t === 'update' && e.open && (e.app as any).model === 'm'))
    port.ask('Anything')
    await until(() => events.some((e) => e.t === 'finish' && e.last?.source === '## Hello\n'))

    // Another name, same key: it does not have to be typed again.
    const other = { use, baseURL: api.baseURL, model: 'n', effort: 'high' }
    assert.equal((await call(city, '/api/settings', other)).body.model, 'n')
    assert.equal((await call(city, '/api/settings/test', other)).body.ok, true)
    const { path, body } = api.seen.at(-1)!
    assert.deepEqual(
      [path, body.model, body.reasoning_effort ?? body.output_config.effort],
      [use === 'openai' ? '/v1/chat/completions' : '/v1/messages', 'n', 'high'],
    )
    assert.equal(
      api.seen.every((s) => /secret/.test(s.key!)),
      true,
    )
    port.close()
    await city.close()

    const again = await start(settings(dir))
    assert.equal((await call(again, '/api/settings')).body.model, 'n')
    const without = await call(again, '/api/settings', { ...other, forget: true })
    assert.equal(without.body.services[use].key, null)
  })

test('a model that only thinks and says nothing does not count as connected', async () => {
  const api = await service('the-key', '', 'They want to hear one word.')
  const city = await start(settings(await folder()))
  const form = { use: 'openai', baseURL: api.baseURL, model: 'm', key: 'the-key' }
  const { body } = await call(city, '/api/settings/test', form)
  assert.deepEqual([body.ok, /They want/.test(JSON.stringify(body))], [false, false])
  assert.match(body.message, /did not answer/)
})

test('a saved key never goes to another address', async () => {
  const dir = await folder()
  const mine = await service('a-very-secret-key-1234')
  const theirs = await service('whatever')
  const env = { ...NONE, openai: { key: 'key-from-the-environment', baseURL: mine.baseURL, model: 'm' } }
  const city = await start(settings(dir, { model: env }))
  const [here, there] = [mine, theirs].map(({ baseURL }) => ({ use: 'openai', baseURL, model: 'm' }))
  assert.deepEqual((await call(city, '/api/settings')).body.services.openai.key, { end: 'ment', from: 'env' })
  await call(city, '/api/settings/test', there)
  await call(city, '/api/settings', { ...here, key: 'a-very-secret-key-1234' })
  await call(city, '/api/settings/test', there)
  await call(city, '/api/settings/test', { ...there, use: 'anthropic' })
  await call(city, '/api/settings', there)
  await call(city, '/api/settings/test', there)
  assert.deepEqual(
    theirs.seen.map((s) => s.key),
    [undefined, undefined, undefined, undefined],
  )
  await city.close()
  const again = await start(settings(dir, { model: env }))
  assert.equal((await call(again, '/api/settings')).body.services.openai.key, null)
})

test('a key without an address belongs to those who made the protocol', async () => {
  const env = { openai: { key: 'o' }, anthropic: { key: 'a' } }
  const s = await Settings.open({ model: env, search: {}, settingsFile: undefined })
  const key = (use: 'openai' | 'anthropic', baseURL?: string) => s.with({ use, model: 'm', baseURL }, 'en').key
  assert.deepEqual([key('openai'), key('anthropic')], ['o', 'a'])
  assert.equal(key('openai', 'https://api.openai.com/v1'), 'o')
  assert.equal(key('openai', 'http://gpu-1:8000/v1'), undefined)
  assert.equal(key('openai', 'https://api.anthropic.com'), undefined)
  assert.equal(key('anthropic', 'https://api.openai.com/v1'), undefined)
})

/** A model that searches before it writes, and the search. */
async function searching(key: string, answers: Record<string, string>) {
  const seen: { path: string; body: any }[] = []
  const server = createServer(async (request, response) => {
    let raw = ''
    for await (const part of request) raw += part
    const body = JSON.parse(raw)
    seen.push({ path: request.url!, body })
    if (request.headers.authorization !== `Bearer ${key}`)
      return response.writeHead(401).end('{"error":{"message":"no"}}')
    if (request.url === '/v1/tools/search') {
      const result = {
        rerank_score: 2,
        title: '甲市前三季度旅游',
        url: 'https://a.example/1',
        snippet: '接待游客',
        summary: '甲市接待游客 5,200 万人次',
        content: '',
        site_name: '甲市日报',
        site_icon: null,
        date: '2026-10-28T12:00:00Z',
        authority: 3,
      }
      return response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ results: [result] }))
    }
    const ask = body.messages[1].content
    const delta =
      ask === '在吗？'
        ? { content: '好' }
        : body.tools && body.messages.at(-1).role !== 'tool'
          ? {
              tool_calls: [
                {
                  index: 0,
                  id: 'c1',
                  type: 'function',
                  function: { name: 'web_search', arguments: '{"query":"甲市 旅游"}' },
                },
              ],
            }
          : { content: Object.entries(answers).find(([k]) => ask.endsWith(k))?.[1] ?? '## 没有\n' }
    response.writeHead(200, { 'content-type': 'text/event-stream' })
    response.end(completion(delta))
  })
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  cleanup.push(() => new Promise((r) => server.close(r)))
  return { baseURL: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, seen }
}

test('with a search the model looks things up on the web, and what it found is there after a restart', async () => {
  const dir = await folder()
  const api = await searching('the-key-1234', { 甲市的旅游: '## 甲市接待 5,200 万人次[^1]\n' })
  const own = { search: { key: 'the-key-1234', baseURL: api.baseURL } }
  const city = await start(settings(dir, own))
  const form = { use: 'openai', baseURL: api.baseURL, model: 'm', key: 'the-key-1234' }
  const tried = await call(city, '/api/settings/test?lang=zh-CN', form)
  assert.deepEqual([tried.body.ok, tried.body.search], [true, 'ok'])
  assert.equal((await call(city, '/api/settings', form)).body.search, 'ready')

  const { events, port, steps } = visit(city, unique, { lang: 'zh-CN' })
  await until(() => events.length > 0)
  assert.equal((events[0] as any).app.search, true)
  port.ask('甲市的旅游', {})
  await until(() => events.some((e) => e.t === 'finish' && e.count === 1))
  assert.deepEqual(
    events.filter((e) => e.t === 'doing'),
    [
      { t: 'doing', what: '搜索「甲市 旅游」' },
      { t: 'doing', what: null },
    ],
  )
  const page = {
    n: 1,
    url: 'https://a.example/1',
    title: '甲市前三季度旅游',
    site: '甲市日报',
    date: '2026-10-28',
    text: '甲市接待游客 5,200 万人次',
  }
  assert.deepEqual(
    steps()[0].pages?.map((p) => ({ ...p, text: p.text!.split('\n').at(-1) })),
    [page],
  )
  assert.deepEqual(
    api.seen.filter((s) => s.path === '/v1/tools/search').map((s) => s.body),
    [
      { query: '今天的新闻', count: 8 },
      { query: '甲市 旅游', count: 8 },
    ],
  )

  port.ask('甲市的旅游', {}, { search: false })
  await until(() => events.some((e) => e.t === 'finish' && e.count === 2))
  assert.equal(api.seen.at(-1)!.body.tools, undefined)
  port.close()
  await tick(100)
  await city.close()

  const again = visit(await start(settings(dir, own)), unique, { lang: 'zh-CN' })
  await until(() => again.events.length > 0)
  assert.deepEqual(
    again.steps().map((s) => s.pages?.map((p) => p.site)),
    [['甲市日报'], ['甲市日报']], // the second one was written without a search, and quotes the first
  )
})

test('the search has a key of its own, or that of a model at the same place, and no other', () => {
  const key = 'k'
  const find = (own: SearchSettings, model: ServiceSettings = {}, use: 'openai' | 'anthropic' = 'openai') =>
    Boolean(openSearch({ ...NONE, [use]: model }, own, 'en'))
  assert.equal(find({}), false)
  assert.equal(find({ key }), true)
  assert.equal(find({ baseURL: 'http://gateway-1' }), true) // it may ask for none
  assert.equal(find({ key, off: true }), false)
  const there = 'https://api.deepseek.com'
  assert.equal(find({}, { key, baseURL: there }), true)
  assert.equal(find({}, { key, baseURL: `${there}/anthropic` }, 'anthropic'), true)
  assert.equal(find({ off: true }, { key, baseURL: there }), false)
  assert.equal(find({}, { baseURL: there }), false)
  assert.equal(find({}, { key }), false)
  assert.equal(find({}, { key, baseURL: 'http://gpu-1:8000/v1' }), false)
  assert.equal(find({}, { key, baseURL: `${there}.evil.example` }), false)
})

test('only someone at this computer can change the settings', async () => {
  const dir = await folder()
  const city = await start(settings(dir))
  const form = { use: 'openai', key: 'k' }
  const status = async (headers: Record<string, string>, body: unknown = form) =>
    (await call(city, '/api/settings', body, headers)).status
  assert.equal(await status({ origin: 'https://evil.example' }), 403)
  assert.equal(await status({ 'content-type': 'text/plain' }), 403) // what a form on another page could send without asking
  assert.equal(await status({ 'x-forwarded-for': '203.0.113.7' }), 403) // came through a proxy
  assert.equal(await status({ host: 'evil.example', origin: 'http://evil.example' }), 403) // a name that points here
  assert.equal((await call(city, '/api/settings', undefined, { 'sec-fetch-site': 'cross-site' })).status, 403)
  assert.equal((await call(city, '/api/health', undefined, { host: 'evil.example' })).status, 403)
  assert.equal((await call(city, '/api/health', undefined, { host: `localhost:${city.port}` })).status, 200)
  assert.equal((await call(city, '/api/settings')).body.model, null)
  for (const bad of [
    { use: 'gpt' },
    { use: 'openai', baseURL: 'file:///etc/passwd' },
    { use: 'openai', key: '有中文' },
    'x',
  ])
    assert.equal(await status({}, bad), 400)
  assert.equal(await status({}), 200)

  const socket = (origin: string, host: string) =>
    new Promise<number>((done, fail) => {
      const r = request({
        host: '127.0.0.1',
        port: city.port,
        path: '/ws?chat=main',
        headers: {
          host,
          origin,
          connection: 'Upgrade',
          upgrade: 'websocket',
          'sec-websocket-version': '13',
          'sec-websocket-key': 'dGhlIHNhbXBsZSBub25jZQ==',
        },
      })
      r.on('response', (response) => done(response.statusCode!))
      r.on('upgrade', (_r, s) => (s.destroy(), done(101)))
      r.on('error', fail)
      r.end()
    })
  assert.equal(await socket(`http://127.0.0.1:${city.port}`, `127.0.0.1:${city.port}`), 101)
  assert.equal(await socket(`http://evil.example:${city.port}`, `evil.example:${city.port}`), 403)

  const fixed = await start(settings(await folder(), { settingsFile: undefined }))
  assert.equal((await call(fixed, '/api/settings')).status, 404)
})
