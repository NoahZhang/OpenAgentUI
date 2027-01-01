import assert from 'node:assert/strict'
import { createServer, type IncomingMessage, type Server } from 'node:http'
import { type AddressInfo, connect } from 'node:net'
import { after, test } from 'node:test'
import Anthropic from '@anthropic-ai/sdk'
import {
  Conversation,
  type ConversationEvent,
  RemoteConversation,
  type Tool,
  type Writer,
  WriterError,
} from '@openagentui/core'
import { WebSocket as Client } from 'ws'
import { anthropicWriter, deepseekSearch, openaiWriter, openversePictures, serveConversation } from '../src/index.ts'

const open: { close(): void }[] = []
after(() => open.forEach((s) => s.close()))
const listen = async (server: Server) => {
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  open.push(server)
  return (server.address() as AddressInfo).port
}
const tick = (ms: number) => new Promise((r) => setTimeout(r, ms))
async function until(check: () => boolean, ms = 4000) {
  const end = Date.now() + ms
  while (!check()) {
    if (Date.now() > end) throw new Error('Waited too long')
    await tick(5)
  }
}

// --- The Anthropic protocol -----------------------------------------------------------

/** Speaks the streaming format of the Messages API, as far as the writer uses it. */
async function fakeApi(
  answer: (
    body: any,
    request: IncomingMessage,
  ) => { status?: number; says?: string; thinks?: string[]; text?: string[]; stop?: string; breaks?: 'off' | 'down' },
) {
  const server = createServer(async (request, response) => {
    let raw = ''
    for await (const part of request) raw += part
    const r = answer(JSON.parse(raw), request)
    if (r.status) {
      response.writeHead(r.status, { 'content-type': 'application/json' })
      return response.end(JSON.stringify({ type: 'error', error: { type: 'x', message: r.says ?? 'the reason' } }))
    }
    response.writeHead(200, { 'content-type': 'text/event-stream' })
    const send = (e: any) => response.write(`event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`)
    send({
      type: 'message_start',
      message: {
        id: 'm',
        type: 'message',
        role: 'assistant',
        model: 'x',
        content: [],
        stop_reason: null,
        stop_sequence: null,
        usage: { input_tokens: 1, output_tokens: 0 },
      },
    })
    let index = 0
    for (const thinking of r.thinks ?? []) {
      send({ type: 'content_block_start', index, content_block: { type: 'thinking', thinking: '', signature: '' } })
      send({ type: 'content_block_delta', index, delta: { type: 'thinking_delta', thinking } })
      send({ type: 'content_block_delta', index, delta: { type: 'signature_delta', signature: 'SIGNED' } })
      send({ type: 'content_block_stop', index: index++ })
    }
    send({ type: 'content_block_start', index, content_block: { type: 'text', text: '' } })
    for (const text of r.text ?? []) {
      send({ type: 'content_block_delta', index, delta: { type: 'text_delta', text } })
      await tick(2)
    }
    if (r.breaks === 'off') return response.destroy()
    if (r.breaks) {
      send({ type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } })
      return response.end()
    }
    send({ type: 'content_block_stop', index })
    send({
      type: 'message_delta',
      delta: { stop_reason: r.stop ?? 'end_turn', stop_sequence: null },
      usage: { output_tokens: 5 },
    })
    send({ type: 'message_stop' })
    response.end()
  })
  const baseURL = `http://127.0.0.1:${await listen(server)}`
  // Trying again takes the SDK seconds, so whoever tests a failure takes this one.
  return { baseURL, client: new Anthropic({ apiKey: 'test-key', baseURL, maxRetries: 0 }) }
}

async function drain(write: Writer, signal = new AbortController().signal, tools?: Tool[]) {
  const it = write({ system: 'RULES', turns: [{ role: 'user', content: '看一下' }], signal, tools })
  const out: unknown[] = []
  for (;;) {
    const r = await it.next()
    if (r.done) return { out, end: r.value }
    out.push(r.value)
  }
}

test('the writer streams text, caches the instructions and keeps thinking apart', async () => {
  let seen: any
  const { baseURL } = await fakeApi((body, request) => {
    seen = { ...body, url: request.url, key: request.headers.authorization }
    return { thinks: ['先想想', '再想想'], text: ['## 你', '好\n'] }
  })
  const r = await drain(anthropicWriter({ baseURL, key: 'test-key', model: 'm' }))
  assert.deepEqual(r, { out: [{ thought: '先想想' }, { thought: '\n\n再想想' }, '## 你', '好\n'], end: undefined })
  assert.deepEqual(seen, {
    url: '/v1/messages',
    key: 'Bearer test-key',
    model: 'm',
    max_tokens: 16_000,
    stream: true,
    system: [{ type: 'text', text: 'RULES', cache_control: { type: 'ephemeral' } }],
    messages: [{ role: 'user', content: '看一下' }],
  })
})

