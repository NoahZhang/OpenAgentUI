import {
  type AskOptions,
  type CatalogInput,
  type ConversationEvent,
  type ConversationPort,
  dataKey,
  type Hint,
  type Json,
  type Limits,
  type Page,
  type ProgramOp,
  type Step,
} from '@openagentui/core'
import { Surface } from './surface.ts'
import { componentWords } from './words/index.ts'

/** The answer that is being written, or was written last. */
export interface Answer {
  ask: string
  by: Step['by']
  /** Times from performance.now(). Until `drawnAt`, a screen still shows what was there before. */
  startedAt: number
  firstAt?: number
  drawnAt?: number
  endedAt?: number
  /** What was looked up for it, in order. */
  lookups: readonly string[]
  /** What data it reads that was not there before, as people call it. Known while there is nothing to see yet. */
  reads: readonly string[]
  /** What the model thought, where the conversation lets people read it. Plain text, and somebody else's. */
  thoughts: string
}

/** A question in a chat, with its answer. */
export interface ChatMessage {
  /** Counted from 1. The place in the conversation, for edit(). */
  number: number
  ask: string
  by: Step['by']
  /** Draws the answer. Hand it to <LiveSurface>. */
  surface: Surface
  /** The answer as it was written, once it is finished. */
  source?: string
  /** Web pages it refers to. */
  pages: readonly Page[]
  /** It is being written right now. */
  live: boolean
  /** What was looked up for it, in order. */
  lookups: readonly string[]
  /** What data it reads, as people call it. Known while there is nothing to see yet. */
  reads: readonly string[]
  /**
   * What the model thought before it wrote, where the conversation lets people read it. Plain text. It is not kept
   * with the answer, so it is gone when the page is opened again.
   */
  thoughts: string
  /** Times from performance.now(): of the question, and of the first word of the answer. Only of what was asked since the page was opened. */
  startedAt?: number
  firstAt?: number
  /** Why there is no answer, or only part of one. */
  failed?: string
}

export interface TalkState {
  phase: 'connecting' | 'idle' | 'thinking' | 'writing'
  /** What is being looked up right now. */
  doing: string | null
  answer: Answer | null
  steps: readonly Step[]
  /** The web pages the current answer refers to. While it is written: all that were found. */
  pages: readonly Page[]
  hints: readonly Hint[]
  /** Whether free text can be answered, or only the prepared requests. */
  open: boolean
  /** What the conversation says about the app it belongs to. */
  app: any
  /** Something people should know: a failure, a repair, a lost connection. */
  notice: string | null
  /** A question that was stopped before the first word of an answer, to put back where it was typed. */
  unanswered: string | null
  /** On a screen: the one interface. */
  surface: Surface | null
  /** In a chat: everything that was said. */
  messages: readonly ChatMessage[]
}

export interface TalkOptions {
  /** The catalog, or how to make it from what the conversation says about the app. */
  catalog: CatalogInput | ((app: any) => CatalogInput)
  /** An action asked for by the interface. Decide here whether it happens. */
  onAction?: (name: string, params: Json, talk: { ask(text: string, options?: AskOptions): void }) => void
  /** Asked once, when the conversation starts out empty. */
  opening?: string
  /** How much time, memory and space one interface may use. Give the conversation the same. */
  limits?: Partial<Limits>
  /** Other words for the two things said here. */
  words?: { stopped?: string; missed?: string }
}

/** Milliseconds between two looks at what is being thought. Every word would be more than anybody can read. */
const THOUGHTS = 80

const START: TalkState = {
  phase: 'connecting',
  doing: null,
  answer: null,
  steps: [],
  pages: [],
  hints: [],
  open: false,
  app: undefined,
  notice: null,
  unanswered: null,
  surface: null,
  messages: [],
}

/**
 * Follows a conversation: keeps the surfaces its answers are drawn on, and knows what is going
 * on. There is no React in here. useConversation() and useChat() show what it knows.
 */
export class Talk {
  /** Everything written for the current answer so far. It changes with every word, so nobody is told. */
  text = ''
  /** The compiled program of the current answer. toJavaScript() from the core package makes it readable. */
  program: ProgramOp[] = []
  /** Updates drawn for the current answer so far. */
  updates = 0
  options: TalkOptions
  /** What was thought for the current answer so far. The state hears of it now and then. */
  private thoughts = ''
  private later: ReturnType<typeof setTimeout> | undefined
  private state = START
  private readonly port: ConversationPort
  private readonly listeners = new Set<() => void>()
  private leave: (() => void) | null = null
  private catalog: CatalogInput | null = null
  private chat = false
  /** What there was before the current answer, in case nothing comes of it. */
  private before: readonly ChatMessage[] = []
  /** What keeps this browser from running anything at all. It stays true whatever is asked next. */
  private broken: string | null = null
  private started = false
  /** Was asked, and not heard of since. */
  private asked: string | null = null

  constructor(port: ConversationPort, options: TalkOptions) {
    this.port = port
    this.options = options
  }

