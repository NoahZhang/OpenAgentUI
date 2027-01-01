import { type Catalog, type CatalogInput, checkParams, defineCatalog } from './catalog.ts'
import { type Check, checkDocument } from './check.ts'
import type { Limits } from './engine.ts'
import { citedIn, type Outline, outline } from './outline.ts'
import type { Page, Search } from './pages.ts'
import { editRequest, type Mode, nextQuestion, repairRequest, withDate, withWeb } from './prompt.ts'
import { compile, type SessionResult, UiSession } from './session.ts'
import { Shelf, type Tool, webTools } from './tools.ts'
import { dataKey, type Json, type ProgramOp, stableJson } from './types.ts'
import { type PromptWords, type TalkWords, wordsIn } from './words/index.ts'

export interface Turn {
  role: 'user' | 'assistant'
  content: string
}

/**
 * Some model APIs send only what is new, others everything written so far. Both are fine. A `thought` is a
 * bit of what the model thinks before it writes. It never becomes part of the answer.
 */
export type Piece = string | { whole: string } | { thought: string }

/**
 * Whatever turns a request into text, a piece at a time. This is all the library asks of a
 * model. Return 'truncated' when the model ran out of room.
 *
 * `tools` are there for the model to call before it writes: run them with runTool(), hand the
 * result back and let it go on. What it said before a call is not part of the answer and gets
 * dropped here. A writer whose model knows no tools leaves them out.
 */
export type Writer = (input: {
  system: string
  turns: Turn[]
  signal: AbortSignal
  tools?: Tool[]
}) => AsyncGenerator<Piece, void | 'truncated'>

/** A failure with a message made for the people in front of the screen. */
export class WriterError extends Error {}

/** A finished answer that needs no model: for demos, tests, and requests that come up every day. */
export interface Prepared {
  id: string
  ask: string
  answer: string
  /** This answer changes the document of another one. */
  base?: string
}

export interface Step {
  ask: string
  source: string
  /** 'hand' is what somebody changed without a model, see change(), and 'kept' what was brought back, see bring(). */
  by: 'model' | 'prepared' | 'hand' | 'kept'
  /** Web pages the document refers to. */
  pages?: Page[]
  /** What is set in it to begin with, by variable. Without it, whatever people have set stays. */
  state?: Record<string, Json>
}

export interface AskOptions {
  /** Whether the model may search the web for this. It may, where there is a search, unless this says no. */
  search?: boolean
}

/** Keeps the history. `add` may be called again for the same number, when an answer was repaired or changed by hand. */
export interface StepStore {
  load(): Promise<Step[]>
  add(number: number, step: Step, about: Outline): Promise<void>
  undo(number: number): Promise<void>
}

export interface Hint {
  ask: string
}

type Result = { value: unknown } | { error: string }

export type ConversationEvent =
  /** Comes first, and again after a lost connection: start from scratch. */
  | { t: 'hello'; mode: Mode; open: boolean; steps: Step[]; hints: Hint[]; app?: Json }
  /** There is another model now, or none, or something about the app is different. What is on screen stays. */
  | { t: 'update'; open: boolean; app?: Json }
  /** Step `number`, counted from 1, is being written. It takes the place of the one that had this number, and of all after it. */
  | { t: 'begin'; number: number; ask: string; by: Step['by'] }
  /** What the model thinks before it writes, for the people who wait. Only with `thoughts`, and never kept. */
  | { t: 'thought'; delta: string }
  /** Raw text, for showing how it is made. */
  | { t: 'text'; delta: string }
  /**
   * Every `fresh` one is another `version`. Whoever has something to say in problems() has to say about which. With a
   * `state` it begins with that, and not with what people have set before.
   */
  | { t: 'program'; ops: ProgramOp[]; fresh: boolean; version: number; state?: Record<string, Json> }
  /** What the model looks up before it writes, for people to read. Null when that is done. */
  | { t: 'doing'; what: string | null }
  /** The web pages the document may refer to. All of them, every time. */
  | { t: 'pages'; pages: Page[] }
  /** This data is on its way. No need to ask for it. */
  | { t: 'expect'; source: string; params: Json }
  | { t: 'data'; source: string; params: Json; result: Result }
  | { t: 'note'; message: string }
  /**
   * There are `count` steps now, and `last` is the last of them. `missed` says that part of a change did not fit,
   * and `failed` why the answer broke off. Told any later, it would look as if somebody had stopped it.
   */
  | { t: 'finish'; count: number; last?: Step; hints: Hint[]; missed?: true; failed?: string }
  /** Nothing has begun, and this is why. */
  | { t: 'fail'; message: string }