test('a service of the Anthropic protocol can be anywhere, and only gets the key that is meant for it', async () => {
  const seen: { url?: string; keys: unknown[]; effort: unknown }[] = []
  const { baseURL } = await fakeApi((body, { url, headers }) => {
    seen.push({ url, keys: [headers.authorization, headers['x-api-key']], effort: body.output_config })
    return { text: ['好'] }
  })
  // What the SDK would take by itself: the key of some other service.
  const theirs = {
    ANTHROPIC_API_KEY: 'theirs',
    ANTHROPIC_AUTH_TOKEN: 'theirs',
    ANTHROPIC_BASE_URL: 'http://127.0.0.1:9',
  }
  const before = Object.keys(theirs).map((name) => [name, process.env[name]] as const)
  Object.assign(process.env, theirs)
  try {
    for (const end of ['/', '/v1', '/v1/messages'])
      await drain(anthropicWriter({ baseURL: baseURL + end, model: 'm', effort: 'high' }))
  } finally {
    for (const [name, value] of before) {
      if (value === undefined) delete process.env[name]
      else process.env[name] = value
    }
  }
  const same = { url: '/v1/messages', keys: [undefined, undefined], effort: { effort: 'high' } }
  assert.deepEqual(seen, [same, same, same])
})

test('a model that hides its thinking is asked to show it, and nobody else is', async () => {
  const asked: unknown[] = []
  const { baseURL } = await fakeApi(({ model, thinking }) => {
    asked.push(thinking)
    return { thinks: model === 'quick' ? [] : [thinking ? '先想想' : ''], text: ['好'] }
  })
  const ask = async (model: string) => (await drain(anthropicWriter({ baseURL, model }))).out
  assert.deepEqual(await ask('quick'), ['好'])
  assert.deepEqual(await ask('quick'), ['好'])
  assert.deepEqual(await ask('slow'), ['好']) // that is how one finds out
  // It thinks anyway, so this only changes what can be seen of it. The writer is another one, as in another chat.
  assert.deepEqual(await ask('slow'), [{ thought: '先想想' }, '好'])
  const show = { type: 'adaptive', display: 'summarized' }
  assert.deepEqual(asked, [undefined, undefined, undefined, show])
})

test('a service that does not know the question about its thinking is not asked again', async () => {
  const asked: unknown[] = []
  const { client } = await fakeApi(({ thinking }) => {
    asked.push(Boolean(thinking))
    return thinking ? { status: 400, says: 'thinking: extra inputs are not permitted' } : { thinks: [''], text: ['好'] }
  })
  const write = anthropicWriter({ client, model: 'm' })
  for (let i = 0; i < 3; i++) assert.deepEqual((await drain(write)).out, ['好'])
  assert.deepEqual(asked, [false, true, false, false])
})

test('an answer that ran out of room says so', async () => {
  const { client } = await fakeApi(() => ({ text: ['## 写'], stop: 'max_tokens' }))
  assert.equal((await drain(anthropicWriter({ client, model: 'm' }))).end, 'truncated')
})

test('failures come with a message for people', async () => {
  const fails = (client: Anthropic, message: RegExp, tools?: Tool[]) =>
    assert.rejects(
      drain(anthropicWriter({ client, model: 'm' }), undefined, tools),
      (err: Error) => err instanceof WriterError && message.test(err.message),
    )
  for (const [status, message] of [
    [401, /does not accept the key/],
    [402, /no credit/],
    [404, /address and the model name/],
    [429, /very busy/],
    [529, /very busy/],
  ] as const)
    await fails((await fakeApi(() => ({ status }))).client, message)
  await fails((await fakeApi(() => ({ text: [], stop: 'refusal' }))).client, /other words/)
  await fails((await fakeApi(() => ({ text: ['写到一半'], breaks: 'down' }))).client, /very busy/)
  await fails((await fakeApi(() => ({ text: ['写到一半'], breaks: 'off' }))).client, /cannot be reached/)
  await fails(new Anthropic({ apiKey: 'k', baseURL: 'http://127.0.0.1:9', maxRetries: 0 }), /cannot be reached/)
  const unable = await fakeApi(() => ({ status: 400, says: 'm does not support tools' }))
  await fails(unable.client, /model name/)
  await fails(unable.client, /cannot use tools/, [weather().tool])
})

// --- The OpenAI protocol ---------------------------------------------------------------------

type Reply = { status?: number; send?: (write: (part: string | Uint8Array) => Promise<void>) => Promise<void> }
async function chatApi(answer: (body: any, request: IncomingMessage, times: number) => Reply) {
  let times = 0
  const server = createServer(async (request, response) => {
    let raw = ''
    for await (const part of request) raw += part
    const r = answer(JSON.parse(raw), request, ++times)
    response.writeHead(r.status ?? 200, { 'content-type': r.status ? 'application/json' : 'text/event-stream' })
    if (r.status) return response.end('{"error":{"message":"the reason"}}')
    await r.send?.(async (part) => {
      response.write(part)
      await tick(3)
    })
    response.end()
  })
  return { baseURL: `http://127.0.0.1:${await listen(server)}`, times: () => times }
}
const chunk = (delta: object, end: string | null = null) =>
  `data: ${JSON.stringify({ object: 'chat.completion.chunk', choices: [{ index: 0, delta, finish_reason: end }] })}\n\n`

