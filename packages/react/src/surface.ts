import {
  type CatalogInput,
  DEFAULT_LANGUAGE,
  type Diagnostic,
  dataKey,
  type Json,
  type Limits,
  localize,
  type Page,
  type ProgramOp,
  stuckAfter,
  type UiOp,
  UiStore,
} from '@openagentui/core'
import { hostRuntime } from './host.ts'
import type { FromRuntime, ToRuntime } from './protocol.ts'
import { connect, type Line } from './workshop.ts'

export interface SurfaceOptions {
  catalog: CatalogInput
  /** Read data for the interface, and what components look up ("$pictures"). Called once per distinct request. */
  query?: (source: string, params: Json) => Promise<unknown>
  /** A handler in the interface asked for something to happen. Decide here whether it does. */
  onAction?: (name: string, params: Json) => void
  /** What is wrong, whenever that changes, and for every new program. With its `version`, if it came with one. */
  onProblems?: (list: Diagnostic[], version?: number) => void
  /** State of the interface by variable name, whenever it may have changed. */
  onState?: (state: Record<string, unknown>) => void
  /** The program stopped responding and was shut down. The last picture stays. */
  onCrash?: (reason: string) => void
  /** Run the program in a worker (default). Falls back to in-process where workers are not allowed. */
  worker?: boolean
  /** How numbers and dates look, when that is not simply the language of the catalog. */
  locale?: string
  limits?: Partial<Limits>
}

export interface RequestInfo {
  source: string
  params: Json
  /** When the answer arrived. */
  at?: number
  rows?: number
}
type Result = { value: unknown } | { error: string }

/** A handler in the interface, as components get it. */
export interface Handler {
  (...args: unknown[]): void
  /** For a value that replaces the one before it. While the program works on one, only the newest waits. */
  latest(...args: unknown[]): void
  /** Whether what `latest` got is still being worked out. What the program says until then is about something older. */
  behind(): boolean
}

/**
 * One generated interface on a page: the bridge between the compiled program, the sandbox
 * it runs in, the data it reads and the element store a renderer draws from.
 */
export class Surface {
  readonly store = new UiStore()
  /** The catalog, with every text in its own language. */
  readonly catalog: CatalogInput<string>
  readonly language: string
  /** 'worker' or 'inline', once known. */
  mode: 'starting' | 'worker' | 'inline' | 'crashed' = 'starting'
  /** Current state of the program by variable name, as of the last exchange. */
  state: Record<string, unknown> = {}
  /** Only what is not as the program begins with it: what somebody has picked, moved or typed. */
  changed: Record<string, unknown> = {}
  private readonly o: SurfaceOptions
  private line: Line | null = null
  private inline: ((m: ToRuntime) => void) | null = null
  /** What it runs, to start over elsewhere. */
  private running: { ops: ProgramOp[]; version?: number } | { text: string; done: boolean } | null = null
  private readonly requests = new Map<string, RequestInfo>()
  private readonly readers = new Set<() => void>()
  private readonly lookups = new Map<string, { result: Promise<Result>; settle: (r: Result) => void }>()
  private pages = new Map<number, Page>()
  private readonly handlers = new Map<string, Handler>()
  private pings = 0
  private answered = 0
  /** How many programs this worker was given, and the ping after the last of them. */
  private programs = 0
  private begun = 0
  /** The newest of what comes faster than it can be worked out, one for each turn, the oldest first. */
  private readonly waiting = new Map<string, { h: string; args: () => unknown[] }>()
  /** The ping after the last event of a turn. When it is answered, the next one may go. */
  private readonly turns = new Map<string, number>()
  private readonly answers = new Set<() => void>()
  private marks = 0
  /** Who waits until everything before a mark is worked out. */
  private readonly marked = new Map<number, () => void>()
  private moving = false
  private hidden = false
  private asking = false
  private closed = false

  constructor(options: SurfaceOptions) {
    this.o = options
    this.catalog = localize(options.catalog)
    this.language = this.catalog.language ?? DEFAULT_LANGUAGE
    this.start()
  }

  /**
   * Program updates from a UiSession, wherever it runs. Its `version` comes back with what is wrong with it. A `fresh`
   * one with a `state` begins with that. Without it, what people have set stays, by variable name.
   */
  program(ops: ProgramOp[], fresh: boolean, version?: number, state?: Record<string, unknown>) {
    if (fresh) this.release(true)
    if (fresh || !this.running || !('ops' in this.running)) this.running = { ops: [...ops], version }
    else this.running.ops.push(...ops)
    this.hand({ t: 'program', ops, fresh, version, ...(state ? { state } : {}) })
  }