  /** Join the conversation. The way out is returned. */
  readonly follow = (): (() => void) => {
    this.leave = this.port.join((e) => this.hear(e))
    return () => {
      this.leave?.()
      this.leave = null
      this.close()
    }
  }

  readonly subscribe = (listen: () => void): (() => void) => {
    this.listeners.add(listen)
    return () => this.listeners.delete(listen)
  }
  readonly snapshot = (): TalkState => this.state

  readonly ask = (text: string, options?: AskOptions) => {
    this.asked = text
    this.port.ask(text, this.current()?.state ?? {}, options)
  }
  readonly stop = () => this.port.stop()
  readonly undo = () => this.port.undo()
  readonly retry = (options?: AskOptions) => this.port.retry(this.previous(this.state.messages.length)?.state, options)
  readonly edit = (number: number, text: string, options?: AskOptions) =>
    this.port.edit(number, text, this.previous(number)?.state, options)
  readonly change = (number: number, source: string, what: string) => this.port.change(number, source, what)

  /** What is on screen now, or the last answer of a chat. */
  private current(): Surface | null {
    return this.chat ? (this.state.messages.at(-1)?.surface ?? null) : this.state.surface
  }
  private previous(number: number): Surface | null {
    return this.chat ? (this.state.messages[number - 2]?.surface ?? null) : this.state.surface
  }

  private set(change: Partial<TalkState>) {
    this.state = { ...this.state, ...change }
    if (this.broken) this.state.notice = this.broken
    for (const listen of [...this.listeners]) listen()
  }

  private words() {
    const { stopped, missed } = componentWords(this.catalog?.language)
    return { stopped, missed, ...this.options.words }
  }

  // --- Surfaces -----------------------------------------------------------------------

  private open(): Surface {
    const surface: Surface = new Surface({
      catalog: this.catalog!,
      limits: this.options.limits,
      query: (source, params) => this.port.query(source, params),
      onAction: (name, params) =>
        this.options.onAction?.(name, params, { ask: (text, o) => this.port.ask(text, surface.state, o) }),
      onProblems: (list, version) => {
        const broken = list.find((d) => d.code === 'internal')?.message ?? null
        if (broken !== this.broken) {
          this.broken = broken
          this.set({ notice: broken })
        }
        // What this browser cannot do is nothing a model can repair. Neither is what was said long ago, which comes
        // without a version. And where things stand and which rows there are is checked once an answer is complete, as
        // both can be wrong for a moment while it is written.
        if (version !== undefined)
          this.port.problems(
            list
              .filter(
                (d) =>
                  d.level === 'error' &&
                  !['internal', 'misplaced', 'repeated', 'missing-field', 'below-zero'].includes(d.code),
              )
              .map((d) => d.message),
            version,
          )
      },
      onCrash: () => this.set({ notice: this.words().stopped }),
    })
    surface.store.watch((ops) => {
      // Until there is a program for it, what moves is still the picture from before.
      if (surface !== this.current() || !this.program.length) return
      this.updates += ops.length
      const { answer } = this.state
      // To take something away is also something to see, unless nothing is left.
      if (answer && !answer.drawnAt && !answer.endedAt && surface.store.size)
        this.set({ answer: { ...answer, drawnAt: performance.now() } })
    })
    return surface
  }

  private message(number: number, step: Step): ChatMessage {
    const surface = this.open()
    if (step.pages?.length) surface.setPages(step.pages)
    surface.write(step.source, true, step.state)
    const { ask, by, source, pages = [] } = step
    return { number, ask, by, source, pages, surface, live: false, lookups: [], reads: [], thoughts: '' }
  }

  private close() {
    this.thoughts = ''
    clearTimeout(this.later)
    this.later = undefined
    for (const m of new Set([...this.before, ...this.state.messages])) m.surface.close()
    this.state.surface?.close()
    this.before = []
    this.state = { ...START, app: this.state.app }
  }

  /** Changes the message that is being written. */
  private live(change: Partial<ChatMessage>): readonly ChatMessage[] {
    return this.state.messages.map((m) => (m.live ? { ...m, ...change } : m))
  }

  /** Tells of what was thought since the last time. */
  private think() {
    clearTimeout(this.later)
    this.later = undefined
    const { thoughts } = this
    const { answer } = this.state
    if (answer && answer.thoughts !== thoughts)
      this.set({ answer: { ...answer, thoughts }, messages: this.live({ thoughts }) })
  }

  // --- What the conversation says -------------------------------------------------------