test('a service of the OpenAI protocol writes text, and its thinking is kept apart', async () => {
  let seen: any
  let headers: any
  const { baseURL } = await chatApi((body, request) => {
    seen = { ...body, url: request.url }
    headers = request.headers
    return {
      async send(write) {
        await write(': keep-alive\n\n')
        await write(chunk({ role: 'assistant', content: null, reasoning_content: '先想想' }))
        await write(chunk({ content: '## 你' }))
        // One character in two packets.
        const bytes = new TextEncoder().encode(chunk({ content: '好\n' }))
        const cut = bytes.findIndex((b) => b > 127) + 1
        await write(bytes.slice(0, cut))
        await write(bytes.slice(cut))
        await write(chunk({ content: '' }, 'stop'))
        await write('data: [DONE]') // and no line end
      },
    }
  })
  const r = await drain(openaiWriter({ baseURL: `${baseURL}/`, key: 'test-key', model: 'm', effort: 'none' }))
  assert.deepEqual(r, { out: [{ thought: '先想想' }, '## 你', '好\n'], end: undefined })
  assert.equal(headers.authorization, 'Bearer test-key')
  assert.deepEqual(seen, {
    url: '/chat/completions',
    model: 'm',
    reasoning_effort: 'none',
    stream: true,
    messages: [
      { role: 'system', content: 'RULES' },
      { role: 'user', content: '看一下' },
    ],
  })
})

test('a model on your own machine needs no key', async () => {
  let seen: any
  let headers: any
  const { baseURL } = await chatApi((body, request) => {
    seen = { ...body, url: request.url }
    headers = request.headers
    return { send: (write) => write(chunk({ content: '好' }, 'length')) }
  })
  const r = await drain(openaiWriter({ baseURL: `${baseURL}/v1/chat/completions`, key: '', model: 'm' }))
  assert.deepEqual(r, { out: ['好'], end: 'truncated' })
  assert.equal(headers.authorization, undefined)
  assert.equal(seen.url, '/v1/chat/completions') // copied as a whole
  assert.equal('reasoning_effort' in seen, false) // it may not know this one
})

/** What a service sends as one delta after the other, and what comes of it. */
async function speak(...deltas: object[]) {
  const { baseURL } = await chatApi(() => ({
    async send(write) {
      for (const delta of deltas) await write(chunk(delta))
    },
  }))
  return (await drain(openaiWriter({ baseURL, model: 'm' }))).out
}

test('thinking written into the text is found as well', async () => {
  const write = (...parts: string[]) => speak(...parts.map((content) => ({ content })))
  assert.deepEqual(await write('<th', 'ink>先想', '想</thi', 'nk>\n\n## 你好\n', '正文'), [
    { thought: '先想' },
    { thought: '想' },
    '## 你好\n',
    '正文',
  ])
  // What looks like the end of it for a moment is not lost.
  assert.deepEqual(await write('<think>1 <', ' 2 </', 'b> 3</think>', '好'), [
    { thought: '1 ' },
    { thought: '< 2 ' },
    { thought: '</b> 3' },
    '好',
  ])
  assert.deepEqual(await write('<think></think>好'), ['好'])
  assert.deepEqual(await write('\n<script>\n', 'const a = 1\n</script>'), ['\n<script>\n', 'const a = 1\n</script>'])
  assert.deepEqual(await write('<', 'Stat label="a" value={1} />'), ['<Stat label="a" value={1} />'])
  assert.deepEqual(await write('## 说说 <think> 标签'), ['## 说说 <think> 标签'])
})

test('services have different names for thinking', async () => {
  assert.deepEqual(await speak({ reasoning: '想' }, { content: '好', reasoning: null }), [{ thought: '想' }, '好'])
  const both = { reasoning: '想', reasoning_content: '想' }
  assert.deepEqual(await speak(both, { content: '好' }), [{ thought: '想' }, '好'], 'once')
  assert.deepEqual(await speak({ reasoning: { effort: 'low' } }, { content: '好' }), ['好'], 'no text at all')
})

test('a busy service is tried again, and other failures come with a message for people', async () => {
  const busy = await chatApi((_b, _r, times) =>
    times < 3 ? { status: 503 } : { send: (write) => write(chunk({ content: '好' }, 'stop')) },
  )
  assert.deepEqual((await drain(openaiWriter({ baseURL: busy.baseURL, model: 'm' }))).out, ['好'])
  assert.equal(busy.times(), 3)

  for (const [status, message] of [
    [401, /does not accept the key/],
    [402, /no credit/],
    [400, /model name/],
    [404, /address/],
  ] as const) {
    const api = await chatApi(() => ({ status }))
    await assert.rejects(
      drain(openaiWriter({ baseURL: api.baseURL, key: 'k', model: 'm' })),
      (err: Error) =>
        err instanceof WriterError &&
        message.test(err.message) &&
        new RegExp(`Error: ${status} the reason$`).test(String(err.cause)),
    )
    assert.equal(api.times(), 1)
  }
  const cut = await chatApi(() => ({
    send: (write) => write(chunk({ content: '写到一半' }, 'insufficient_system_resource')),
  }))
  await assert.rejects(drain(openaiWriter({ baseURL: cut.baseURL, model: 'm' })), /very busy/)
  const refused = await chatApi(() => ({ send: (write) => write(chunk({ content: '' }, 'content_filter')) }))
  await assert.rejects(drain(openaiWriter({ baseURL: refused.baseURL, model: 'm' })), /other words/)
  await assert.rejects(drain(openaiWriter({ baseURL: 'http://127.0.0.1:9', model: 'm' })), /cannot be reached/)
})

