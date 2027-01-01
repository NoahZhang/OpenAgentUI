import type { IncomingMessage, Server } from 'node:http'
import type { ConversationPort, FromConversation, Json, ToConversation } from '@openagentui/core'
import { type WebSocket, WebSocketServer } from 'ws'

export interface SocketOptions {
  /** Default "/ws". */
  path?: string
  /** One conversation for everyone, or one per request, e.g. by a parameter of the address. Return null to turn a caller away. */
  conversation:
    | ConversationPort
    | ((request: IncomingMessage) => ConversationPort | null | Promise<ConversationPort | null>)
  /** Which web pages may connect. By default only pages from this same host. */
  allowOrigin?: (origin: string, request: IncomingMessage) => boolean
  /** Something went wrong with one request or one message. The others go on, so nobody else says so. */
  onError?: (err: unknown) => void
}

const HEARTBEAT = 30_000

/** Opens a conversation to browsers. Everyone who connects to the same one sees the same thing. */
export function serveConversation(server: Server, options: SocketOptions): { close(): void } {
  const sockets = new WebSocketServer({ noServer: true, maxPayload: 256 * 1024 })
  const path = options.path ?? '/ws'
  const alive = new WeakSet<WebSocket>()

  const upgrade = async (request: IncomingMessage, socket: import('node:stream').Duplex, head: Buffer) => {
    // Before anything else: a line that breaks off while nobody listens for that ends the process.
    socket.on('error', () => {})
    // Other listeners on the same server, such as a dev server, have paths of their own. And what a stranger asks for
    // may be no address at all.
    const mine = URL.parse(request.url ?? '/', 'http://x')?.pathname === path
    if (!mine && server.listenerCount('upgrade') > 1) return
    const refuse = (status: string) => socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\n\r\n`)
    if (!mine) return refuse('404 Not Found')
    const { origin } = request.headers
    try {
      if (origin && !(options.allowOrigin ?? sameHost)(origin, request)) return refuse('403 Forbidden')
      const talk =
        typeof options.conversation === 'function' ? await options.conversation(request) : options.conversation
      if (!talk) return refuse('404 Not Found')
      sockets.handleUpgrade(request, socket, head, (ws) => attach(ws, talk))
    } catch (err) {
      options.onError?.(err)
      refuse('500 Internal Server Error')
    }
  }

  const attach = (ws: WebSocket, talk: ConversationPort) => {
    const send = (m: FromConversation) => {
      if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(m))
    }
    const leave = talk.join(send)
    alive.add(ws)
    ws.on('pong', () => alive.add(ws))
    ws.on('close', leave)
    ws.on('error', (err) => options.onError?.(err))
    const hear = (m: ToConversation) => {
      if (m.t === 'ask') talk.ask(m.text, m.state, m.options)
      else if (m.t === 'stop') talk.stop()
      else if (m.t === 'undo') talk.undo()
      else if (m.t === 'retry') talk.retry(m.state, m.options)
      else if (m.t === 'edit') talk.edit(m.number, m.text, m.state, m.options)
      else if (m.t === 'change') talk.change(m.number, m.source, m.what)
      else if (m.t === 'problems') talk.problems(m.list, m.version)
      else
        talk.query(m.source, m.params).then(
          (value) => send({ t: 'reply', id: m.id, result: { value } }),
          (err) => send({ t: 'reply', id: m.id, result: { error: err instanceof Error ? err.message : String(err) } }),
        )
    }
    ws.on('message', (raw) => {
      const m = read(String(raw))
      try {
        if (m) hear(m)
      } catch (err) {
        options.onError?.(err) // one message that something goes wrong with must not end the others
      }
    })
  }

  // Proxies cut connections that stay silent, and dead ones should not linger.
  const timer = setInterval(() => {
    for (const ws of sockets.clients) {
      if (!alive.has(ws)) ws.terminate()
      alive.delete(ws)
      ws.ping()
    }
  }, HEARTBEAT)
  timer.unref()

  server.on('upgrade', upgrade)
  return {
    close() {
      clearInterval(timer)
      server.off('upgrade', upgrade)
      for (const ws of sockets.clients) ws.terminate()
      sockets.close()
    },
  }
}

/** A page from elsewhere could otherwise use a visitor's network access to talk to this server. */
function sameHost(origin: string, request: IncomingMessage): boolean {
  try {
    return new URL(origin).host === request.headers.host
  } catch {
    return false
  }
}

/** Take nothing for granted about what arrives. */
function read(raw: string): ToConversation | null {
  let m: Record<string, unknown>
  try {
    m = JSON.parse(raw)
  } catch {
    return null
  }
  if (typeof m !== 'object' || m === null) return null
  const object = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
  const how = {
    state: object(m.state) ? m.state : {},
    options: { search: object(m.options) && m.options.search === false ? false : undefined },
  }
  switch (m.t) {
    case 'ask':
      return typeof m.text === 'string' ? { t: 'ask', text: m.text, ...how } : null
    case 'retry':
      return { t: 'retry', ...how }
    case 'edit':
      return typeof m.number === 'number' && typeof m.text === 'string'
        ? { t: 'edit', number: m.number, text: m.text, ...how }
        : null
    case 'change':
      return typeof m.number === 'number' && typeof m.source === 'string' && typeof m.what === 'string'
        ? { t: 'change', number: m.number, source: m.source, what: m.what }
        : null
    case 'stop':
    case 'undo':
      return { t: m.t }
    case 'query':
      return typeof m.id === 'number' && typeof m.source === 'string'
        ? { t: 'query', id: m.id, source: m.source, params: (m.params ?? {}) as Json }
        : null
    case 'problems':
      return Array.isArray(m.list) && typeof m.version === 'number'
        ? { t: 'problems', list: m.list.filter((x): x is string => typeof x === 'string'), version: m.version }
        : null
    default:
      return null
  }
}