/** What a screen needs from a conversation, whether it runs in the same page or on a server. */
export interface ConversationPort {
  /** Listen from now on. The first event brings the listener up to date. */
  join(listen: (event: ConversationEvent) => void): () => void
  ask(text: string, state?: Record<string, unknown>, options?: AskOptions): void
  stop(): void
  /** Take back the last step. */
  undo(): void
  /** Answer the last request again. */
  retry(state?: Record<string, unknown>, options?: AskOptions): void
  /** Ask something else at step `number`. What came after it is gone. */
  edit(number: number, text: string, state?: Record<string, unknown>, options?: AskOptions): void
  /**
   * On a screen: put a document there that somebody changed by hand, without a model. `number` is the step it becomes:
   * the one after the last, or the last one, if that was made by hand as well. So many small changes can be one step.
   * Any other number is about a picture that is gone, and nothing happens. `what` is what the history says about it.
   */
  change(number: number, source: string, what: string): void
  query(source: string, params: Json): Promise<unknown>
  /** Tell it what went wrong while drawing this version of the program, so that it can be repaired. */
  problems(list: string[], version: number): void
}

export interface ConversationOptions {
  /** screen: one interface that every request changes (default). chat: a thread of answers. */
  mode?: Mode
  catalog: CatalogInput
  /** The system prompt, from systemPrompt(). */
  system: string
  /** Read data. Parameters have been checked against the catalog. */
  read: (source: string, params: Json) => Promise<unknown>
  /** Leave out to answer prepared requests only. */
  write?: Writer
  /** Lets the model look things up on the web. What it takes from there is checked against the pages. */
  search?: Search
  /** Other things the model may look up before it writes. */
  tools?: Tool[]
  /** How often it may look something up for one answer. 6 by default. */
  lookups?: number
  /**
   * Let people read along what the model thinks before it writes. Off by default: it may repeat its instructions
   * there, or what a tool has found.
   */
  thoughts?: boolean
  prepared?: Prepared[]
  store?: StepStore
  /** Sent along to every screen that joins: whatever the app needs to know to draw. */
  app?: Json
  /** Give the model one chance to repair what went wrong. On by default. */
  repair?: boolean
  /**
   * How a finished answer is tried out, to find what went wrong. checkDocument() does it right here. On a server a program
   * with slow steps would hold up everybody by that, and checkInThread() from @openagentui/server does not.
   */
  check?: Check
  /** Milliseconds between pieces of a prepared answer. 0 shows it at once. */
  pace?: number
  /** The same request within this many milliseconds gets the same answer. */
  reuse?: number
  /** Rows kept per request. */
  maxRows?: number
  /** In a chat: how many characters of what was said before the model gets to read. */
  memory?: number
  /** What one interface may use, for checking an answer. Give useConversation the same. */
  limits?: Partial<Limits>
  /** Other words for what people get to read. The language is the one of the catalog. */
  words?: Partial<TalkWords>
  onError?: (err: unknown, what: string) => void
}

interface Live {
  number: number
  ask: string
  by: Step['by']
  base: string[]
  session: UiSession
  /** Everything written so far. */
  text: string
  /** What it has thought so far, if people may read that. */
  thoughts: string
  /** A thought was the last that came, and the next one goes on with it. */
  thinking?: boolean
  /** What it is looking up. */
  doing?: string
  /** It has looked something up since the last piece of text. */
  looked?: boolean
  signal: AbortSignal
}

/**
 * A conversation that builds interfaces: takes requests, has them written, compiled and read,
 * and tells everyone who listens. Runs in a page or on a server; it needs nothing from either.
 */