test('stopping also stops the model', async () => {
  let closed = false
  const { baseURL } = await chatApi((_b, request) => {
    request.socket.on('close', () => (closed = true))
    return {
      async send(write) {
        for (let i = 0; i < 400 && !closed; i++) await write(chunk({ content: '字' }))
      },
    }
  })
  const stop = new AbortController()
  const it = openaiWriter({ baseURL, model: 'm' })({
    system: '',
    turns: [{ role: 'user', content: 'x' }],
    signal: stop.signal,
  })
  assert.equal((await it.next()).value, '字')
  stop.abort()
  await assert.rejects(
    async () => {
      for (;;) if ((await it.next()).done) return
    },
    { name: 'AbortError' },
  )
  await until(() => closed)
})

// --- Looking things up ---------------------------------------------------------------------

/** Remembers what it was asked for. */
function weather() {
  const asked: unknown[] = []
  const tool: Tool = {
    name: 'weather',
    description: 'the weather in a city',
    input: { type: 'object', properties: { city: { type: 'string' } }, required: ['city'] },
    run: async (input) => (asked.push(input), `${input.city}：晴`),
  }
  return { tool, asked }
}
const call = (index: number, part: object) => chunk({ tool_calls: [{ index, ...part }] })

test('a model looks things up, and gets its thinking back with the answer', async () => {
  const bodies: any[] = []
  const { baseURL } = await chatApi((body, _r, times) => {
    bodies.push(body)
    return {
      async send(write) {
        if (times > 1) return write(chunk({ content: '## 晴\n' }, 'stop'))
        await write(chunk({ role: 'assistant', content: '', reasoning_content: '要先' }))
        await write(chunk({ reasoning_content: '查两地' }))
        await write(chunk({ content: '我查一下。' }))
        await write(call(0, { id: 'a', type: 'function', function: { name: 'weather', arguments: '' } }))
        await write(call(0, { function: { arguments: '{"city":' } }))
        await write(call(0, { function: { arguments: '"青岛"}' } }))
        await write(call(1, { id: 'b', type: 'function', function: { name: 'weather', arguments: '{"city":"烟台"}' } }))
        await write(chunk({ content: '' }, 'tool_calls'))
      },
    }
  })
  const { tool, asked } = weather()
  const r = await drain(openaiWriter({ baseURL, key: 'k', model: 'm' }), undefined, [tool])
  assert.deepEqual(r, { out: [{ thought: '要先' }, { thought: '查两地' }, '我查一下。', '## 晴\n'], end: undefined })
  assert.deepEqual(asked, [{ city: '青岛' }, { city: '烟台' }])
  assert.deepEqual(bodies[0].tools, [
    { type: 'function', function: { name: 'weather', description: 'the weather in a city', parameters: tool.input } },
  ])
  assert.equal('tool_choice' in bodies[0], false)
  assert.deepEqual(bodies[1].messages.slice(2), [
    {
      role: 'assistant',
      content: '我查一下。',
      reasoning_content: '要先查两地',
      tool_calls: [
        { id: 'a', type: 'function', function: { name: 'weather', arguments: '{"city":"青岛"}' } },
        { id: 'b', type: 'function', function: { name: 'weather', arguments: '{"city":"烟台"}' } },
      ],
    },
    { role: 'tool', tool_call_id: 'a', content: '青岛：晴' },
    { role: 'tool', tool_call_id: 'b', content: '烟台：晴' },
  ])
})

test('calls that make no sense are answered, and looking things up comes to an end', async () => {
  const bodies: any[] = []
  const { baseURL } = await chatApi((body, _r, times) => {
    bodies.push(body)
    const nonsense = [
      { name: 'weather', arguments: '{"city":' },
      { name: 'weather', arguments: '{}' },
      { name: 'time', arguments: '' },
    ]
    // Complete in one piece, without a number or an id, as some services send them.
    return {
      send: (write) =>
        write(
          chunk(
            { tool_calls: [{ function: nonsense[times - 1] ?? { name: 'weather', arguments: '{"city":"青岛"}' } }] },
            'stop',
          ),
        ),
    }
  })
  const { tool, asked } = weather()
  const r = await drain(openaiWriter({ baseURL, model: 'm' }), undefined, [tool])
  assert.deepEqual(r, { out: [], end: undefined })
  const answers = bodies
    .at(-1)
    .messages.filter((m: any) => m.role === 'tool')
    .map((m: any) => m.content)
  assert.match(answers[0], /JSON/)
  assert.match(answers[1], /Missing: city/)
  assert.match(answers[2], /There is no tool called time/)
  assert.equal(answers[3], '青岛：晴')
  assert.equal(
    new Set(
      bodies
        .at(-1)
        .messages.filter((m: any) => m.role === 'tool')
        .map((m: any) => m.tool_call_id),
    ).size,
    answers.length,
  )
  assert.equal(bodies.length, 9)
  assert.equal(bodies.at(-1).tool_choice, 'none')
  assert.equal(asked.length, 5)
})