  /**
   * The document itself, as far as it has been written. For whoever has no compiler elsewhere. With a `state`, a document
   * begins with that, also one that is there already.
   */
  write(text: string, done = true, state?: Record<string, unknown>) {
    const before = !state && this.running && 'text' in this.running ? this.running : null
    if (before?.text === text && before.done === done) return
    const goesOn = before !== null && !before.done && text.startsWith(before.text)
    if (!goesOn) this.release(true)
    this.running = { text, done }
    const part = goesOn ? text.slice(before.text.length) : text
    this.hand({ t: 'source', text: part, fresh: !goesOn, end: done, ...(state ? { state } : {}) })
  }

  /** Start a request before the program asks for it. The compiler sees it first. */
  prefetch(source: string, params: Json) {
    if (source.startsWith('$')) void this.lookup(source, (params as { find: string }).find)
    else this.request(dataKey(source, params), source, params)
  }

  /** Someone else is already fetching this and will hand it over with provide(). */
  expect(source: string, params: Json) {
    const key = dataKey(source, params)
    if (source.startsWith('$')) this.expected(key)
    else if (!this.requests.has(key)) this.requests.set(key, { source, params })
  }

  /** Hand over data that arrived on its own, e.g. pushed by a server. */
  provide(source: string, params: Json, result: Result) {
    const key = dataKey(source, params)
    if (source.startsWith('$')) return this.expected(key).settle(result)
    const rows = 'value' in result && Array.isArray(result.value) ? result.value.length : undefined
    this.requests.set(key, { source, params, at: Date.now(), rows })
    this.work({ t: 'data', key, result })
  }

  /** What a component looks up by itself, such as a picture. The same thing is looked up once. */
  lookup(name: string, find: string): Promise<Result> {
    const key = dataKey(name, { find })
    const known = this.lookups.get(key)
    if (known) return known.result
    const { result, settle } = this.expected(key)
    const query = this.o.query ?? (() => Promise.reject(new Error('Nothing is connected that could look this up')))
    query(name, { find }).then(
      (value) => settle({ value }),
      (err) => settle({ error: messageOf(err) }),
    )
    return result
  }

  private expected(key: string) {
    let entry = this.lookups.get(key)
    if (!entry) {
      let settle!: (r: Result) => void
      const result = new Promise<Result>((done) => (settle = done))
      this.lookups.set(key, (entry = { result, settle }))
    }
    return entry
  }

  /** The web pages the interface may refer to. All of them, every time. */
  setPages(pages: readonly Page[]) {
    this.pages = new Map(pages.map((p) => [p.n, p]))
    this.work({ t: 'pages', pages: [...pages] })
    for (const listen of this.readers) listen()
  }

  /** The web page behind cite(…, n) or [^n]. */
  page(n: number): Page | undefined {
    return this.pages.get(n)
  }

  /** Read everything on screen again. Numbers change in place; what cannot be read keeps its last value. */
  async refresh(): Promise<{ failed: RequestInfo[] }> {
    const list = [...this.requests.entries()]
    const ok = await Promise.all(list.map(([key, info]) => this.fetch(key, info, info.at !== undefined)))
    return { failed: list.filter((_, i) => !ok[i]).map(([, info]) => info) }
  }

  /** Hear about every answer from a data source, also when it brought nothing new, and about other web pages. */
  readonly onRead = (listen: () => void): (() => void) => {
    this.readers.add(listen)
    return () => this.readers.delete(listen)
  }

  /** When the oldest data on screen was read. */
  get readAt(): number | undefined {
    const times = [...this.requests.values()].map((info) => info.at).filter((t) => t !== undefined)
    return times.length ? Math.min(...times) : undefined
  }

  /** Where a value came from: the data requests behind it. For web pages, see page(). */
  explain(keys: string[] | undefined): RequestInfo[] {
    return (keys ?? []).map((k) => this.requests.get(k)).filter((i): i is RequestInfo => Boolean(i))
  }

  /** Whether numbers without a source are to be marked, see CatalogInput.unsourced. */
  get marksUnsourced(): boolean {
    return (this.catalog.unsourced ?? (Object.keys(this.catalog.sources ?? {}).length ? 'mark' : 'allow')) === 'mark'
  }