export class Conversation implements ConversationPort {
  /** Resolves once the stored history has been read. */
  readonly ready: Promise<void>
  private o: ConversationOptions
  private readonly mode: Mode
  private readonly catalog: Catalog
  private readonly words: TalkWords
  private readonly prompt: PromptWords
  private readonly listeners = new Set<(event: ConversationEvent) => void>()
  /** Joined before the history was read. Whatever they were told until then would not stay true. */
  private readonly early = new Set<(event: ConversationEvent) => void>()
  private history: Step[] = []
  /** Web pages the document at work may refer to. */
  private pages: Page[] = []
  /** The program at work, for whoever joins later, and what it begins with. */
  private program: ProgramOp[] = []
  private state: Record<string, Json> | undefined
  private version = 0
  /** Which prepared answer is on screen, if it is one. */
  private at: string | undefined
  private live: Live | null = null
  private abort: AbortController | null = null
  /** What screens had to say about this version of the program. */
  private readonly reported = new Set<string>()
  private readonly reads = new Map<string, { at: number; result: Promise<unknown> }>()
  private saving: Promise<unknown> = Promise.resolve()
  private unsaved = 0
  private working: Promise<void> = Promise.resolve()
  private checking = 0
  private loading = false

  constructor(options: ConversationOptions) {
    this.o = options
    this.mode = options.mode ?? 'screen'
    this.catalog = defineCatalog(options.catalog)
    const words = wordsIn(this.catalog.language)
    this.words = { ...words.talk, ...options.words }
    this.prompt = words.prompt
    this.loading = Boolean(options.store)
    this.ready = (options.store?.load() ?? Promise.resolve([])).then(
      (steps) => {
        this.loading = false
        if (steps.length && this.history.length === 0) this.restore(steps)
        this.welcome()
      },
      (err) => {
        this.loading = false
        options.onError?.(err, 'load history')
        this.welcome()
      },
    )
  }

  get steps(): readonly Step[] {
    return this.history
  }

  /** Nobody listens, and everything is written, tried out and saved: it can be let go, and opened again from its store. */
  get idle(): boolean {
    const { listeners, live, loading, checking, unsaved } = this
    return listeners.size === 0 && live === null && !loading && checking === 0 && unsaved === 0
  }

  join(listen: (event: ConversationEvent) => void): () => void {
    if (this.loading) {
      this.early.add(listen)
      return () => {
        this.early.delete(listen)
        this.listeners.delete(listen)
      }
    }
    listen(this.hello())
    const { live } = this
    if (live) listen({ t: 'begin', number: live.number, ask: live.ask, by: live.by })
    if (live?.thoughts) listen({ t: 'thought', delta: live.thoughts })
    if (live?.doing) listen({ t: 'doing', what: live.doing })
    // In a chat, every answer that is finished is drawn from its source.
    if (live || this.mode === 'screen') {
      if (this.pages.length) listen({ t: 'pages', pages: this.pages })
      const { program, version, state } = this
      if (program.length) listen({ t: 'program', ops: program, fresh: true, version, ...(state ? { state } : {}) })
    }
    if (live?.text) listen({ t: 'text', delta: live.text })
    this.listeners.add(listen)
    return () => this.listeners.delete(listen)
  }

  private welcome() {
    for (const listen of this.early) this.join(listen)
    this.early.clear()
  }

  ask(text: string, state: Record<string, unknown> = {}, options: AskOptions = {}) {
    const said = text.trim().slice(0, 2000)
    if (!said) return
    // The history is still on its way. Answered without it, this would be written over its first step.
    if (this.loading) {
      this.working = this.ready.then(() => (this.ask(text, state, options), this.working))
      return
    }
    this.stop()
    this.answer(this.history.length + 1, said, state, options)
  }

  retry(state: Record<string, unknown> = {}, options: AskOptions = {}) {
    this.stop()
    const last = this.history.at(-1)
    if (last) this.answer(this.history.length, last.ask, state, options)
  }

  edit(number: number, text: string, state: Record<string, unknown> = {}, options: AskOptions = {}) {
    const said = text.trim().slice(0, 2000)
    if (!said || !Number.isInteger(number) || number < 1 || number > this.history.length) return
    this.stop()
    this.answer(number, said, state, options)
  }