test('a model without tools says so in words people understand', async () => {
  const api = await chatApi(() => ({ status: 400 }))
  await assert.rejects(
    drain(openaiWriter({ baseURL: api.baseURL, model: 'm' }), undefined, [weather().tool]),
    /model name/,
  ) // for some other reason
  const server = createServer((_q, r) =>
    r.writeHead(400).end('{"error":{"message":"registry/gemma:2b does not support tools"}}'),
  )
  await assert.rejects(
    drain(openaiWriter({ baseURL: `http://127.0.0.1:${await listen(server)}`, model: 'm' }), undefined, [
      weather().tool,
    ]),
    /cannot use tools/,
  )
})

test('by the Anthropic protocol, a model looks things up the same way', async () => {
  const bodies: any[] = []
  const server = createServer(async (request, response) => {
    let raw = ''
    for await (const part of request) raw += part
    bodies.push(JSON.parse(raw))
    response.writeHead(200, { 'content-type': 'text/event-stream' })
    const send = (e: any) => response.write(`event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`)
    send({
      type: 'message_start',
      message: {
        id: 'm',
        type: 'message',
        role: 'assistant',
        model: 'x',
        content: [],
        stop_reason: null,
        stop_sequence: null,
        usage: { input_tokens: 1, output_tokens: 0 },
      },
    })
    if (bodies.length === 1) {
      send({ type: 'content_block_start', index: 0, content_block: { type: 'thinking', thinking: '', signature: '' } })
      send({ type: 'content_block_delta', index: 0, delta: { type: 'thinking_delta', thinking: '先查' } })
      send({ type: 'content_block_delta', index: 0, delta: { type: 'signature_delta', signature: 'SIGNED' } })
      send({ type: 'content_block_stop', index: 0 })
      send({
        type: 'content_block_start',
        index: 1,
        content_block: { type: 'tool_use', id: 'tu1', name: 'weather', input: {} },
      })
      for (const part of ['{"ci', 'ty":"青岛"}'])
        send({ type: 'content_block_delta', index: 1, delta: { type: 'input_json_delta', partial_json: part } })
      send({ type: 'content_block_stop', index: 1 })
      send({
        type: 'message_delta',
        delta: { stop_reason: 'tool_use', stop_sequence: null },
        usage: { output_tokens: 5 },
      })
    } else {
      send({ type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } })
      send({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: '## 晴\n' } })
      send({ type: 'content_block_stop', index: 0 })
      send({
        type: 'message_delta',
        delta: { stop_reason: 'end_turn', stop_sequence: null },
        usage: { output_tokens: 5 },
      })
    }
    send({ type: 'message_stop' })
    response.end()
  })
  const client = new Anthropic({
    apiKey: 'test-key',
    baseURL: `http://127.0.0.1:${await listen(server)}`,
    maxRetries: 0,
  })
  const { tool, asked } = weather()
  assert.deepEqual(await drain(anthropicWriter({ client, model: 'm' }), undefined, [tool]), {
    out: [{ thought: '先查' }, '## 晴\n'],
    end: undefined,
  })
  assert.deepEqual(asked, [{ city: '青岛' }])
  assert.deepEqual(bodies[0].tools, [
    { name: 'weather', description: 'the weather in a city', input_schema: tool.input },
  ])
  assert.deepEqual(bodies[1].messages.slice(1), [
    {
      role: 'assistant',
      content: [
        { type: 'thinking', thinking: '先查', signature: 'SIGNED' },
        { type: 'tool_use', id: 'tu1', name: 'weather', input: { city: '青岛' } },
      ],
    },
    { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'tu1', content: '青岛：晴' }] },
  ])
})

/** Speaks DeepSeek's search API, as its documentation describes it. */
async function searchApi(answer: (path: string, body: any) => { status?: number; body: unknown }) {
  const seen: { path: string; body: any; key?: string }[] = []
  const server = createServer(async (request, response) => {
    let raw = ''
    for await (const part of request) raw += part
    seen.push({ path: request.url!, body: JSON.parse(raw), key: request.headers.authorization })
    const r = answer(request.url!, JSON.parse(raw))
    response.writeHead(r.status ?? 200, { 'content-type': 'application/json' }).end(JSON.stringify(r.body))
  })
  return { baseURL: `http://127.0.0.1:${await listen(server)}`, seen }
}
const found = (o: object) => ({
  rerank_score: 2.4,
  title: '标题',
  url: 'https://example.com/a',
  snippet: '短',
  summary: '长一些的',
  content: '',
  site_name: null,
  site_icon: null,
  date: null,
  authority: 1,
  ...o,
})

test('DeepSeek searches and opens pages', async () => {
  const { baseURL, seen } = await searchApi((path) =>
    path === '/v1/tools/search'
      ? {
          body: {
            results: [
              found({
                site_name: '示例网',
                date: '2026-10-28T12:00:00Z',
                snippet: '接待 5200 万',
                summary: '前三季度接待 5200 万人次',
              }),
              found({ url: 'https://example.com/b', snippet: '开头', summary: '后面' }),
            ],
          },
        }
      : { body: { title: '标题', content: '# 全文' } },
  )
  const search = deepseekSearch({ baseURL: `${baseURL}/v1/`, key: 'k' })
  const signal = new AbortController().signal
  assert.deepEqual(await search.find('青岛 旅游', signal), [
    {
      url: 'https://example.com/a',
      title: '标题',
      site: '示例网',
      date: '2026-10-28',
      text: '前三季度接待 5200 万人次',
    },
    { url: 'https://example.com/b', title: '标题', text: '开头\n后面' },
  ])
  assert.equal(await search.open!('https://example.com/a', signal), '# 全文')
  assert.deepEqual(seen, [
    { path: '/v1/tools/search', body: { query: '青岛 旅游', count: 8 }, key: 'Bearer k' },
    { path: '/v1/tools/fetch', body: { url: 'https://example.com/a' }, key: 'Bearer k' },
  ])
})

