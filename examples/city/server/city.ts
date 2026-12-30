import { createServer, type IncomingMessage, type RequestListener, type Server, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { join } from 'node:path'
import { Conversation, type Json, nearest, type Search, type Writer } from '@openagentui/core'
import { checkInThread, serveConversation } from '@openagentui/server'
import { CHAT, cityCatalog, cityPrompt, type Kind } from '../shared/catalog.ts'
import type { ObjectQuery, Ontology } from '../shared/ontology.ts'
import type { Config } from './config.ts'
import { connectOntology, type OntologySource } from './ontology-mcp.ts'
import { isHome, Settings, settingsApi } from './settings.ts'
import { chats, forget, openDatabase, screens, type TalkId, TalkStore, talkKey } from './store.ts'
import { LANGUAGES, serverWords } from './words.ts'

/** More screens than this are most likely a mistake, or somebody trying names. */
const MOST_SCREENS = 50
/** Chats that nobody has open are kept in memory up to this many. The rest is in the database. */
const MOST_CHATS = 100

export interface City {
  server: Server
  port: number
  close(): Promise<void>
}

export interface Platform {
  platform: OntologySource
  ontology: Ontology
  /** All of it is made up. The prepared answers belong to it, and mean nothing anywhere else. */
  sample: boolean
}

/** The ontology platform, or a sample where no address is set. The samples speak every language. */
export async function openPlatform(config: Config, language: string, kind: Kind): Promise<Platform> {
  const { url, token, describeTool, queryTool, types } = config.ontology
  // The sample city is behind MCP like a real platform, to show how one is connected. Other samples are read directly.
  if (!url && kind.sample) {
    const { ontology, query } = kind.sample(language)
    const platform: OntologySource = {
      describe: async () => ontology,
      query: async (type, q) => query(type, q),
      close: async () => {},
    }
    return { platform, ontology: pick(ontology, types), sample: true }
  }
  const platform = await connectOntology({
    url,
    token,
    describeTool,
    queryTool,
    command: {
      command: process.execPath,
      args: [join(import.meta.dirname, 'mock-mcp.ts'), '--stdio', '--language', language],
    },
  })
  return { platform, ontology: pick(await platform.describe(), types), sample: !url }
}

export interface CityOptions {
  /**
   * The sorts of pages this is for, by name and all of one mode. The chat by default. A page says
   * with ?about=… which one it is. If it does not, it is the first.
   */
  kinds?: Record<string, Kind>
  /** What it says it is when another one looks for a free port. */
  name?: string
  /** These take the place of the model and the search that are set up. For tests. */
  write?: Writer
  search?: Search
  /** Milliseconds between pieces of a prepared answer. 0 shows it at once, which is for tests, too. */
  pace?: number
}

/** Puts the parts together: ontology platform, database, model, sockets and pages. */
export async function startCity(
  config: Config,
  pages: (server: Server) => RequestListener | Promise<RequestListener>,
  { kinds = { chat: CHAT }, name = 'openagentui-city', ...options }: CityOptions = {},
): Promise<City> {
  const words = serverWords(config.language)
  const wanted = await choosePort(config, name) // before anything is opened: two servers must not share a database
  const settings = await Settings.open(config, options)
  const db = await openDatabase({ url: config.databaseUrl, dir: config.dataDir })

  const [first] = Object.values(kinds)
  const kindOf = (at: URL): Kind | undefined => {
    const about = at.searchParams.get('about')
    return about === null ? first : Object.hasOwn(kinds, about) ? kinds[about] : undefined
  }
  const platforms = new Map<string, Promise<Platform>>()
  const platformFor = (kind: Kind, language: string) => {
    const which = config.ontology.url ? '' : `${kind.sample ? kind.id : ''} ${language}`
    let there = platforms.get(which)
    if (!there) {
      there = openPlatform(config, language, kind)
      platforms.set(which, there)
      there.catch(() => platforms.delete(which)) // it may be back the next time
    }
    return there
  }
  const usual = await platformFor(first, config.language)

  const isScreen = first.mode === 'screen'
  const open = new Map<string, { talk: Conversation; id: TalkId; kind: Kind; sample: boolean; about: () => Json }>()
  const conversation = async (kind: Kind, name: string, language: string): Promise<Conversation | null> => {
    const id: TalkId = { kind: kind.id, mode: kind.mode, name, language }
    const key = talkKey(id)
    const { platform, ontology, sample } = await platformFor(kind, id.language)
    const known = open.get(key)
    if (known) {
      open.delete(key) // to the end: used last
      open.set(key, known)
      return known.talk
    }
    if (!/^[\w-]{1,40}$/.test(id.name)) return null
    if (isScreen && open.size >= MOST_SCREENS) return null
    const tooMany = isScreen ? 0 : Math.max(0, open.size - MOST_CHATS + 1)
    for (const [k, o] of [...open].slice(0, tooMany)) if (o.talk.idle) open.delete(k)

    const about = () => ({
      ontology: ontology as unknown as Json,
      sample,
      refresh: config.refresh,
      model: settings.model(id.language)?.name ?? null,
      search: Boolean(settings.model(id.language) && settings.search(id.language)),
      settings: settings.editable,
    })
    const talk = new Conversation({
      mode: id.mode,
      catalog: cityCatalog(ontology, id.language, kind),
      system: cityPrompt(kind, ontology, id.language, sample),
      app: about(),
      prepared: sample ? kind.examples(id.language) : [],
      pace: options.pace,
      read: (type, q) => platform.query(type, q as ObjectQuery),
      write: settings.model(id.language)?.write,
      thoughts: true, // some think for a minute, and a page where nothing happens looks broken
      search: settings.search(id.language),
      check: checkInThread, // a program with slow steps would hold up all the others here
      store: new TalkStore(db, id),
      onError: (err, what) => console.error(`[city] ${key}: ${what}:`, err instanceof Error ? err.message : err),
    })
    open.set(key, { talk, id, kind, sample, about })
    void talk.ready.then(() => greet(talk, id, kind, sample))
    return talk
  }
  /** A big screen always shows something. A chat waits. */
  const greet = (talk: Conversation, id: TalkId, kind: Kind, sample: boolean) => {
    const opening = config.opening ?? (sample ? kind.examples(id.language)[0].ask : undefined)
    if (isScreen && talk.steps.length === 0 && opening && (settings.model(id.language) || sample)) talk.ask(opening)
  }
  /** Another model was chosen on a page. Everyone goes on with it, nothing starts over. */
  const changed = () => {
    console.log(words.modelIs(settings.model(config.language)?.name ?? null))
    for (const { talk, id, kind, sample, about } of open.values()) {
      talk.update({ write: settings.model(id.language)?.write, search: settings.search(id.language), app: about() })
      greet(talk, id, kind, sample)
    }
  }
  /** On your own computer, a web page from elsewhere must not get in under a name of its own. */
  const isOurs = (host: string | undefined) =>
    !isHome(config.host) || isHome(host) || config.origins.some((o) => URL.parse(o)?.host === host)
  const mayTalk = (origin: string, request: IncomingMessage) =>
    (URL.parse(origin)?.host === request.headers.host && isOurs(request.headers.host)) ||
    config.origins.includes(origin)

  const server = createServer((request, response) => {
    const at = new URL(request.url ?? '/', 'http://x')
    if (!isOurs(request.headers.host)) return json(response, 403, { error: words.openAt(wanted) })
    if (at.pathname.startsWith('/api/'))
      void api(at, request, response).catch((err) =>
        json(response, 500, { error: String(err instanceof Error ? err.message : err) }),
      )
    else page(request, response)
  })
  const api = async (at: URL, request: IncomingMessage, response: ServerResponse) => {
    const language = languageOf(at)
    if (at.pathname.startsWith('/api/settings'))
      return json(response, ...(await settingsApi(at.pathname, request, settings, changed, language)))
    const kind = kindOf(at)
    if (!kind) return json(response, 404, { error: 'not found' })
    const one = /^\/api\/chats\/([\w-]{1,40})$/.exec(at.pathname)?.[1]
    if (one && !isScreen && request.method === 'DELETE') {
      // Only pages of ours may do this. Browsers always say where such a request is from.
      if (!request.headers.origin || !mayTalk(request.headers.origin, request))
        return json(response, 403, { error: 'not from here' })
      const id: TalkId = { kind: kind.id, mode: kind.mode, name: one, language }
      const talk = open.get(talkKey(id))?.talk
      talk?.stop()
      open.delete(talkKey(id))
      await talk?.saved() // otherwise what was just stopped would come after, and bring the chat back
      await forget(db, id)
      return json(response, 200, { ok: true })
    }
    if (request.method !== 'GET') return json(response, 405, { error: 'GET only' })
    if (at.pathname === '/api/health') {
      const { ontology } = await platformFor(kind, language)
      return json(response, 200, {
        ok: true,
        app: name,
        database: db.kind,
        ontology: ontology.name,
        types: ontology.types.length,
        model: settings.model(language)?.name ?? null,
        search: Boolean(settings.search(language)),
      })
    }
    if (at.pathname === '/api/screens' && isScreen)
      return json(response, 200, { screens: await screens(db, kind.id, at.searchParams.get('uses') ?? undefined) })
    if (at.pathname === '/api/chats' && !isScreen)
      return json(response, 200, { chats: await chats(db, kind.id, language) })
    return json(response, 404, { error: 'not found' })
  }
  const page = await pages(server)
  const sockets = serveConversation(server, {
    conversation: (request) => {
      const at = new URL(request.url!, 'http://x')
      const kind = kindOf(at)
      // ?chat=… or ?screen=…. Whoever asks for the other sort has the wrong server.
      const name = at.searchParams.get(first.mode)
      return kind && name !== null ? conversation(kind, name, languageOf(at)) : null
    },
    allowOrigin: mayTalk,
    onError: (err) => console.error('[city] socket', err),
  })
  await new Promise<void>((done, fail) => server.once('error', fail).listen(wanted, config.host, done))

  const { port } = server.address() as AddressInfo
  const model = settings.model(config.language)
  const home = `http://${config.host}:${port}`
  for (const [what, value] of [
    [words[first.mode], `${home}/`],
    [words.database, db.kind === 'postgres' ? 'PostgreSQL' : words.embedded(config.dataDir)],
    [words.platform, config.ontology.url ?? words.sample(usual.ontology.name)],
    [words.model, model ? words.using(model.name, Boolean(settings.search(config.language))) : words.noModel],
  ])
    console.log(`${what}${words.colon}${value}`)

  return {
    server,
    port,
    async close() {
      for (const { talk } of open.values()) talk.stop()
      sockets.close()
      server.closeAllConnections()
      await new Promise((done) => server.close(done))
      for (const p of platforms.values()) await p.then(({ platform }) => platform.close()).catch(() => {})
      // What was finished or stopped a moment ago may still be on its way into the database.
      await Promise.all([...open.values()].map(({ talk }) => talk.saved()))
      await db.close()
    },
  }
}

const languageOf = (at: URL) => nearest(LANGUAGES, at.searchParams.get('lang') ?? 'en')!

/** The usual port is often taken by some other program. */
async function choosePort({ port, host, anyPort, language }: Config, name: string): Promise<number> {
  if (port === 0) return 0
  for (let p = port; p < port + 20; p++) {
    const free = await new Promise<boolean>((done) => {
      const probe = createServer()
      probe.once('error', () => done(false)).listen(p, host, () => probe.close(() => done(true)))
    })
    if (free) return p
    const there = await fetch(`http://127.0.0.1:${p}/api/health`, { signal: AbortSignal.timeout(1000) })
      .then(
        (r) => r.json() as Promise<{ app?: string }>,
        () => null,
      )
      .catch(() => null)
    if (there?.app === name) throw new Error(serverWords(language).running(p))
    if (!anyPort) break
  }
  throw new Error(serverWords(language).portTaken(port))
}

function pick(ontology: Ontology, only: string[] | undefined): Ontology {
  if (!only) return ontology
  const missing = only.filter((n) => !ontology.types.some((t) => t.name === n))
  if (missing.length) console.warn(`[city] The ontology has no types called ${missing.join(', ')}`)
  return { ...ontology, types: ontology.types.filter((t) => only.includes(t.name)) }
}

function json(response: ServerResponse, status: number, body: unknown) {
  response.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
  response.end(JSON.stringify(body))
}