  change(number: number, source: string, what: string) {
    const count = this.history.length
    const last = this.history.at(-1)
    const again = number === count && last?.by === 'hand'
    // While an answer is written, or after somebody else was faster, this is about another picture.
    if (this.mode === 'chat' || this.loading || this.live || (number !== count + 1 && !again)) return
    // Moving things about changes nothing of what is set.
    this.put(number, { ask: what, source, by: 'hand', state: last?.state }, this.pages)
  }

  /**
   * On a screen: show a document that was kept somewhere, with what is set in it, and not with what people have set since.
   * `ask` is what it once was the answer to. Going from one to the next is one step, so undo() leads back to what was
   * there before. What is being written ends here.
   */
  bring({ ask, source, state = {}, pages = [] }: Omit<Step, 'by'>) {
    if (this.mode === 'chat' || this.loading) return
    this.stop()
    const count = this.history.length
    this.put(this.history.at(-1)?.by === 'kept' ? count : count + 1, { ask, source, by: 'kept', state }, pages)
  }

  /** A document that nobody has to write. It may refer to these pages. */
  private put(number: number, { ask, source, by, state }: Omit<Step, 'pages'>, known: Page[]) {
    if (!source.trim() || source.length > LONGEST) return
    const { ops, program } = compile(source, this.catalog, (s, p) => this.ahead(s, p))
    const pages = citedIn(source, program, known)
    const step: Step = {
      ask: ask.trim().slice(0, 200),
      source,
      by,
      ...(pages.length ? { pages } : {}),
      ...(state ? { state } : {}),
    }
    this.abort?.abort() // an answer that is still being tried out would be repaired as it was before
    this.history = [...this.history.slice(0, number - 1), step]
    this.save((s) => s.add(number, step, outline(program)))
    if (by === 'kept') this.locate()
    this.putPages(pages)
    this.draw(ops, true, state, by === 'hand')
    this.finish(false)
  }

  /** Resolves when the current answer is done, with its repair if it needed one. */
  settled(): Promise<void> {
    return this.working
  }

  /** Resolves when all that is finished by now is in the store. Wait for it before the store is closed. */
  async saved(): Promise<void> {
    await this.saving
  }

  /** What is on screen by now stays, and counts: the next request and undo start from it. */
  stop() {
    const { live } = this
    this.abort?.abort()
    this.abort = null
    this.live = null
    if (!live) return
    if (live.text.trim()) this.done(live, true)
    else this.show()
  }

  undo() {
    this.stop()
    // A screen always shows something. A chat may start over.
    if (this.history.length < (this.mode === 'screen' ? 2 : 1)) return
    const gone = this.history.at(-1)!
    this.forget(this.history.length)
    this.show({ gone })
  }

  /** Change the model, or what screens know about the app, while people are looking. */
  update(change: Partial<Pick<ConversationOptions, 'write' | 'search' | 'tools' | 'app'>>) {
    this.o = { ...this.o, ...change }
    this.emit({ t: 'update', open: Boolean(this.o.write), ...(this.o.app !== undefined ? { app: this.o.app } : {}) })
  }

  /** Continue from a history kept elsewhere. */
  restore(steps: Step[]) {
    this.stop()
    this.history = [...steps]
    this.at = undefined
    this.emit(this.hello())
    if (steps.length) this.show({ anew: true })
  }