test('what goes wrong while searching is said in words people understand', async () => {
  const signal = new AbortController().signal
  for (const [status, message] of [
    [401, /key/],
    [402, /credit/],
    [400, /does not accept this request/],
  ] as const) {
    const { baseURL } = await searchApi(() => ({ status, body: { error: { message: 'the reason' } } }))
    await assert.rejects(
      deepseekSearch({ baseURL, key: 'k' }).find('x', signal),
      (err: Error) => err instanceof WriterError && message.test(err.message) && /the reason/.test(String(err.cause)),
    )
  }
  const { baseURL } = await searchApi(() => ({ status: 404, body: { error: { message: 'no content' } } }))
  await assert.rejects(
    deepseekSearch({ baseURL, key: 'k' }).open!('https://example.com', signal),
    /page cannot be opened/,
  )
  await assert.rejects(
    deepseekSearch({ baseURL: 'http://127.0.0.1:9', key: 'k' }).find('x', signal),
    /search service cannot be reached/,
  )
})

// --- Sockets --------------------------------------------------------------------------

const CATALOG = {
  components: { Stat: { desc: 'one number', props: 'label: string; value: number', children: 'none' as const } },
  sources: { Orders: { desc: 'orders', fields: { total: { type: 'number' as const } }, params: 'shop?: string' } },
}
const PREPARED = [
  {
    id: 'a',
    ask: '看订单',
    answer: `<script>\nconst rows = useData('Orders', { shop: '一店' })\n</script>\n\n<Stat label="合计" value={rows.reduce((s, r) => s + r.total, 0)} />\n`,
  },
]

async function shop(slow?: Promise<unknown>) {
  const talk = new Conversation({
    catalog: CATALOG,
    system: '',
    prepared: PREPARED,
    pace: 1,
    app: { name: '咖啡店' },
    read: async (_s, p) => {
      if ((p as any).shop === 'slow') await slow
      return [{ total: 3, shop: (p as any).shop }, { total: 4 }]
    },
  })
  const server = createServer((_q, r) => r.end('page'))
  const sockets = serveConversation(server, { conversation: talk })
  open.push(sockets)
  return { talk, server, port: await listen(server) }
}

test('a conversation works the same through a socket', async () => {
  const { talk, port } = await shop()
  const remote = new RemoteConversation(`ws://127.0.0.1:${port}/ws`, { retry: 50 })
  open.push(remote)
  const events: ConversationEvent[] = []
  remote.join((e) => events.push(e))
  remote.ask('看订单') // before the connection is even there
  await until(() => events.some((e) => e.t === 'finish'))
  assert.deepEqual(events[0], {
    t: 'hello',
    mode: 'screen',
    open: false,
    steps: [],
    hints: [{ ask: '看订单' }],
    app: { name: '咖啡店' },
  })
  assert.equal(events[1].t, 'begin')
  const data = events.find((e) => e.t === 'data')
  assert.deepEqual(data, {
    t: 'data',
    source: 'Orders',
    params: { shop: '一店' },
    result: { value: [{ total: 3, shop: '一店' }, { total: 4 }] },
  })
  assert.equal(talk.steps.length, 1)

  assert.deepEqual(await remote.query('Orders', { shop: '二店' }), [{ total: 3, shop: '二店' }, { total: 4 }])
  await assert.rejects(remote.query('Orders', { sql: '1' }), /unknown parameter/)
  await assert.rejects(remote.query('Users', {}), /There is no data source/)

  // Someone else opens the same screen.
  const other = new RemoteConversation(`ws://127.0.0.1:${port}/ws`)
  open.push(other)
  const theirs: ConversationEvent[] = []
  other.join((e) => theirs.push(e))
  await until(() => theirs.some((e) => e.t === 'program'))
  assert.equal(theirs[0].t === 'hello' && theirs[0].steps.length, 1)

  // What somebody changes by hand gets to everybody, without a model.
  const [{ source }] = talk.steps
  other.change(2, `${source}\nmoved`, 'by hand')
  await until(() => events.some((e) => e.t === 'finish' && e.count === 2))
  assert.deepEqual(events.findLast((e) => e.t === 'finish')?.last, {
    ask: 'by hand',
    source: `${source}\nmoved`,
    by: 'hand',
  })
})

test('a lost connection comes back by itself', async () => {
  const { server, port } = await shop()
  const connections = new Set<any>()
  server.on('connection', (s) => connections.add(s))
  const remote = new RemoteConversation(`ws://127.0.0.1:${port}/ws`, { retry: 30 })
  open.push(remote)
  const events: ConversationEvent[] = []
  remote.join((e) => events.push(e))
  await until(() => events.length > 0)
  for (const s of connections) s.destroy()
  await until(() => events.filter((e) => e.t === 'hello').length === 2)
  assert.equal(events[1].t, 'note')
})