  private hear(e: ConversationEvent) {
    if (e.t === 'thought') {
      this.thoughts += e.delta
      // The first of it at once: until then nothing happens on the page.
      if (this.thoughts === e.delta) return this.think()
      this.later ??= setTimeout(() => this.think(), THOUGHTS)
      return
    }
    if (this.later) this.think() // it was thought before whatever comes now
    const { state } = this
    const answer = (change: Partial<Answer>) => (state.answer ? { ...state.answer, ...change } : null)
    switch (e.t) {
      case 'hello': {
        this.close()
        this.chat = e.mode === 'chat'
        const { catalog } = this.options
        this.catalog = typeof catalog === 'function' ? catalog(e.app) : catalog
        this.set({
          ...START,
          phase: 'idle',
          steps: e.steps,
          hints: e.hints,
          open: e.open,
          app: e.app,
          surface: this.chat ? null : this.open(),
          messages: this.chat ? e.steps.map((step, i) => this.message(i + 1, step)) : [],
        })
        const { opening } = this.options
        if (!this.started && e.steps.length === 0 && opening)
          setTimeout(() => this.leave && this.state.phase === 'idle' && this.port.ask(opening, {}), 0)
        this.started = true
        return
      }
      case 'update':
        return this.set({ open: e.open, app: e.app })
      case 'begin': {
        this.text = ''
        this.thoughts = ''
        this.program = []
        this.updates = 0
        this.asked = null
        this.before = state.messages.filter((m) => m.source !== undefined)
        for (const m of state.messages) if (m.source === undefined) m.surface.close()
        const { number, ask, by } = e
        const fresh = { ask, by, startedAt: performance.now(), lookups: [], reads: [], thoughts: '' }
        return this.set({
          phase: 'thinking',
          doing: null,
          notice: null,
          unanswered: null,
          answer: fresh,
          messages: this.chat
            ? [...this.before.slice(0, number - 1), { ...fresh, number, pages: [], surface: this.open(), live: true }]
            : [],
        })
      }
      case 'text': {
        const first = this.text === ''
        this.text += e.delta
        if (state.phase === 'writing') return
        const firstAt = performance.now()
        return this.set({
          phase: 'writing',
          ...(first ? { answer: answer({ firstAt }), messages: this.live({ firstAt }) } : {}),
        })
      }
      case 'program':
        if (e.fresh) this.program = [...e.ops]
        else this.program.push(...e.ops)
        return this.current()?.program(e.ops, e.fresh, e.version, e.state)
      case 'doing': {
        if (!e.what) return this.set({ doing: null })
        const lookups = [...(state.answer?.lookups ?? []), e.what]
        return this.set({ doing: e.what, answer: answer({ lookups }), messages: this.live({ lookups }) })
      }
      case 'pages':
        this.current()?.setPages(e.pages)
        return this.set({ pages: e.pages, messages: this.live({ pages: e.pages }) })
      case 'expect': {
        const surface = this.current()
        // With every change, all the data of a document is announced again.
        const known = surface?.explain([dataKey(e.source, e.params)]).length
        surface?.expect(e.source, e.params)
        // Pictures that a component looks up are not data, and a step back reads nothing for the last answer.
        const sources = surface?.catalog.sources ?? {}
        if (known || !Object.hasOwn(sources, e.source) || !state.answer || state.phase === 'idle') return
        const { label = e.source } = sources[e.source]
        if (state.answer.reads.includes(label)) return
        const reads = [...state.answer.reads, label]
        return this.set({ answer: answer({ reads }), messages: this.live({ reads }) })
      }
      case 'data':
        return this.current()?.provide(e.source, e.params, e.result)
      case 'note':
        return this.set({ notice: e.message })
      case 'finish':
        // Taking a step back ends nothing: the last answer was as quick as it was.
        return this.finish(e, state.phase === 'idle' ? state.answer : answer({ endedAt: performance.now() }))
      case 'fail':
        return this.set({
          phase: 'idle',
          doing: null,
          notice: e.message,
          ...(this.asked ? { unanswered: this.asked } : {}),
        })
    }
  }

  private finish(e: Extract<ConversationEvent, { t: 'finish' }>, answer: Answer | null) {
    const { state } = this
    const steps = e.last ? [...state.steps.slice(0, e.count - 1), e.last] : []
    let { messages } = state
    let unanswered: string | null = null
    if (this.chat) {
      const live = messages.find((m) => m.live)
      // Nothing came of it: whatever was there before is still there. Only of a new answer the half is kept.
      const nothing = live && (!this.text.trim() || (e.failed && e.count === state.steps.length))
      messages = (nothing ? this.before : messages)
        .slice(0, e.count)
        .map((m) =>
          m.live || (m.number === e.count && m.source !== e.last?.source)
            ? { ...m, live: false, source: e.last?.source, pages: e.last?.pages ?? [] }
            : m,
        )
      // The question stays with the reason, or goes back to where it was typed. Unless its old answer is there again.
      if (nothing && messages[live.number - 1]?.ask !== live.ask) {
        const number = messages.length + 1
        if (e.failed)
          messages = [...messages, { ...live, number, pages: [], surface: this.open(), live: false, failed: e.failed }]
        else unanswered = live.ask
      }
      const used = new Set(messages.map((m) => m.surface))
      for (const m of [...this.before, ...state.messages]) if (!used.has(m.surface)) m.surface.close()
      this.before = []
    }
    this.set({
      phase: 'idle',
      doing: null,
      answer,
      steps,
      hints: e.hints,
      messages,
      unanswered,
      notice: e.failed ?? (e.missed ? this.words().missed : null),
    })
  }
}