  /** Whatever is wrong with a request comes as a rejection, as somebody far away may have sent it. */
  async query(source: string, params: Json): Promise<unknown> {
    const spec = this.catalog.sources.get(source)
    // What a component looks up by itself, such as pictures, has a name of its own: "$pictures".
    const lookup = source.startsWith('$') && this.catalog.lookups.has(source)
    if (!spec && !lookup) throw new Error(`There is no data source called "${source}"`)
    const wrong = checkParams(spec ? spec.params : LOOKUP, params)
    if (wrong) throw new Error(wrong)
    const key = dataKey(source, params)
    const now = Date.now()
    const known = this.reads.get(key)
    if (known && now - known.at < (this.o.reuse ?? 5000)) return known.result
    const result = Promise.resolve()
      .then(() => this.o.read(source, params))
      .then((value) => {
        const most = this.o.maxRows ?? 5000
        if (!Array.isArray(value) || value.length <= most) return value
        this.emit({ t: 'note', message: this.words.tooMany(spec?.label ?? source, value.length, most) })
        return value.slice(0, most)
      })
    this.reads.set(key, { at: now, result })
    result.catch(() => this.reads.delete(key))
    if (this.reads.size > 200)
      for (const [k, r] of this.reads) if (now - r.at > (this.o.reuse ?? 5000)) this.reads.delete(k)
    return result
  }

  problems(list: string[], version: number) {
    // Drawing takes a moment. By now there may be another program, and it is not to blame for the last one.
    if (version !== this.version) return
    for (const p of list.slice(0, 20)) this.reported.add(String(p).slice(0, 300))
  }

  // --- Answers -----------------------------------------------------------------------

  private answer(number: number, ask: string, state: Record<string, unknown>, options: AskOptions) {
    // What the last answer was, when it is about to be replaced.
    const at = number > this.history.length ? this.at : undefined
    const prepared = this.o.prepared?.find((p) => p.ask === ask && (!p.base || p.base === at))
    if (prepared) this.working = this.play(number, prepared)
    else if (this.o.write) this.working = this.generate(number, ask, state, options)
    else this.emit({ t: 'fail', message: this.words.closed })
  }

  /** A prepared answer, arriving at the pace a model writes. */
  private async play(number: number, p: Prepared) {
    const live = this.begin(number, p.ask, 'prepared', p.base ? this.before(number).slice(0, 1) : [])
    const pace = this.o.pace ?? 14
    for (let i = 0; i < p.answer.length; ) {
      const n = pace === 0 ? p.answer.length : 3 + ((i * 7) % 6)
      this.feed(live, p.answer.slice(i, i + n))
      i += n
      if (pace) await sleep(pace)
      if (live.signal.aborted) return
    }
    this.at = p.base ?? p.id
    this.done(live, false)
  }

  /** What was written before step `number`, the latest first. */
  private before(number: number): string[] {
    return this.history
      .slice(0, number - 1)
      .map((s) => s.source)
      .toReversed()
  }

  private async generate(number: number, ask: string, state: Record<string, unknown>, options: AskOptions) {
    const said = this.history.slice(0, number - 1)
    // On a screen, a change is about what is there. In a chat it may be about something further up.
    const live = this.begin(number, ask, 'model', this.before(number).slice(0, this.mode === 'chat' ? undefined : 1))
    const { signal } = live
    const writer = this.o.write! // the one it began with, should it change in the meantime
    const known = this.mode === 'chat' ? said.flatMap((s) => s.pages ?? []) : (said.at(-1)?.pages ?? [])
    const shelf = new Shelf(known)
    const search = options.search === false ? undefined : this.o.search
    const tools = this.lookups(live, [
      ...(search ? webTools(search, shelf, () => this.putPages(shelf.pages), this.catalog.language) : []),
      ...(this.o.tools ?? []),
    ])
    this.putPages(shelf.pages)
    try {
      // What is set comes from a page, and may be too deep to be written down. So this can fail as well.
      const turns = this.turns(said, ask, { state, pages: shelf.pages }, Boolean(search))
      const truncated = await this.write(writer, live, {
        system: withWeb(this.o.system, this.catalog.language, {
          search: Boolean(search),
          pages: shelf.pages.length > 0,
        }),
        turns,
        tools,
      })
      if (signal.aborted) return
      if (!live.text.trim()) {
        this.live = null
        return this.show({ failed: this.words.failed })
      }
      this.at = undefined
      const result = this.done(live, false)
      if (truncated) return this.emit({ t: 'note', message: this.words.truncated })
      if (this.o.repair === false) return

      // One attempt at repair, with the reasons. Never more: a second failure is shown as it is.
      const problems = (await this.check(result, shelf.pages)).slice(0, 6)
      if (problems.length === 0 || signal.aborted || this.live) return
      this.emit({ t: 'note', message: this.words.repairing(problems.length) })
      this.emit({ t: 'text', delta: '\n\n' })
      const again = (this.live = this.open(number, ask, 'model', [result.source], signal))
      const about = shelf.pages.filter((p) => this.pages.includes(p) || problems.some((m) => m.includes(`[${p.n}]`)))
      this.putPages(shelf.pages)
      await this.write(writer, again, {
        system: withWeb(this.o.system, this.catalog.language, { search: false, pages: about.length > 0 }),
        turns: [
          ...turns,
          { role: 'assistant', content: live.text },
          { role: 'user', content: repairRequest(problems, about, this.catalog.language) },
        ],
      })
      if (signal.aborted) return
      if (again.text.trim()) this.done(again, false)
      else {
        this.live = null // nothing to say against them
        this.show()
      }
    } catch (err) {
      if (signal.aborted) return
      const { live: broken } = this
      this.live = null
      // People get the message. Whoever runs this needs the reason behind it.
      if (!(err instanceof WriterError) || err.cause) this.o.onError?.(reason(err), 'write')
      const why = (err instanceof WriterError && err.message) || this.words.failed
      // Half a picture is worse than the last whole one. Half an answer in words is still worth reading.
      if (this.mode === 'chat' && broken?.text.trim() && this.history.length < number) this.done(broken, true, why)
      else this.show({ failed: why, repairing: broken !== live })
    }
  }