test('a change by hand does not wait for a connection, as there may be another picture by then', async () => {
  const { talk, port } = await shop()
  const remote = new RemoteConversation(`ws://127.0.0.1:${port}/ws`)
  open.push(remote)
  const events: ConversationEvent[] = []
  remote.join((e) => events.push(e))
  remote.change(1, '## too early', 'by hand')
  remote.ask('看订单')
  await until(() => events.some((e) => e.t === 'finish'))
  assert.deepEqual(
    talk.steps.map((step) => step.ask),
    ['看订单'],
  )
})

test('the connection ends when nobody listens any more, and a later listener gets a new one', async () => {
  const { talk, port } = await shop(new Promise(() => {}))
  const remote = new RemoteConversation(`ws://127.0.0.1:${port}/ws`)
  open.push(remote)
  const first: ConversationEvent[] = []
  const leave = remote.join((e) => first.push(e))
  await until(() => first.length > 0)
  assert.equal(talk.idle, false)
  const waiting = assert.rejects(remote.query('Orders', { shop: 'slow' }), /connection was lost/)
  leave()
  await waiting
  await until(() => talk.idle)
  assert.equal(first.length, 1) // and nobody was told that something was lost

  const second: ConversationEvent[] = []
  const go = remote.join((e) => second.push(e)) // left and joined at once, as React does while developing
  go()
  remote.join((e) => second.push(e))
  await until(() => second.length > 0)
  assert.deepEqual(
    second.map((e) => e.t),
    ['hello'],
  )
  assert.equal(((await remote.query('Orders', {})) as unknown[]).length, 2)
})

test('pages from elsewhere are turned away, and other paths are left to whoever serves them', async () => {
  const { server, port } = await shop()
  // Silence is only expected from the last one. The others have time to answer, also on a busy computer.
  const attempt = (path: string, origin?: string, ms = 4000) =>
    new Promise<string>((done) => {
      const c = new Client(`ws://127.0.0.1:${port}${path}`, { origin })
      const timer = setTimeout(() => (c.terminate(), done('silent')), ms)
      c.on('open', () => (clearTimeout(timer), c.close(), done('open')))
      c.on('error', (e) => (clearTimeout(timer), done(e.message)))
    })
  assert.equal(await attempt('/ws'), 'open')
  assert.equal(await attempt('/ws', `http://127.0.0.1:${port}`), 'open')
  assert.match(await attempt('/ws', 'https://evil.example'), /403/)
  assert.match(await attempt('/hmr'), /404/)
  server.on('upgrade', () => {}) // a dev server, say
  assert.equal(await attempt('/hmr', undefined, 200), 'silent')
})

test('what nobody would ask for does not end the server, and neither does a line that breaks off', async () => {
  const { server, port } = await shop()
  /** Gives the first line of the answer, or nothing where the line breaks off before one comes. */
  const dial = (target: string, breaksOff = false) =>
    new Promise<string>((done) => {
      const line = connect(port, '127.0.0.1')
      line.on('error', () => {})
      line.on('close', () => done(''))
      line.on('data', (said) => {
        done(String(said).split('\r\n')[0])
        line.destroy()
      })
      line.write(`GET ${target} HTTP/1.1\r\nHost: x\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n`)
      if (breaksOff) setTimeout(() => line.resetAndDestroy(), 50)
    })
  const strange = ['//', '//[', 'http://[', 'http://x:99999/', '/%', '*']
  for (const target of strange) assert.equal(await dial(target), 'HTTP/1.1 404 Not Found', target)
  server.on('upgrade', () => {}) // a dev server, say, that wants none of them either
  assert.deepEqual(await Promise.all([...strange, '/hmr'].map((target) => dial(target, true))), Array(7).fill(''))
  assert.equal(await (await fetch(`http://127.0.0.1:${port}/`)).text(), 'page')
})

test('nonsense on the socket is ignored', async () => {
  const { port, talk } = await shop()
  const c = new Client(`ws://127.0.0.1:${port}/ws`)
  await new Promise((r) => c.on('open', r))
  for (const m of [
    '',
    'x',
    '[]',
    'null',
    '{"t":"ask"}',
    '{"t":"query","id":"1"}',
    '{"t":"problems","list":3,"version":1}',
    '{"t":"problems","list":["which one?"]}',
    '{"t":"edit","number":"1"}',
    '{"t":"change","number":1,"source":["no text"],"what":"by hand"}',
    '{"t":"change","number":1,"source":"## no words for it"}',
    '{"t":"constructor"}',
  ])
    c.send(m)
  const replies: string[] = []
  c.on('message', (m) => replies.push(String(m)))
  c.send(JSON.stringify({ t: 'query', id: 7, source: 'Orders', params: {} }))
  await until(() => replies.some((r) => r.includes('"id":7')))
  assert.equal(talk.steps.length, 0)
  c.close()
})

