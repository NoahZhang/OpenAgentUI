import { mkdtemp, rm } from 'node:fs/promises'
import { request } from 'node:http'
import { connect } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after } from 'node:test'
import { type ConversationEvent, RemoteConversation, type Step } from '@openagentui/core'
import { type City, type CityOptions, startCity } from '../server/city.ts'
import { type Config, config } from '../server/config.ts'

/** What to do when the tests of a file are over. The last one goes first. */
export const cleanup: (() => unknown)[] = []
after(async () => {
  for (const run of cleanup.reverse()) await run()
})
export const tick = (ms: number) => new Promise((r) => setTimeout(r, ms))
export async function until<T>(check: () => T | Promise<T>, ms = 15_000): Promise<T> {
  const end = Date.now() + ms
  for (;;) {
    const v = await check()
    if (v) return v
    if (Date.now() > end) throw new Error('Waited too long')
    await tick(20)
  }
}

export const NONE: Config['model'] = { openai: {}, anthropic: {} }
/** Nothing of what is set up on this computer: no model, no keys, and data that is gone afterwards. */
export const settings = (dataDir: string, more: Partial<Config> = {}): Config => ({
  ...config,
  language: 'en',
  port: 0,
  databaseUrl: process.env.TEST_DATABASE_URL,
  dataDir,
  opening: '',
  model: { ...NONE },
  search: {},
  settingsFile: join(dataDir, 'settings.json'),
  ontology: { ...config.ontology, url: undefined, types: undefined },
  ...more,
})
export const folder = async () => {
  const dir = await mkdtemp(join(tmpdir(), 'city-'))
  cleanup.push(() => rm(dir, { recursive: true, force: true }))
  return dir
}
/** Prepared answers are there at once: nobody watches them being written. */
export async function start(c: Config, options?: CityOptions): Promise<City> {
  const city = await startCity(c, () => (_q, r) => void r.end('page'), { pace: 0, ...options })
  let closed: Promise<void> | undefined
  const { close } = city
  city.close = () => (closed ??= close())
  cleanup.push(() => city.close())
  return city
}

/** A page that shows a chat, or a big screen, which may be about one thing or another. */
export function visit(city: City, name: string, { mode = 'chat', lang = 'en', ...more }: Record<string, string> = {}) {
  const events: ConversationEvent[] = []
  let steps: Step[] = []
  const at = `ws://127.0.0.1:${city.port}/ws?${new URLSearchParams({ [mode]: name, lang, ...more })}`
  const port = new RemoteConversation(at)
  port.join((e) => {
    if (e.t === 'hello') steps = e.steps
    if (e.t === 'finish') steps = e.last ? [...steps.slice(0, e.count - 1), e.last] : []
    events.push(e)
  })
  cleanup.push(() => port.close())
  const finished = (n = 1) => until(() => events.filter((e) => e.t === 'finish').length >= n)
  return { port, events, finished, steps: () => steps }
}
/** The databases of some tests are used again and again. */
export const unique = `t${Date.now().toString(36)}`

/** Plain HTTP, so that every header can be what a stranger would send. */
export function call(
  city: City,
  path: string,
  body?: unknown,
  { method, ...headers }: Record<string, string> = {},
): Promise<{ status: number; body: any }> {
  const host = `127.0.0.1:${city.port}`
  const said = body === undefined ? '' : JSON.stringify(body)
  return new Promise((done, fail) => {
    const r = request(
      {
        host: '127.0.0.1',
        port: city.port,
        path,
        method: method ?? (body === undefined ? 'GET' : 'POST'),
        headers: {
          host,
          ...(said && { origin: `http://${host}`, 'content-type': 'application/json' }),
          'content-length': Buffer.byteLength(said), // for DELETE, Node.js does not say it by itself
          ...headers,
        },
      },
      async (response) => {
        let raw = ''
        for await (const part of response) raw += part
        done({ status: response.statusCode!, body: JSON.parse(raw || 'null') })
      },
    )
    r.on('error', fail)
    r.end(said)
  })
}

/** With these, a request asks for a socket. */
export const UPGRADE = 'Connection: Upgrade\r\nUpgrade: websocket\r\n'
/**
 * Asks for any address, also for one that no browser would send. Gives the first line of the answer, or nothing where
 * the line breaks off before there is one.
 */
export const dial = (port: number, target: string, headers = '', breaksOff = false) =>
  new Promise<string>((done) => {
    const line = connect(port, '127.0.0.1')
    line.on('error', () => {})
    line.on('close', () => done(''))
    line.on('data', (said) => {
      done(String(said).split('\r\n')[0])
      line.destroy()
    })
    line.write(`GET ${target} HTTP/1.1\r\nHost: 127.0.0.1\r\n${headers}\r\n`)
    if (breaksOff) setTimeout(() => line.resetAndDestroy(), 50)
  })