  /** What the model gets to read, apart from the instructions. */
  private turns(said: Step[], ask: string, context: { state: Record<string, unknown>; pages: Page[] }, dated: boolean) {
    const { language } = this.catalog
    const about = { language, ...context }
    const last = said.at(-1)
    const question =
      this.mode === 'screen' && last ? editRequest(last.source, ask, about) : nextQuestion(ask, last ? about : {})
    const turns: Turn[] = [{ role: 'user', content: dated ? withDate(question, language) : question }]
    if (this.mode === 'screen') return turns
    let room = this.o.memory ?? 60_000
    for (const step of said.toReversed()) {
      room -= step.ask.length + step.source.length
      if (room < 0 && turns.length > 1) break
      turns.unshift({ role: 'user', content: step.ask }, { role: 'assistant', content: step.source })
    }
    return turns
  }

  /** What the model may look up for this answer, counted, and with a word to the people who wait. */
  private lookups(live: Live, tools: Tool[]): Tool[] {
    let left = this.o.lookups ?? 6
    return tools.map((tool) => ({
      ...tool,
      run: async (input, signal) => {
        live.looked = true
        live.thinking = false
        if (left-- <= 0) return this.prompt.tools.enough
        const what = (live.doing = tool.say?.(input) ?? tool.name)
        this.emit({ t: 'doing', what })
        try {
          return await tool.run(input, signal)
        } catch (err) {
          if (signal.aborted) throw err
          this.o.onError?.(reason(err), tool.name)
          this.emit({ t: 'note', message: this.words.noLookup(messageOf(err)) })
          return this.prompt.tools.failed.replace('{reason}', () => messageOf(err))
        } finally {
          // Now it reads what it got. That takes a while, too, but it is no longer searching.
          if (live.doing === what && !signal.aborted) {
            live.doing = undefined
            this.emit({ t: 'doing', what: null })
          }
        }
      },
    }))
  }

