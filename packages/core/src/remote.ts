import type { AskOptions, ConversationEvent, ConversationPort } from './conversation.ts'
import type { Json } from './types.ts'
import { wordsIn } from './words/index.ts'

/** Messages from a screen to a conversation on a server. */
export type ToConversation =
  | { t: 'ask'; text: string; state: Record<string, unknown>; options?: AskOptions }
  | { t: 'stop' }
  | { t: 'undo' }
  | { t: 'retry'; state: Record<string, unknown>; options?: AskOptions }
  | { t: 'edit'; number: number; text: string; state: Record<string, unknown>; options?: AskOptions }
  | { t: 'change'; number: number; source: string; what: string }
  | { t: 'query'; id: number; source: string; params: Json }
  | { t: 'problems'; list: string[]; version: number }

export type FromConversation =
  ConversationEvent | { t: 'reply'; id: number; result: { value: unknown } | { error: string } }

export interface RemoteOptions {
  /** Milliseconds before trying again after the connection is lost. */
  retry?: number
  /** For the one thing it has to say itself. "en" by default. */
  language?: string
}

/**
 * A conversation at the other end of a WebSocket. It connects when somebody joins, connects
 * again when the connection is lost, and hangs up when nobody is left.
 */
export class RemoteConversation implements ConversationPort {
  private readonly url: string
  private readonly o: RemoteOptions
  private socket: WebSocket | null = null
  /** The other end has said where things stand. It does so once for every connection. */
  private greeted = false
  private closed = false
  private timer: ReturnType<typeof setTimeout> | undefined
  private readonly listeners = new Set<(event: ConversationEvent) => void>()
  private readonly waiting = new Map<number, { done: (v: unknown) => void; fail: (e: Error) => void }>()
  private queue: ToConversation[] = []
  private counter = 0

  constructor(url: string | URL, options: RemoteOptions = {}) {
    this.url = String(url)
    this.o = options
  }

  join(listen: (event: ConversationEvent) => void): () => void {
    this.listeners.add(listen)
    if (this.greeted) this.hangUp() // only a new connection brings a new listener up to date
    if (!this.socket && !this.closed) this.connect()
    return () => {
      this.listeners.delete(listen)
      // React may leave and join again in the same breath.
      setTimeout(() => this.listeners.size === 0 && this.hangUp())
    }
  }

  ask(text: string, state: Record<string, unknown> = {}, options?: AskOptions) {
    this.send({ t: 'ask', text, state, ...(options ? { options } : {}) })
  }
  stop() {
    this.send({ t: 'stop' })
  }
  undo() {
    this.send({ t: 'undo' })
  }
  retry(state: Record<string, unknown> = {}, options?: AskOptions) {
    this.send({ t: 'retry', state, ...(options ? { options } : {}) })
  }
  edit(number: number, text: string, state: Record<string, unknown> = {}, options?: AskOptions) {
    this.send({ t: 'edit', number, text, state, ...(options ? { options } : {}) })
  }
  change(number: number, source: string, what: string) {
    // One that waits for the connection to come back would be about a picture from before.
    if (this.greeted) this.send({ t: 'change', number, source, what })
  }
  problems(list: string[], version: number) {
    if (list.length) this.send({ t: 'problems', list, version })
  }
  query(source: string, params: Json): Promise<unknown> {
    const id = ++this.counter
    return new Promise((done, fail) => {
      this.waiting.set(id, { done, fail })
      this.send({ t: 'query', id, source, params })
    })
  }

  /** For good. Leaving is enough where somebody may join again. */
  close() {
    this.closed = true
    this.hangUp()
  }

  private hangUp() {
    clearTimeout(this.timer)
    const { socket } = this
    this.socket = null
    this.greeted = false
    socket?.close()
    this.giveUp()
  }

  /** Whoever still waits for data will not get it. */
  private giveUp(): string {
    const { lost } = wordsIn(this.o.language ?? 'en').talk
    for (const w of this.waiting.values()) w.fail(new Error(lost))
    this.waiting.clear()
    return lost
  }

  private connect() {
    clearTimeout(this.timer)
    const socket = new WebSocket(this.url)
    this.socket = socket
    socket.onopen = () => {
      if (this.socket !== socket) return
      for (const m of this.queue.splice(0)) this.send(m)
    }
    socket.onmessage = (e) => {
      if (this.socket === socket) this.receive(JSON.parse(String(e.data)) as FromConversation)
    }
    socket.onclose = () => {
      if (this.socket !== socket) return // hung up from here
      this.socket = null
      this.greeted = false
      this.emit({ t: 'note', message: this.giveUp() })
      this.timer = setTimeout(() => this.connect(), this.o.retry ?? 1500)
    }
  }

  private send(m: ToConversation) {
    if (this.socket?.readyState === 1) this.socket.send(JSON.stringify(m))
    else this.queue.push(m)
  }

  private receive(m: FromConversation) {
    if (m.t === 'hello') this.greeted = true
    if (m.t !== 'reply') return this.emit(m)
    const w = this.waiting.get(m.id)
    this.waiting.delete(m.id)
    if ('error' in m.result) w?.fail(new Error(m.result.error))
    else w?.done(m.result.value)
  }

  private emit(event: ConversationEvent) {
    for (const listen of [...this.listeners]) listen(event)
  }
}