test('what goes wrong with one request or message is told to whoever runs this, and the next one is heard', async () => {
  const Orders = { ...CATALOG.sources.Orders, params: 'like?: any' }
  const talk = new Conversation({ catalog: { ...CATALOG, sources: { Orders } }, system: '', read: async () => [] })
  talk.ask = () => {
    throw new Error('not today')
  }
  const wrong: unknown[] = []
  const server = createServer()
  const allowOrigin = (origin: string) => new URL(origin).hostname === '127.0.0.1'
  open.push(serveConversation(server, { conversation: talk, allowOrigin, onError: (err) => wrong.push(err) }))
  const at = `ws://127.0.0.1:${await listen(server)}/ws`
  // What a page says that was opened from a file.
  const file = new Client(at, { origin: 'null' })
  assert.match(await new Promise((r) => file.on('error', (err) => r(err.message))), /500/)
  const c = new Client(at, { origin: 'http://127.0.0.1' })
  const replies: string[] = []
  c.on('message', (m) => replies.push(String(m)))
  await new Promise((r) => c.on('open', r))
  c.send(JSON.stringify({ t: 'ask', text: '看订单' }))
  // Going through this level by level takes more room than there is.
  c.send(`{"t":"query","id":1,"source":"Orders","params":{"like":${'['.repeat(50_000)}${']'.repeat(50_000)}}}`)
  c.send(JSON.stringify({ t: 'query', id: 2, source: 'Orders', params: {} }))
  await until(() => replies.some((r) => r.includes('"id":2')))
  assert.deepEqual(wrong.map(String), ['TypeError: Invalid URL', 'Error: not today'])
  assert.match(replies.find((r) => r.includes('"id":1'))!, /"error"/)
  c.close()
})

test('a chat can be taken up again and changed through a socket', async () => {
  const answers = ['one', 'two', 'two again', 'other']
  const talk = new Conversation({
    mode: 'chat',
    catalog: CATALOG,
    system: '',
    read: async () => [],
    write: async function* () {
      yield answers.shift() ?? ''
    },
  })
  const server = createServer()
  open.push(serveConversation(server, { conversation: talk }))
  const remote = new RemoteConversation(`ws://127.0.0.1:${await listen(server)}/ws`)
  open.push(remote)
  const events: ConversationEvent[] = []
  remote.join((e) => events.push(e))
  const done = (n: number) => until(() => events.filter((e) => e.t === 'finish').length === n)
  remote.ask('first')
  await done(1)
  remote.ask('second')
  await done(2)
  remote.retry()
  await done(3)
  assert.deepEqual(
    talk.steps.map((s) => s.source),
    ['one', 'two again'],
  )
  remote.edit(1, 'something else')
  await done(4)
  assert.deepEqual(
    talk.steps.map((s) => `${s.ask}: ${s.source}`),
    ['something else: other'],
  )
})

test('what a page finds wrong reaches the model through a socket, unless there is another program by now', async () => {
  const asked: string[] = []
  const talk = new Conversation({
    catalog: CATALOG,
    system: '',
    read: async () => [],
    write: async function* ({ turns }) {
      asked.push(turns.at(-1)!.content)
      yield `## Answer ${asked.length}\n`
    },
  })
  const server = createServer()
  open.push(serveConversation(server, { conversation: talk }))
  const remote = new RemoteConversation(`ws://127.0.0.1:${await listen(server)}/ws`)
  open.push(remote)
  let version = 0
  let finished = 0
  remote.join((e) => {
    if (e.t === 'program') ({ version } = e)
    if (e.t !== 'finish' || ++finished > 2) return
    remote.problems([`wrong in ${finished}`], finished === 1 ? version - 1 : version)
  })
  for (const n of [1, 2]) {
    remote.ask(`question ${n}`)
    await until(() => finished === n)
    await talk.settled()
  }
  await until(() => asked.length > 2)
  assert.equal(asked.length, 3)
  assert.match(asked[2], /^- wrong in 2$/m)
})

test('messages come in the language asked for', async () => {
  const api = await chatApi(() => ({ status: 401 }))
  for (const language of ['zh-CN', 'zh'])
    await assert.rejects(drain(openaiWriter({ baseURL: api.baseURL, model: 'm', language })), /不接受这个密钥/)
})

test('pictures come with whom to name, and the same words are searched once', async () => {
  const asked: string[] = []
  const server = createServer((request, response) => {
    asked.push(request.url!)
    response.writeHead(request.url!.includes('busy') ? 429 : 200, { 'content-type': 'application/json' })
    response.end(
      JSON.stringify({
        results: [
          {
            title: 'Red panda',
            url: 'https://pics.example/1.jpg',
            thumbnail: 'https://pics.example/1s.jpg',
            width: 800,
            height: 600,
            creator: 'Ada',
            license: 'by-sa',
            foreign_landing_url: 'https://pics.example/1',
          },
          { title: null, url: 'https://pics.example/2.jpg', license: 'cc0' },
        ],
      }),
    )
  })
  const find = openversePictures({ baseURL: `http://127.0.0.1:${await listen(server)}`, count: 2 })
  const found = await find(' red panda ')
  assert.deepEqual(found, [
    {
      url: 'https://pics.example/1.jpg',
      thumbnail: 'https://pics.example/1s.jpg',
      alt: 'Red panda',
      width: 800,
      height: 600,
      page: 'https://pics.example/1',
      credit: 'Ada · CC BY-SA',
    },
    { url: 'https://pics.example/2.jpg', alt: 'red panda', credit: 'CC0' },
  ])
  assert.equal(await find('red panda'), found)
  assert.deepEqual(asked, ['/v1/images/?q=red+panda&page_size=2&mature=false'])
  await assert.rejects(find('busy'), (err: Error) => err instanceof WriterError && /very busy/.test(err.message))
})