  /** A stable function for a handler reference, so components are not redrawn for nothing. */
  handler(h: string): Handler {
    let fn = this.handlers.get(h)
    if (!fn) {
      const call = (...args: unknown[]) => {
        // Letting go comes after the last move, and a button after the last letter, also when those still wait.
        this.release(true)
        this.send(h, args)
      }
      fn = Object.assign(call, {
        latest: (...args: unknown[]) => this.latest(h, () => args),
        behind: () => this.behind(h),
      })
      this.handlers.set(h, fn)
    }
    return fn
  }

  /**
   * For moves of a pointer, values of a slider and the like. While the last one is still being worked
   * out, only the newest waits; `args` is asked when its turn has come. What shares a `turn` replaces
   * each other. Without one, that is whatever goes to the same handler.
   */
  latest(h: string, args: () => unknown[], turn = h) {
    if (this.behind(turn)) {
      this.waiting.delete(turn) // so that it gets in line again, after what others have entered meanwhile
      this.waiting.set(turn, { h, args })
      return
    }
    this.release(true)
    this.send(h, args(), turn)
  }

  /** Hear about it when the program has caught up a little, see Handler.behind. */
  readonly onAnswer = (listen: () => void): (() => void) => {
    this.answers.add(listen)
    return () => this.answers.delete(listen)
  }

  /** Resolves when all that was handed over by now is worked out, and what came of it is in the store. */
  caughtUp(): Promise<void> {
    return new Promise((done) => {
      if (this.closed || this.mode === 'crashed') return done()
      const n = ++this.marks
      this.marked.set(n, done)
      this.post({ t: 'mark', n })
    })
  }

  /** Whether anybody can see it. What moves stands still while nobody does. */
  seen(visible: boolean) {
    this.hidden = !visible
    if (visible) this.nextFrame()
  }

  /** Clear the picture and the state for a new interface. */
  reset() {
    this.stop()
    this.clear()
    this.state = {}
    this.changed = {}
    this.running = null
    this.pages.clear()
    this.lookups.clear()
    this.start()
  }

  close() {
    this.closed = true
    this.stop()
  }

  // --- Runtime ---------------------------------------------------------------------

  private start() {
    this.mode = 'starting'
    this.line =
      this.o.worker === false
        ? null
        : connect({
            patience: stuckAfter(this.o.limits),
            receive: (m) => this.receive(m),
            lost: (why) => {
              // It may be stuck with the program before, and never have come to this one.
              const older = this.programs > 1 && this.answered < this.begun
              this.line = null
              this.stop()
              if (why !== 'stuck' || older) return this.again()
              this.mode = 'crashed'
              this.o.onCrash?.('timeout')
            },
          })
    if (!this.line) {
      this.mode = 'inline'
      this.inline = hostRuntime((m) => this.receive(m))
    }
    this.programs = 0
    const { locale, limits } = this.o
    this.post({ t: 'init', catalog: this.catalog, locale, limits, state: this.state })
  }

  /** The same program with the same state, in a new place. */
  private again() {
    if (this.closed) return
    this.clear()
    this.start()
    if (this.pages.size) this.work({ t: 'pages', pages: [...this.pages.values()] })
    const p = this.running
    if (p && 'ops' in p) this.hand({ t: 'program', ops: p.ops, fresh: true, version: p.version })
    else if (p) this.hand({ t: 'source', text: p.text, fresh: true, end: p.done })
  }

  /** Hands over a program, or some more of it. A new one gets a new worker if the last one was shut down. */
  private hand(m: Extract<ToRuntime, { t: 'program' | 'source' }>) {
    if (m.state) this.state = this.changed = m.state
    if (m.fresh && this.mode === 'crashed') return this.again()
    this.work(m)
    if (!m.fresh) return
    this.programs++
    this.begun = this.pings
  }

  private clear() {
    this.store.apply([{ op: 'kids', id: 'root', kids: [] }])
    this.requests.clear()
    this.handlers.clear()
  }

  private stop() {
    this.waiting.clear()
    this.turns.clear()
    this.moving = false
    this.answered = this.pings
    for (const done of this.marked.values()) done() // nothing more will come of it
    this.marked.clear()
    this.line?.close()
    this.line = null
    this.inline?.({ t: 'close' })
    this.inline = null
  }

