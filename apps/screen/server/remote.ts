import { createHash, randomBytes } from 'node:crypto'
import { chmod, mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { createServer, type IncomingMessage, type RequestListener, type Server } from 'node:http'
import type { AddressInfo, Socket } from 'node:net'
import { type NetworkInterfaceInfo, networkInterfaces } from 'node:os'
import { dirname } from 'node:path'
import type { Duplex } from 'node:stream'
import { nearest } from '@openagentui/core'
import { type WebSocket, WebSocketServer } from 'ws'
import * as z from 'zod/v4'
import type { CityOptions } from '../../../examples/city/server/city.ts'
import { atThisComputer, body, isHome } from '../../../examples/city/server/settings.ts'
import type { Errand, FromPhone, FromWall, Invitation, Phone, ToPhone, ToWall } from '../shared/remote.ts'

/**
 * Lets phones say what a big screen should do. A phone gets in by reading a code from the screen, which works once and
 * for a few minutes. What it is given for that belongs to this one screen, until somebody takes it away there.
 *
 * Usually nobody but this computer can reach the server, and that stays so. For phones there is an entrance of its own.
 * It is open only while a code waits to be read, or a screen is open that phones belong to. Behind it there is nothing
 * but the page for phones, and the few things that they can ask for. No data, no documents, no settings.
 */
export interface RemoteOptions {
  /** Where it is written down which phones belong to which screen. */
  file: string
  /** Where the entrance listens. Everywhere, unless said otherwise. */
  host?: string
  /** Without one, the first that is free after the one of the page. */
  port?: number
  /** The address by which phones reach the server where they need no such entrance, because another server is in front. */
  url?: string
  /** The page is made while it is asked for, out of many files. */
  fresh?: boolean
  /** Seconds for which the entrance stays open after the screen was closed, as that may only be loaded again. */
  grace?: number
  /** Of what is said on the console. */
  language?: string
}

const PATH = '/remote'
const PAGE = '/remote.html'
/** Seconds for which a code is good. */
const GOOD = 300
/** More than this for one server are not phones that somebody uses. */
const MOST_PHONES = 50
/** Milliseconds for the first word, and between two looks at whether somebody is still there. */
const PATIENCE = 10_000
const HEARTBEAT = 15_000
/** Milliseconds for a line that is meant for somebody else, who may have to connect to something first. */
const UNTAKEN = 60_000
/** How many things a phone may ask for at once, and in a second after that. A finger that turns the globe asks for many. */
const [BURST, RATE] = [120, 60]

const SECRET = z.string().regex(/^[\w-]{20,60}$/)
const ID = z.string().min(1).max(200)
const ERRAND: z.ZodType<Errand> = z.discriminatedUnion('do', [
  z.object({ do: z.literal('pick'), name: z.string().max(200).nullable() }),
  z.object({
    do: z.literal('look'),
    view: z.record(z.string().max(20), z.number()).refine((view) => Object.keys(view).length <= 8),
  }),
  z.object({
    do: z.literal('set'),
    id: ID,
    value: z.union([z.string().max(2000), z.number(), z.boolean(), z.null(), z.array(z.string().max(200)).max(200)]),
  }),
  z.object({ do: z.literal('ask'), text: z.string().trim().min(1).max(2000) }),
  z.object({ do: z.literal('stop') }),
  z.object({ do: z.literal('undo') }),
  z.object({ do: z.literal('show'), id: ID }),
  z.object({ do: z.literal('play'), on: z.boolean() }),
  z.object({ do: z.literal('enlarge'), id: ID.nullable() }),
  z.object({ do: z.literal('alarm'), go: z.boolean() }),
])
const FROM_PHONE: z.ZodType<FromPhone> = z.discriminatedUnion('t', [
  z.object({
    t: z.literal('pair'),
    code: SECRET,
    name: z.string().trim().min(1).max(40),
    token: SECRET.optional().catch(undefined),
  }),
  z.object({ t: z.literal('phone'), token: SECRET }),
  z.object({ t: z.literal('do'), errand: ERRAND }),
])
/**
 * What a screen says about itself goes on as it is. It is a page of ours, and a phone only writes it down. Only what is
 * read here has to fit.
 */
const BOARD = z.looseObject({ pictures: z.array(z.looseObject({ id: ID })).optional() })
const FROM_WALL = z.discriminatedUnion('t', [
  z.object({ t: z.literal('wall'), id: SECRET }),
  z.object({ t: z.literal('board'), board: BOARD }),
  z.object({ t: z.literal('look'), id: ID, look: z.string().regex(/^data:image\/jpeg;base64,[\w+/]+=*$/) }),
  z.object({ t: z.literal('view'), view: z.record(z.string(), z.number()) }),
  z.object({ t: z.literal('drop'), phone: ID }),
]) as unknown as z.ZodType<FromWall>

const DAY = 24 * 60 * 60 * 1000
/** A phone that nobody has used for so long does not come back, and the entrance must not stay open for it. */
const KEPT = 60 * DAY
/** `seen` is when it was used last, give or take a day. */
const KNOWN = z.object({ id: z.string(), wall: z.string(), name: z.string(), hash: z.string(), seen: z.number() })
type Known = z.infer<typeof KNOWN>

const secret = (bytes: number) => randomBytes(bytes).toString('base64url')
/** What is written down does not let anybody in. */
const hashOf = (text: string) => createHash('sha256').update(text).digest('base64url')

const isKept = ({ seen }: Known) => Date.now() - seen < KEPT

/** Which phones may do what, kept in a file that only this user can read. */
class Book {
  private readonly file: string
  private list: Known[] = []
  private saving: Promise<unknown> = Promise.resolve()

  private constructor(file: string) {
    this.file = file
  }

  static async open(file: string): Promise<Book> {
    const book = new Book(file)
    try {
      // What is not a phone in there says nothing about the others.
      book.list = z
        .array(z.unknown())
        .parse(JSON.parse(await readFile(file, 'utf8')))
        .map((one) => KNOWN.safeParse(one).data)
        .filter((phone) => phone !== undefined && isKept(phone)) as Known[]
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT')
        console.warn(`[screen] ${file} cannot be read and is left out: ${err instanceof Error ? err.message : err}`)
    }
    return book
  }

  of(wall: string): readonly Known[] {
    return this.list.filter((phone) => phone.wall === wall)
  }
  by(token: string): Known | undefined {
    const hash = hashOf(token)
    return this.list.find((phone) => phone.hash === hash && isKept(phone))
  }
  /** Somebody uses it. */
  touch(phone: Known) {
    if (Date.now() - phone.seen < DAY) return
    phone.seen = Date.now()
    this.save()
  }
  /** Gives what the phone has to show from now on. It is not kept here. */
  add(wall: string, name: string): { phone: Known; token: string } {
    const token = secret(32)
    // The same sort of phone twice is told apart by a number.
    const names = this.of(wall).map((phone) => phone.name)
    let n = 1
    while (names.includes(n > 1 ? `${name} ${n}` : name)) n++
    const phone = { id: secret(6), wall, name: n > 1 ? `${name} ${n}` : name, hash: hashOf(token), seen: Date.now() }
    this.list = [...this.list.slice(-(MOST_PHONES - 1)), phone]
    this.save()
    return { phone, token }
  }
  drop(id: string) {
    this.list = this.list.filter((phone) => phone.id !== id)
    this.save()
  }
  saved = () => this.saving

  private save() {
    const text = JSON.stringify(this.list, null, 2)
    this.saving = this.saving.then(async () => {
      try {
        await mkdir(dirname(this.file), { recursive: true })
        await writeFile(`${this.file}.new`, text, { mode: 0o600 })
        await chmod(`${this.file}.new`, 0o600)
        await rename(`${this.file}.new`, this.file)
      } catch (err) {
        // It works all the same, until the server is started again.
        console.warn(`[screen] ${this.file} cannot be written: ${err instanceof Error ? err.message : err}`)
      }
    })
  }
}

/** A page with a big screen, and what it has said about itself last, for a phone that comes later. */
interface Wall {
  id: string
  socket: WebSocket
  board?: string
  looks: Map<string, string>
}

export function remoteControl(o: RemoteOptions): NonNullable<CityOptions['also']> {
  return async ({ server, pages, mayTalk }) => {
    const book = await Book.open(o.file)
    const walls = new Map<string, Wall>()
    const phones = new Map<WebSocket, Known>()
    const codes = new Map<string, { wall: string; timer: ReturnType<typeof setTimeout> }>()

    const say = (ws: WebSocket, m: ToPhone | ToWall | string) => {
      if (ws.readyState === ws.OPEN) ws.send(typeof m === 'string' ? m : JSON.stringify(m))
    }
    const socketsOf = (is: (phone: Known) => boolean) => [...phones].filter(([, phone]) => is(phone)).map(([ws]) => ws)
    const toPhones = (wall: string, m: ToPhone | string) => {
      for (const ws of socketsOf((phone) => phone.wall === wall)) say(ws, m)
    }
    /** The screen shows which phones it listens to. */
    const tellWall = (id: string) => {
      const wall = walls.get(id)
      if (!wall) return
      const list = book.of(id).map(
        (phone): Phone => ({
          id: phone.id,
          name: phone.name,
          here: socketsOf((other) => other.id === phone.id).length > 0,
        }),
      )
      say(wall.socket, { t: 'phones', phones: list })
    }

    const welcome = (ws: WebSocket, phone: Known) => {
      phones.set(ws, phone)
      book.touch(phone)
      const wall = walls.get(phone.wall)
      if (!wall) say(ws, { t: 'away' })
      // The first one that comes makes the screen say what there is. That takes a moment.
      else if (wall.board) say(ws, wall.board)
      for (const look of wall?.looks.values() ?? []) say(ws, look)
      tellWall(phone.wall)
    }
    const drop = (id: string) => {
      book.drop(id)
      for (const ws of socketsOf((phone) => phone.id === id)) {
        phones.delete(ws)
        say(ws, { t: 'unknown' })
        ws.close()
      }
      void shutIfIdle()
    }

    // --- What arrives ----------------------------------------------------------------

    /** The first thing that a phone says. True when it is known after that. */
    const enter = (ws: WebSocket, m: FromPhone): boolean => {
      if (m.t === 'pair') {
        const invited = codes.get(m.code)
        if (invited) {
          const before = m.token && book.by(m.token)
          if (before) {
            drop(before.id)
            tellWall(before.wall)
          }
          const { phone, token } = book.add(invited.wall, m.name)
          end(m.code)
          say(ws, { t: 'paired', token })
          welcome(ws, phone)
          return true
        }
      } else if (m.t === 'phone') {
        const phone = book.by(m.token)
        if (phone) {
          welcome(ws, phone)
          return true
        }
      }
      say(ws, { t: 'unknown' })
      return false
    }
    /** Of two pages with the same id, the first one keeps it, if it is still there. After a reload, it is not. */
    const hang = async (ws: WebSocket, id: string): Promise<Wall | undefined> => {
      const before = walls.get(id)?.socket
      if (before && before !== ws) {
        if (await answers(before)) {
          say(ws, { t: 'taken' })
          return undefined
        }
        before.terminate()
      }
      const wall: Wall = { id, socket: ws, looks: new Map() }
      walls.set(id, wall)
      tellWall(id)
      // Its phones find the way back by themselves, also after the server was started again.
      if (book.of(id).length && isAlone() && !o.url)
        openEntrance().catch((err) => console.warn('[screen]', err instanceof Error ? err.message : err))
      return wall
    }
    const fromWall = (wall: Wall, m: FromWall) => {
      if (m.t === 'board') {
        const kept = new Set(m.board.pictures?.map((picture) => picture.id))
        for (const id of wall.looks.keys()) if (!kept.has(id)) wall.looks.delete(id)
        toPhones(wall.id, (wall.board = JSON.stringify(m)))
      } else if (m.t === 'look') {
        const said = JSON.stringify(m)
        wall.looks.set(m.id, said)
        toPhones(wall.id, said)
      } else if (m.t === 'view') toPhones(wall.id, JSON.stringify(m))
      else if (m.t === 'drop' && book.of(wall.id).some((phone) => phone.id === m.phone)) {
        drop(m.phone)
        tellWall(wall.id)
      }
    }

    const attach = (ws: WebSocket, onlyPhones: boolean) => {
      let wall: Wall | undefined
      const late = setTimeout(() => ws.close(), PATIENCE)
      let [spare, at] = [BURST, Date.now()]
      const mayGoOn = () => {
        const now = Date.now()
        spare = Math.min(BURST, spare + ((now - at) * RATE) / 1000)
        at = now
        return spare >= 1 && spare-- > 0
      }
      alive.add(ws)
      ws.on('pong', () => alive.add(ws))
      ws.on('error', () => {})
      ws.on('close', () => {
        clearTimeout(late)
        const phone = phones.get(ws)
        phones.delete(ws)
        if (phone) tellWall(phone.wall)
        if (wall && walls.get(wall.id) === wall) {
          walls.delete(wall.id)
          toPhones(wall.id, { t: 'away' })
          setTimeout(shutIfIdle, (o.grace ?? 60) * 1000).unref()
        }
      })
      const hear = async (said: unknown) => {
        if (wall) {
          const m = FROM_WALL.safeParse(said).data
          if (m && m.t !== 'wall') fromWall(wall, m)
          return
        }
        const phone = phones.get(ws)
        if (phone) {
          if (!book.of(phone.wall).includes(phone)) return ws.close()
          const m = FROM_PHONE.safeParse(said).data
          if (m?.t !== 'do' || !mayGoOn()) return
          const there = walls.get(phone.wall)
          if (there) say(there.socket, m)
          return
        }
        const first = onlyPhones ? undefined : FROM_WALL.safeParse(said).data
        if (first?.t === 'wall') wall = await hang(ws, first.id)
        else {
          const m = FROM_PHONE.safeParse(said).data
          if (!m || !enter(ws, m)) return ws.close()
        }
        if (wall || phones.has(ws)) clearTimeout(late)
      }
      // Something may go wrong with what somebody has sent, and nobody else would catch it. That ends the whole server.
      ws.on('message', (raw) =>
        hear(parse(String(raw))).catch((err) => console.warn('[screen]', err instanceof Error ? err.message : err)),
      )
    }

    const alive = new WeakSet<WebSocket>()
    const answers = (ws: WebSocket) =>
      new Promise<boolean>((done) => {
        const timer = setTimeout(() => done(false), 800)
        ws.once('pong', () => {
          clearTimeout(timer)
          done(true)
        })
        ws.ping()
      })
    const doors = {
      page: new WebSocketServer({ noServer: true, maxPayload: 256 * 1024 }),
      phone: new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 }),
    }
    const beat = setInterval(() => {
      for (const ws of [...doors.page.clients, ...doors.phone.clients]) {
        if (!alive.has(ws)) ws.terminate()
        alive.delete(ws)
        ws.ping()
      }
    }, HEARTBEAT)
    beat.unref()

    const upgrade = (door: keyof typeof doors) => (request: IncomingMessage, socket: Duplex, head: Buffer) => {
      // Before anything else: a line that breaks off while nobody listens for that ends the server.
      socket.on('error', () => {})
      const refuse = (status: string) =>
        socket.once('finish', () => socket.destroy()).end(`HTTP/1.1 ${status}\r\nConnection: close\r\n\r\n`)
      if (pathOf(request) !== PATH) {
        if (door === 'phone') return refuse('404 Not Found')
        // On the server of the page, others listen as well. Whoever takes the line puts an end to this.
        return (socket as Socket).setTimeout(UNTAKEN, () => socket.destroy())
      }
      if (door === 'phone' && doors.phone.clients.size > 2 * MOST_PHONES) return refuse('503 Service Unavailable')
      const { origin, host } = request.headers
      const isOurs = origin && (door === 'phone' ? URL.parse(origin)?.host === host : mayTalk(origin, request))
      if (!isOurs) return refuse('403 Forbidden')
      doors[door].handleUpgrade(request, socket, head, (ws) => attach(ws, door === 'phone'))
    }
    const atPage = upgrade('page')
    server.on('upgrade', atPage)

    // --- The entrance ----------------------------------------------------------------

    let entrance: Promise<Server> | undefined
    const host = o.host ?? '0.0.0.0'
    const openEntrance = () => {
      entrance ??= (async () => {
        const door = createServer(onlyForPhones(pages, o.fresh))
        door.on('upgrade', upgrade('phone'))
        const first = o.port ?? (server.address() as AddressInfo).port + 1
        for (let port = first; ; port++) {
          const err = await new Promise<NodeJS.ErrnoException | null>((done) => {
            door.once('error', done).listen(port, host, () => {
              door.off('error', done)
              done(null)
            })
          })
          if (!err) break
          if (err.code !== 'EADDRINUSE' || o.port !== undefined || port >= first + 20) throw err
        }
        const at = addressesOf(host).map((address) => `http://${address}:${(door.address() as AddressInfo).port}/`)
        console.log(wordsIn(o.language).open(at[0] ?? host))
        return door
      })()
      entrance.catch(() => (entrance = undefined))
      return entrance
    }
    const isNeeded = () => codes.size > 0 || [...walls.keys()].some((id) => book.of(id).length > 0)
    /** Nobody waits for a phone, and there is nothing for one to do: no reason to be there for the whole network. */
    const shutIfIdle = async () => {
      if (isNeeded() || !entrance) return
      const door = await entrance.catch(() => undefined)
      if (isNeeded() || !door) return
      entrance = undefined
      console.log(wordsIn(o.language).shut)
      await shut(door)
    }
    const shut = (door: Server) => {
      door.closeAllConnections()
      return new Promise((done) => door.close(done))
    }
    /** Whether nobody but this computer can reach the page. */
    const isAlone = () => isHome((server.address() as AddressInfo).address)

    // --- Invitations -----------------------------------------------------------------

    const end = (code: string) => {
      clearTimeout(codes.get(code)?.timer)
      codes.delete(code)
      void shutIfIdle()
    }
    const api = async (at: URL, request: IncomingMessage): Promise<[number, unknown]> => {
      const words = wordsIn(at.searchParams.get('lang') ?? undefined)
      const { origin, host: asked } = request.headers
      if (request.method !== 'POST') return [405, { error: 'POST only' }]
      if (!origin || !mayTalk(origin, request)) return [403, { error: 'not from here' }]
      const form = await body(request, 1000)
      if (at.pathname === '/api/remote/over') {
        end(z.object({ code: SECRET }).safeParse(form).data?.code ?? '')
        return [200, { ok: true }]
      }
      const wall = z.object({ wall: SECRET }).safeParse(form).data?.wall
      if (at.pathname !== '/api/remote' || !wall || !walls.has(wall)) return [404, { error: 'not found' }]

      let addresses: string[]
      const { address, port } = server.address() as AddressInfo
      if (o.url) addresses = [new URL(`.${PAGE}`, o.url.replace(/\/*$/, '/')).href]
      // Where this page has come from, a phone gets one, too.
      else if (!isHome(URL.parse(origin)?.host) || !isHome(asked)) addresses = [`.${PAGE}`]
      else if (!isAlone()) addresses = addressesOf(address).map((own) => `http://${own}:${port}${PAGE}`)
      // Only somebody at this computer may open it to the network.
      else if (!atThisComputer(request)) return [403, { error: words.onlyHere }]
      else {
        const { port } = (await openEntrance()).address() as AddressInfo
        addresses = addressesOf(host).map((own) => `http://${own}:${port}/`)
      }
      if (!addresses.length) {
        void shutIfIdle()
        return [409, { error: words.noNetwork }]
      }
      const code = secret(16)
      codes.set(code, { wall, timer: setTimeout(() => end(code), GOOD * 1000).unref() })
      return [200, { code, addresses, seconds: GOOD } satisfies Invitation]
    }

    return {
      app: { remote: true },
      api: (at, request) => (/^\/api\/remote(\/|$)/.test(at.pathname) ? api(at, request) : undefined),
      async close() {
        clearInterval(beat)
        server.off('upgrade', atPage)
        for (const { timer } of codes.values()) clearTimeout(timer)
        for (const door of Object.values(doors)) {
          for (const ws of door.clients) ws.terminate()
          door.close()
        }
        const door = await entrance?.catch(() => undefined)
        if (door) await shut(door)
        await book.saved()
      },
    }
  }
}

function parse(raw: string): unknown {
  try {
    return JSON.parse(raw)
  } catch {
    return undefined
  }
}

/** What a stranger asks for may be no address at all, and that must not end the server. */
const pathOf = (request: IncomingMessage) => URL.parse(request.url ?? '/', 'http://x')?.pathname ?? ''

/**
 * Their page and what it is made of, and nothing else that there is on this server. The parts have plain names after
 * a build. What looks different is not even handed on.
 */
const onlyForPhones =
  (pages: RequestListener, fresh?: boolean): RequestListener =>
  (request, response) => {
    const path = pathOf(request)
    const isPart = (fresh ? /^\/(?!api)/ : /^\/assets\/[\w.-]+$/).test(path)
    if (!['GET', 'HEAD'].includes(request.method ?? '') || !(path === '/' || path === PAGE || isPart))
      return void response.writeHead(404, { 'content-type': 'text/plain' }).end('Not found')
    if (path === '/') request.url = PAGE
    pages(request, response)
  }

/**
 * The addresses of this computer in its networks, the one that a phone is most likely to reach first. Virtual machines
 * and tunnels have some as well, where no phone ever is.
 */
export function addressesOf(host: string, all: NodeJS.Dict<NetworkInterfaceInfo[]> = networkInterfaces()): string[] {
  if (!['0.0.0.0', '::'].includes(host)) return [host]
  const found = Object.entries(all).flatMap(([name, list = []]) =>
    list
      .filter(({ family, internal, address }) => family === 'IPv4' && !internal && !address.startsWith('169.254.'))
      .map(({ address }) => {
        const isVirtual =
          /^(utun|tun|tap|wg|docker|br-|bridge|veth|vmnet|vmenet|vboxnet|virbr|zt|tailscale|vEthernet|VMware|VirtualBox)/i
        const isHomely = address.startsWith('192.168.') ? 0 : /^(10|172\.(1[6-9]|2\d|3[01]))\./.test(address) ? 1 : 2
        return { address, order: (isVirtual.test(name) ? 10 : 0) + isHomely }
      }),
  )
  return found.sort((a, b) => a.order - b.order).map(({ address }) => address)
}

const WORDS = {
  en: {
    open: (address: string) => `Phones can reach the big screen at ${address}. Only those that have read a code there`,
    shut: 'Phones cannot reach the big screen any more',
    onlyHere: 'Only on the computer this runs on, at localhost or 127.0.0.1, can a phone be let in',
    noNetwork: 'This computer is in no network, so no phone can reach it',
  },
  'zh-CN': {
    open: (address: string) => `手机可以在 ${address} 连到大屏，只有扫过码的才能操作`,
    shut: '手机不能再连到大屏了',
    onlyHere: '只能在运行它的这台电脑上让手机连进来，地址用 localhost 或 127.0.0.1',
    noNetwork: '这台电脑没有连上网络，手机连不过来',
  },
}
const wordsIn = (language = 'en') => WORDS[nearest(Object.keys(WORDS), language) as keyof typeof WORDS]