  private async write(
    writer: Writer,
    live: Live,
    input: { system: string; turns: Turn[]; tools?: Tool[] },
  ): Promise<boolean> {
    const { tools, ...rest } = input
    const pieces = writer({ ...rest, signal: live.signal, ...(tools?.length ? { tools } : {}) })
    // "Let me look that up first" must not take the place of the picture. The first words wait until they look like an answer.
    let held: string | null = tools?.length ? '' : null
    let said = '' // all of it, with what was dropped
    const startOver = () => {
      if (live.text) this.emit({ t: 'text', delta: '\n\n' })
      live.session = this.session(live.base)
      live.text = ''
      held = tools?.length ? '' : null
    }
    for (;;) {
      const r = await pieces.next()
      if (live.signal.aborted) {
        void pieces.return()
        return false
      }
      if (typeof r.value === 'object' && 'thought' in r.value) {
        this.think(live, r.value.thought) // it changes nothing about the picture
        continue
      }
      if (live.looked) {
        live.looked = false
        startOver()
      }
      if (r.done) {
        this.feed(live, held ?? '')
        return r.value === 'truncated'
      }
      let part: string
      if (typeof r.value === 'string') part = r.value
      else if (r.value.whole.startsWith(said)) part = r.value.whole.slice(said.length)
      else {
        startOver() // and so does the picture
        part = r.value.whole
        said = ''
      }
      said += part
      if (held !== null) {
        held += part
        if (!/^\s*[#<*|>{`-]|\n\s*[#<|]/.test(held) && held.length < 80) continue
        part = held
        held = null
      }
      this.feed(live, part)
    }
  }

  private begin(number: number, ask: string, by: Step['by'], base: string[]): Live {
    this.abort = new AbortController()
    this.live = this.open(number, ask, by, base, this.abort.signal)
    if (this.mode === 'chat') this.program = []
    this.emit({ t: 'begin', number, ask, by })
    return this.live
  }

  private open(number: number, ask: string, by: Step['by'], base: string[], signal: AbortSignal): Live {
    return { number, ask, by, base, signal, text: '', thoughts: '', session: this.session(base) }
  }

  private session(base: string[]): UiSession {
    return new UiSession({
      catalog: this.catalog,
      base,
      onProgram: (ops, fresh) => this.draw(ops, fresh),
      onQuery: (s, p) => this.ahead(s, p),
    })
  }

  private think(live: Live, thought: string) {
    if (!this.o.thoughts) return
    const part = live.thinking ? thought : thought.trimStart()
    if (!part) return
    // After a lookup, or some words, it is another thought.
    const delta = live.thoughts && !live.thinking ? `\n\n${part}` : part
    live.thinking = true
    live.thoughts += delta
    this.emit({ t: 'thought', delta })
  }

  private feed(live: Live, part: string) {
    if (!part) return
    live.thinking = false
    live.text += part
    this.emit({ t: 'text', delta: part })
    live.session.push(part)
  }

  private done(live: Live, stopped: boolean, why?: string): SessionResult {
    const result = live.session.end()
    this.live = null
    const { program } = compile(result.source, this.catalog)
    const pages = citedIn(result.source, program, this.pages) // the others were read and not used
    const step: Step = { ask: live.ask, source: result.source, by: live.by, ...(pages.length ? { pages } : {}) }
    this.forget(live.number + 1)
    this.history = [...this.history.slice(0, live.number - 1), step]
    this.save((s) => s.add(live.number, step, outline(program)))
    this.putPages(pages)
    if (stopped) this.at = undefined
    this.finish(result.failed.length > 0, why)
    return result
  }

  /** Step `from` and all after it are gone. */
  private forget(from: number) {
    for (let n = this.history.length; n >= from; n--) this.save((s) => s.undo(n))
    this.history = this.history.slice(0, from - 1)
  }

  private hello(): ConversationEvent {
    return {
      t: 'hello',
      mode: this.mode,
      open: Boolean(this.o.write),
      steps: this.history,
      hints: this.hints(),
      ...(this.o.app !== undefined ? { app: this.o.app } : {}),
    }
  }

  private finish(missed: boolean, failed?: string) {
    const last = this.history.at(-1)
    this.emit({
      t: 'finish',
      count: this.history.length,
      ...(last ? { last } : {}),
      hints: this.hints(),
      ...(missed ? { missed } : {}),
      ...(failed ? { failed } : {}),
    })
  }

  /**
   * Nothing is being written, and the last step is what counts. On a screen it is drawn again, in a chat only
   * when a repair has already changed something about it. What people have set stays, unless all of it is `anew`, or
   * the step that is `gone` began with something else than this one.
   */
  private show({
    failed,
    repairing = false,
    anew = false,
    gone,
  }: {
    failed?: string
    repairing?: boolean
    anew?: boolean
    gone?: Step
  } = {}) {
    const last = this.history.at(-1)
    this.putPages(last?.pages ?? [])
    this.locate()
    if (last && (this.mode === 'screen' || repairing)) {
      const other = gone !== undefined && stableJson(gone.state) !== stableJson(last.state)
      const state = last.state ?? (other ? {} : undefined)
      this.draw(compile(last.source, this.catalog, (s, p) => this.ahead(s, p)).ops, true, state, !anew && !other)
    }
    this.finish(false, failed)
  }

  /** Finds out which prepared answer is on screen. What was moved by hand still is the same one. */
  private locate() {
    const said = this.history.findLast((s) => s.by !== 'hand')
    const from = said && said.by !== 'model' ? this.o.prepared?.find((p) => p.ask === said.ask) : undefined
    this.at = from && (from.base ?? from.id)
  }

  private putPages(pages: Page[]) {
    if (pages.length === 0 && this.pages.length === 0) return
    this.pages = pages
    this.emit({ t: 'pages', pages })
  }

  /** `state` is what a fresh one begins with. If it is `kept`, only whoever joins later has to hear of it. */
  private draw(ops: ProgramOp[], fresh: boolean, state?: Record<string, Json>, kept = false) {
    this.program = fresh ? [...ops] : [...this.program, ...ops]
    if (fresh) {
      this.version++
      this.reported.clear()
      this.state = state
    }
    this.emit({ t: 'program', ops, fresh, version: this.version, ...(state && !kept ? { state } : {}) })
  }

  /** Read data as soon as the request for it is written. The component that needs it is still to come. */
  private ahead(source: string, params: Json) {
    if (this.listeners.size === 0) return
    this.emit({ t: 'expect', source, params })
    this.query(source, params).then(
      (value) => this.emit({ t: 'data', source, params, result: { value } }),
      (err) => this.emit({ t: 'data', source, params, result: { error: messageOf(err) } }),
    )
  }

  /** What there is to repair: edits that missed, mistakes in the document, and what screens had to say. */
  private async check(result: SessionResult, pages: Page[]): Promise<string[]> {
    const { check = checkDocument, limits } = this.o
    const asked = this.history.map((s) => s.ask).join('\n')
    let problems: string[] = []
    this.checking++
    try {
      ;({ problems } = await check(result.source, {
        catalog: this.catalog,
        read: (s, p) => this.query(s, p),
        pages,
        asked,
        limits,
      }))
    } catch (err) {
      this.o.onError?.(err, 'check') // the answer is there all the same, and screens may still have something to say
    }
    await sleep(150) // screens report what went wrong while drawing
    this.checking--
    const known = [...new Set([...result.failed, ...problems])]
    // They know fewer pages and may say the same in fewer words.
    return [...known, ...[...this.reported].filter((r) => !known.some((k) => k.startsWith(r)))]
  }

  /** What makes sense to say next: changes to what is on screen first, then other things. */
  private hints(): Hint[] {
    const list = this.o.prepared ?? []
    const said = new Set(this.history.map((s) => s.ask))
    const next = list.filter((p) => p.base && p.base === this.at && !said.has(p.ask))
    const others = list.filter((p) => !p.base && p.id !== this.at && (this.mode === 'screen' || !said.has(p.ask)))
    return [...next, ...others].map((p) => ({ ask: p.ask }))
  }

  private save(run: (store: StepStore) => Promise<void>) {
    const store = this.o.store
    if (!store) return
    // One after the other, so that history is written in the order it happened.
    this.unsaved++
    this.saving = this.saving
      .then(() => run(store))
      .catch((err) => this.o.onError?.(err, 'save history'))
      .finally(() => this.unsaved--)
  }

  private emit(event: ConversationEvent) {
    for (const listen of [...this.listeners]) listen(event)
  }
}

/** Characters of a document that was changed by hand. Models write a few thousand. */
const LONGEST = 100_000

const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms))
const reason = (err: unknown) => (err instanceof WriterError && err.cause) || err
const messageOf = (err: unknown) => (err instanceof Error ? err.message : String(err))
/** What a lookup takes: the words, whatever the prop is called they were written in. */
const LOOKUP = 'find: string'