  /** What is gone never comes back under the same name. On a screen that changes for weeks, that would pile up. */
  private forget(ops: readonly UiOp[]) {
    const gone = new Set(ops.flatMap((op) => (op.op === 'del' ? op.ids : [])))
    if (!gone.size) return
    // u8:onClick belongs to u8
    for (const h of this.handlers.keys()) {
      if (!gone.has(h.slice(0, h.indexOf(':')))) continue
      this.handlers.delete(h)
      this.turns.delete(h)
    }
  }

  private behind(turn: string): boolean {
    return this.waiting.has(turn) || (this.turns.get(turn) ?? 0) > this.answered
  }

  /** What waits goes out in order, as far as it is its turn. With `all`, everything, because something comes after it. */
  private release(all = false) {
    for (const [turn, { h, args }] of this.waiting) {
      if (!all && (this.turns.get(turn) ?? 0) > this.answered) return
      this.waiting.delete(turn)
      this.send(h, args(), turn)
    }
  }

  private send(h: string, args: unknown[], turn?: string) {
    this.work({ t: 'event', h, args: args.map(toPlain) })
    if (turn !== undefined) this.turns.set(turn, this.pings)
  }

  /** Something that makes it work. The answer to the ping says when it is done. */
  private work(m: ToRuntime) {
    this.post(m)
    this.post({ t: 'ping', n: ++this.pings })
  }

  private post(m: ToRuntime) {
    if (this.closed || this.mode === 'crashed') return
    if (this.inline) this.inline(m)
    else this.line?.post(m)
  }

  private receive(m: FromRuntime) {
    if (this.closed) return
    switch (m.t) {
      case 'ready':
        if (this.mode === 'starting') this.mode = 'worker'
        return
      case 'ui':
        this.store.apply(m.ops, m.news)
        return this.forget(m.ops)
      case 'ahead':
        return this.prefetch(m.source, m.params)
      case 'need':
        return this.request(m.key, m.source, m.params)
      case 'drop':
        for (const key of m.keys) this.requests.delete(key)
        return
      case 'action':
        return this.o.onAction?.(m.name, m.params)
      case 'problems':
        return this.o.onProblems?.(m.list, m.version)
      case 'state':
        this.state = m.state
        this.changed = Object.fromEntries(m.set.map((name) => [name, m.state[name]]))
        return this.o.onState?.(m.state)
      case 'moving':
        this.moving = m.on
        return this.nextFrame()
      case 'broken':
        return this.o.onProblems?.([
          { level: 'error', code: 'internal', message: `The compiler could not be loaded: ${m.why}` },
        ])
      case 'pong':
        this.answered = Math.max(this.answered, m.n)
        this.release()
        for (const listen of this.answers) listen()
        return
      case 'marked':
        this.marked.get(m.n)?.()
        this.marked.delete(m.n)
    }
  }

  /**
   * Something moves with time. The next picture is asked for when the screen is ready for it and
   * the last one has arrived, so a slow machine shows fewer of them, and a hidden page none.
   */
  private nextFrame() {
    if (this.asking || !this.moving || this.hidden || this.closed) return
    this.asking = true
    const ask = () => {
      this.asking = false
      if (this.moving && !this.hidden && !this.closed && this.answered >= this.pings) this.work({ t: 'frame' })
      this.nextFrame()
    }
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(ask)
    else setTimeout(ask, 33)
  }

  // --- Data --------------------------------------------------------------------------

  private request(key: string, source: string, params: Json) {
    if (this.requests.has(key)) return
    const info: RequestInfo = { source, params }
    this.requests.set(key, info)
    void this.fetch(key, info)
  }

  /** True when it worked. With `keep`, a failure leaves what is on screen alone. */
  private async fetch(key: string, info: RequestInfo, keep = false): Promise<boolean> {
    let result: Result
    try {
      if (!this.o.query) throw new Error('No data source is connected')
      const value = await this.o.query(info.source, info.params)
      info.rows = Array.isArray(value) ? value.length : undefined
      result = { value }
    } catch (err) {
      if (!keep) this.work({ t: 'data', key, result: { error: messageOf(err) } })
      return false
    }
    info.at = Date.now()
    this.work({ t: 'data', key, result })
    for (const listen of this.readers) listen()
    return true
  }
}

const messageOf = (err: unknown) => (err instanceof Error ? err.message : String(err))

/** Events carry plain values into the sandbox, never DOM objects. */
function toPlain(v: unknown): unknown {
  if (v === null || ['string', 'number', 'boolean'].includes(typeof v)) return v
  if (typeof v !== 'object') return null
  try {
    return JSON.parse(JSON.stringify(v))
  } catch {
    return null
  }
}
