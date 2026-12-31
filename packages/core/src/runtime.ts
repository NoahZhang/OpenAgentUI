import { type Catalog, type CompiledComponent, coerce, coerceParams, type DistinctRows, runsBack } from './catalog.ts'
import {
  type Cited,
  Crashed,
  DEFAULT_LIMITS,
  type Engine,
  type Failure,
  Gone,
  type Hole,
  type Limits,
  loadEngine,
  loadLayout,
  type Outcome,
  type Read,
  type Sandbox,
  tooMuch,
} from './engine.ts'
import { DATA, type Flow, LIT, originOf, RANDOM, STAND_IN, WEB } from './origin.ts'
import { MARK, numbersIn, type Page, sentenceBefore, unfounded, whereElse } from './pages.ts'
import { type Part, partsOf } from './program.ts'
import { applies, isNumeric, isSomething, lacking, short, tooLow } from './rows.ts'
import { onlyPasses, SVG, svgAttribute, svgEvent } from './svg.ts'
import { DRAWN, PROSE } from './tags.ts'
import {
  type Diagnostic,
  type Json,
  type ProgramNode,
  type ProgramOp,
  type PropMeta,
  ROOT,
  type Statement,
  type UiOp,
} from './types.ts'
import { formulasIn } from './verbatim.ts'

export interface RuntimeOptions {
  catalog: Catalog
  /** The JavaScript engine, from loadEngine(). Left out, it is loaded here, and everything that needs no calculation is drawn meanwhile. */
  engine?: Engine
  /**
   * Interface changes to draw. Only what changed. It is `news` when all of it comes from data that was there before and
   * has been read again, and nothing from what somebody did, or from another program.
   */
  onUi: (ops: UiOp[], news: boolean) => void
  /** The program needs data that has not been delivered yet. Answer with setData(). */
  onNeedData?: (key: string, source: string, params: Json) => void
  /** Data the program no longer reads. A live source can stop sending it. */
  onDropData?: (keys: string[]) => void
  /** An event handler asked the host to do something. The host decides whether to. */
  onAction?: (name: string, params: Json) => void
  onDiagnostics?: (list: Diagnostic[]) => void
  /**
   * Something moves with time, or has stopped. Call frame() whenever the screen can show the
   * next picture. Without this, the runtime keeps its own pace.
   */
  onMoving?: (moving: boolean) => void
  limits?: Partial<Limits>
  /** How numbers and dates look, when that is not simply the language of the catalog. */
  locale?: string
  /** What people had set before, by variable name, when a program is started again. */
  state?: Record<string, unknown>
  /** How to postpone a redraw. Tests pass a no-op and call flush(). */
  defer?: (run: () => void) => void
}

/** One evaluated element, before it is compared with what is on screen. */
class VNode {
  type: string
  key: string | undefined
  props: Record<string, unknown>
  /** Handlers by name, as numbered by the sandbox in its last run. */
  fns: Record<string, number>
  kids: VNode[]
  text: string | undefined
  /** It begins a line of text, or has one to itself. What comes before it, or after it as well, is another paragraph. */
  line: 'first' | 'alone' | undefined
  constructor(type: string, props: Record<string, unknown> = {}, kids: VNode[] = [], text?: string) {
    this.type = type
    this.key = undefined
    this.props = props
    this.fns = {}
    this.kids = kids
    this.text = text
  }
}

/** One element that is on screen. */
interface Live {
  id: string
  type: string
  key: string | undefined
  props: Record<string, unknown>
  text: string | undefined
  kids: Live[]
}

/** What the sandbox writes for values that are not plain data (see prelude.ts). */
type Special =
  | Hole
  | { $v: unknown; keys: Read[]; cites: Cited[] }
  | { $h: number }
  | { $el: string; s: number; p?: Record<string, unknown>; k?: unknown[] }
  | { $call: number; key?: string; k: unknown }
  | { $kids: string }
interface Trace {
  keys: Read[]
  cites: Cited[]
}
const isHole = (v: unknown): v is Hole => typeof v === 'object' && v !== null && '$hole' in v
const PENDING: Hole = { $hole: 'pending' }
const NOTHING: Outcome['run'] = {
  failed: [],
  marks: [],
  keys: {},
  cites: [],
  needs: [],
  used: [],
  state: {},
  set: [],
  ticks: [],
  clocks: {},
  notes: [],
}

/** Styling is the component library's job. These are dropped without a fuss. */
const SILENT = new Set(['className', 'class', 'style', 'id', 'ref'])

/**
 * Holds a compiled program and what it needs, has the sandbox work it out, and reports the
 * difference to the previous picture. Knows nothing about how things are drawn.
 *
 * The whole document behaves like one React component. Any change runs it again from the top;
 * what people see change is only what came out different. Nothing that comes out of the sandbox
 * is taken as it is: elements, props, events and actions are checked against the catalog here.
 */
export class Runtime {
  private readonly o: RuntimeOptions
  private readonly limits: Limits
  private engine: Engine | null = null
  private sandbox: Sandbox | null = null
  /** Why there is no engine, when there will be none. */
  private refusal: string | undefined
  private crashes = 0
  /** The program calls layout(), which is loaded on demand. */
  private arranges = false
  // program
  private nodes = new Map<string, ProgramNode>()
  private kids = new Map<string, string[]>()
  private statements: Statement[] = []
  private flows = new Map<string, Flow>()
  private ended = false
  private version = 0
  /** The program is not the one in the sandbox any more. */
  private edited = true
  /** Something it depends on has changed: it has to run again. */
  private stale = true
  /** The values at hand belong to the version before. */
  private replaced = false
  /** The next picture is the first of its version. */
  private first = false
  /** The sandbox does not know yet what is set. */
  private unset = false
  /** Since the last picture: data has been read again, and something else has happened. */
  private news = false
  private other = false
  private parts: Part[] = []
  private text: string[] = []
  /** Pieces that cannot run, with the reason. */
  private readonly unfit = new Map<string, string>()
  // what it works with
  private data = new Map<string, { value: unknown } | { error: string } | null>()
  private sent = new Set<string>()
  private pages: Page[] = []
  private ticks = new Map<number, { n: number; timer?: ReturnType<typeof setInterval> }>()
  private clocks = new Map<string, { t: number; since?: number }>()
  private moving = false
  private frameAt = 0
  private frames: ReturnType<typeof setInterval> | undefined
  // what came out of it
  private values: Record<string, unknown> = {}
  private last: Outcome['run'] = NOTHING
  private marks = new Set<number>()
  /** Numbers that were said to be from a page and are not there. One complaint about each is enough. */
  private readonly disputed = new Set<number>()
  // picture
  private readonly screen: Live = { id: ROOT, type: ROOT, key: undefined, props: {}, text: undefined, kids: [] }
  private handlers = new Map<string, number>()
  private counter = 0
  private scheduled = false
  private disposed = false
  /** Inside an <svg>, where only shapes are drawn. */
  private drawing = false
  /** Something in the picture has a say in where it stands or what stands in it. */
  private placing = false
  private elements = 0
  private problems = new Map<string, Diagnostic>()
  /** Problems from event handlers. They outlive the next redraw, until the program changes. */
  private handlerProblems = new Map<string, Diagnostic>()
  private reported = ''

  constructor(options: RuntimeOptions) {
    this.o = options
    this.limits = { ...DEFAULT_LIMITS, ...options.limits }
    if (options.state) this.last = { ...NOTHING, state: options.state }
    if (options.engine && !options.engine.broken) this.engine = options.engine
    else this.fetchEngine()
  }

  /** Extend the running program with newly compiled parts. */
  apply(ops: ProgramOp[]) {
    this.other = true
    for (const op of ops) {
      switch (op.op) {
        case 'node':
          this.nodes.set(op.node.id, op.node)
          if (op.node.k === 'expr' || (op.node.k === 'el' && op.node.props.some((p) => 'js' in p)))
            this.edited = this.stale = true
          break
        case 'kids':
          this.kids.set(op.id, op.kids)
          break
        case 'del':
          for (const id of op.ids) {
            this.nodes.delete(id)
            this.kids.delete(id)
          }
          break
        case 'stmt':
          this.statements[op.at] = op.s
          this.edited = this.stale = true
          break
        case 'from':
          if (op.is) this.flows.set(op.at, op.is)
          else this.flows.delete(op.at)
          break
        case 'end':
          this.ended = this.stale = true
          break
      }
    }
    this.schedule()
  }

  /**
   * Swap in the next version of the program. State is kept by variable name, elements
   * by what they are, so an edit changes only what it is about. With a `state`, it begins
   * with that instead, and what is not in there begins as the program says.
   */
  replace(ops: ProgramOp[], state?: Record<string, unknown>) {
    if (state) {
      this.last = { ...this.last, state, set: Object.keys(state) }
      this.unset = true
    }
    this.nodes = new Map()
    this.kids = new Map()
    this.flows = new Map()
    this.statements = []
    this.ended = false
    this.version++
    this.edited = this.stale = this.replaced = this.first = true
    this.handlerProblems.clear()
    this.reported = '' // what is still wrong is said again: it is about this version now
    this.crashes = 0
    if (!this.engine) this.fetchEngine()
    this.apply(ops)
  }

  setData(key: string, result: { value: unknown } | { error: string }) {
    // What arrives for the first time is no news. It was only not there yet.
    const known = this.data.get(key)
    if (known && 'value' in known && 'value' in result) this.news = true
    else this.other = true
    this.data.set(key, 'error' in result ? { error: result.error } : { value: result.value })
    this.sent.delete(key)
    this.again()
  }

  /** The web pages this program may refer to. */
  setPages(pages: Page[]) {
    this.other = true
    this.pages = pages
    this.schedule()
  }

  /** An event from the drawn interface. */
  event(handler: string, args: unknown[]) {
    const n = this.handlers.get(handler)
    if (n === undefined || !this.sandbox || this.disposed) return
    this.other = true
    const passing = onlyPasses(handler.slice(handler.indexOf(':') + 1))
    try {
      const { asked, error } = this.sandbox.event(n, args, passing)
      for (const [name, params] of asked) this.ask(name, params, passing)
      if (error) this.blame(this.explain(error, true))
    } catch (err) {
      this.recover(err)
    }
    this.again()
  }

  /** Hand an action to the app, if it is a registered one and comes with what was declared for it. */
  private ask(name: string, params: Json, passing: boolean) {
    const action = this.o.catalog.actions.get(name)
    if (!action) return
    const given = passing ? { wrong: 'nobody has clicked, dragged or typed' } : coerceParams(action.params, params)
    if ('wrong' in given) this.blame(`dispatch('${name}'): ${given.wrong}`)
    else this.o.onAction?.(name, given.params)
  }

  /** A problem in an event handler. */
  private blame(message: string) {
    if (this.replaced) return // it was pressed in the version before, which is on screen until the next picture
    this.handlerProblems.set(message, { level: 'error', code: 'handler', message })
    this.report()
  }

  /** The screen is ready for the next picture of something that moves. */
  frame() {
    if (!this.moving || this.disposed) return
    const now = performance.now()
    const gap = now - this.frameAt
    // Nobody was looking, so nothing has happened.
    if (gap > 1000) for (const c of this.clocks.values()) if (c.since !== undefined) c.since += gap
    this.frameAt = now
    this.stale = this.other = true
    this.flush()
  }

  /** Redraw now instead of at the next opportunity. */
  flush() {
    this.scheduled = false
    if (this.disposed) return
    this.render()
  }

  dispose() {
    this.disposed = true
    for (const t of this.ticks.values()) clearInterval(t.timer)
    clearInterval(this.frames)
    this.sandbox?.close()
    this.sandbox = null
  }

  /** Current state by variable name. */
  get state(): Record<string, unknown> {
    return this.last.state
  }

  /** The names of those that somebody has set to something else than what the program begins with. */
  get set(): readonly string[] {
    return this.last.set
  }

  /** Something has changed since the last picture, and the next one is on its way. */
  get behind(): boolean {
    return this.scheduled && !this.disposed
  }

  private again() {
    this.stale = true
    this.schedule()
  }

  private schedule() {
    if (this.scheduled || this.disposed) return
    this.scheduled = true
    const run = () => {
      if (this.scheduled) this.flush()
    }
    if (this.o.defer) this.o.defer(run)
    else setTimeout(run, 0)
  }

  // --- The sandbox -------------------------------------------------------------------

  private fetchEngine() {
    loadEngine().then(
      (engine) => {
        this.engine = engine
        this.refusal = undefined
        this.again()
      },
      (err) => {
        const why = err instanceof Error ? err.message : String(err)
        this.refusal = /Content Security|CSP/i.test(why)
          ? "The sandbox cannot run: the security policy of this page does not allow WebAssembly. Add 'wasm-unsafe-eval' to its script-src"
          : `The sandbox cannot run: it needs WebAssembly (${why})`
        this.again()
      },
    )
  }

  /** Run the program and keep what comes out. Without an engine, everything stays as it is. */
  private workOut() {
    if (!this.engine) return
    this.stale = false
    if (this.edited) {
      this.parts = partsOf(this.statements, this.nodes.values())
      if (!this.arranges && this.parts.some((p) => /\blayout\(/.test(p.js))) {
        this.arranges = true
        loadLayout().then(
          () => this.again(),
          (err) => this.note('error', 'internal', `layout() could not be loaded: ${err}`),
        )
      }
    }
    if (this.parts.length === 0 && !this.sandbox) {
      this.edited = false
      return
    }
    try {
      if (!this.sandbox) {
        const { components: _, sources, actions } = this.o.catalog
        this.sandbox = this.engine.open({
          limits: this.limits,
          locale: this.o.locale ?? this.o.catalog.language,
          sources: [...sources.keys()],
          actions: [...actions.keys()],
        })
        this.sent.clear()
        this.edited = this.unset = true
      }
      if (this.unset) this.sandbox.restore(this.last.state)
      this.unset = false
      for (const [key, d] of this.data) {
        if (!d || this.sent.has(key)) continue
        if ('error' in d) this.sandbox.missing(key, d.error)
        else this.sandbox.data(key, d.value)
        this.sent.add(key)
      }
      if (this.edited) this.load(this.sandbox)
      const clocks = this.readClocks()
      const { values, run } = this.sandbox.run({
        ended: this.ended,
        version: this.version,
        ticks: Object.fromEntries([...this.ticks].map(([every, t]) => [every, t.n])),
        clocks,
      })
      this.values = values
      this.last = run
      this.replaced = false
      this.marks = new Set(run.marks)
      this.keepTime(run, clocks)
    } catch (err) {
      this.recover(err)
    }
  }

  private load(sandbox: Sandbox) {
    this.edited = false
    const write = () => {
      const program = `'use strict';\n${this.parts.map((p) => p.line(this.unfit.has(p.js) ? `$bad(${JSON.stringify(this.unfit.get(p.js))})` : p.js)).join('\n')}`
      this.text = program.split('\n')
      return program
    }
    if (sandbox.load(write()) === null) return
    // One piece the engine cannot read must not take the others down.
    for (const p of this.parts) {
      const objection = sandbox.objection(p.key === undefined ? p.js : `(${p.js})`)
      if (objection !== null) this.unfit.set(p.js, `This cannot be read (${objection})`)
    }
    const wrong = sandbox.load(write())
    if (wrong !== null) throw new Error(wrong)
  }

  /** The engine itself failed. Start over in a new one, without the piece that did it. */
  private recover(err: unknown) {
    const culprit = this.sandbox ? this.parts[this.sandbox.at] : undefined
    const message = tooMuch(err instanceof Error ? err.message : String(err))
    const mine = !(err instanceof Gone) // several programs share an engine
    if (mine && culprit && err instanceof Crashed) this.unfit.set(culprit.js, message)
    this.sandbox = null
    this.engine = null
    if (mine && ++this.crashes > 5) {
      this.refusal = message
      return
    }
    this.fetchEngine()
  }

  // --- Data and time ---------------------------------------------------------------------

  /** Ask for what is missing and let go of what is not needed. */
  private exchange() {
    const { needs, used, notes } = this.last
    for (const [code, message] of notes) this.note('warn', code, message)
    for (const [key, source, params] of needs) {
      if (this.data.has(key)) continue
      this.data.set(key, null)
      this.o.onNeedData?.(key, source, params)
    }
    if (!this.ended || !this.engine) return
    const unused = [...this.data.keys()].filter((k) => !used.includes(k))
    if (!unused.length) return
    for (const k of unused) {
      this.data.delete(k)
      if (this.sent.delete(k)) this.sandbox?.drop(k)
    }
    this.o.onDropData?.(unused)
  }

  private readClocks(): Record<string, number> {
    const now = performance.now()
    return Object.fromEntries(
      [...this.clocks].map(([id, c]) => [
        id,
        Math.round((c.t + (c.since === undefined ? 0 : (now - c.since) / 1000)) * 1000) / 1000,
      ]),
    )
  }

  private keepTime(run: Outcome['run'], shown: Record<string, number>) {
    for (const every of run.ticks) {
      if (this.ticks.has(every)) continue
      const next = () => {
        tick.n++
        this.other = true
        this.again()
      }
      const tick = { n: 0, timer: setInterval(next, every * 1000) }
      this.ticks.set(every, tick)
      // On a server, a clock on some screen is no reason to keep the process alive.
      ;(tick.timer as { unref?: () => void }).unref?.()
    }
    for (const [every, tick] of this.ticks) {
      if (run.ticks.includes(every)) continue
      clearInterval(tick.timer)
      this.ticks.delete(every)
    }

    for (const id of this.clocks.keys()) if (!(id in run.clocks)) this.clocks.delete(id)
    for (const [id, runs] of Object.entries(run.clocks)) {
      const c = this.clocks.get(id) ?? { t: 0 }
      this.clocks.set(id, c)
      if (runs && c.since === undefined) c.since = performance.now()
      else if (!runs && c.since !== undefined) {
        c.t = shown[id] ?? c.t // stops at what is on screen
        c.since = undefined
      }
    }
    const moving = Object.values(run.clocks).some(Boolean)
    if (moving === this.moving) return
    this.moving = moving
    this.frameAt = performance.now()
    if (this.o.onMoving) this.o.onMoving(moving)
    else if (moving) {
      this.frames = setInterval(() => ((this.other = true), this.again()), 33)
      ;(this.frames as { unref?: () => void }).unref?.()
    } else clearInterval(this.frames)
  }

  // --- The picture ---------------------------------------------------------------------------

  private render() {
    if (this.stale) this.workOut()
    // Rather the picture before for another moment than one with the wrong values in it.
    if (this.replaced && this.stale && Object.keys(this.values).length) return
    this.problems.clear()
    this.disputed.clear()
    this.elements = 0
    this.drawing = false
    this.placing = false
    for (const f of this.last.failed) this.problem(f, 'script')
    for (const [, page, said] of this.last.cites) this.vouched(page, said)
    if (this.refusal !== undefined) this.note('error', 'internal', this.refusal)
    const next = paragraphs(this.children(ROOT))
    if (this.placing) this.place(next)
    const ops: UiOp[] = []
    this.handlers = new Map()
    this.reconcile(this.screen, next, ops)
    this.first = false
    const news = this.news && !this.other
    this.news = this.other = false
    if (ops.length) this.o.onUi(ops, news)
    this.exchange()
    this.report()
  }

  private valueAt(key: string): unknown {
    if (Object.hasOwn(this.values, key)) return this.values[key]
    return this.refusal === undefined ? PENDING : { $hole: 'error', data: this.refusal, told: 1 }
  }

  /** Where the value in this place came from, given what really happened in the last run. `p` is undefined when nobody knows. */
  private origin(place: string, value: unknown, read?: Trace): { p: number | undefined; from: Set<string> } {
    let p = 0
    let shown: Set<number> | undefined
    const from = new Set<string>()
    // What came in with {...rest} is only known as a whole.
    const flow = this.flows.get(place) ?? this.flows.get(place.replace(/\.[^.]*$/, '.*'))
    if (!flow) return { p: undefined, from }
    for (const [bits, sites = [], marks = [], numbers] of flow) {
      if (!marks.every((m) => this.marks.has(m))) continue
      if (numbers) {
        shown ??= numbersIn(JSON.stringify(value) ?? '')
        if (!numbers.some((n) => shown!.has(n))) continue // used for another row
      }
      p |= bits
      for (const site of sites) {
        // What was read for this very value says more than what was read there in general.
        const keys = read?.keys.filter((k) => k[0] === site) ?? []
        for (const key of keys.length ? keys.map((k) => k[1]) : (this.last.keys[site] ?? [])) from.add(key)
        const cites = read?.cites.filter((c) => c[0] === site) ?? []
        for (const [, page, said] of cites.length ? cites : this.last.cites.filter((c) => c[0] === site)) {
          // What the page does not say is as good as made up.
          if (this.vouched(page, said)) {
            p |= WEB
            from.add(`web:${page}`)
          } else p |= LIT
        }
      }
    }
    return { p, from }
  }

  /** Whether page n backs up what is said to be from it. */
  private vouched(n: number, said: string): boolean {
    const wrong = unfounded(this.pages, n, said)
    // While the answer arrives, the pages may still be on their way.
    if (wrong && (this.ended || this.pages.length)) {
      this.note('error', 'cite', /\d[\s\S]*[^\d.,]|[^\d.,][\s\S]*\d/.test(said) ? `${wrong}: ${short(said)}` : wrong)
      for (const n of numbersIn(said)) this.disputed.add(n)
    }
    return !wrong
  }

  private children(id: string): VNode[] {
    const out: VNode[] = []
    let gap = ''
    for (const kid of this.kids.get(id) ?? []) {
      const node = this.nodes.get(kid)
      if (!node) continue
      const before = out.length
      if (node.k === 'text' && node.gap) {
        if (gap !== '\n') gap = node.value
      } else if (node.k === 'text') out.push(new VNode('#text', {}, [], node.value))
      else if (node.k === 'expr') this.toKids(this.valueAt(kid), kid, '', out)
      else {
        const given = node.props.flatMap((p, i): Given[] => {
          if ('v' in p) return [{ name: p.n, value: p.v, constant: true }]
          if ('n' in p) return [{ name: p.n, value: this.valueAt(`${kid}.${p.n}`) }]
          return spread(this.valueAt(`${kid}.*${i}`))
        })
        this.add(out, () => this.element(node.type, kid, given, () => this.children(kid)), `<${node.type}>`)
      }
      if (out.length === before) continue
      if (gap === '\n') out[before].line ??= 'first'
      else if (gap && before && isText(out[before - 1]) && isText(out[before]))
        out.splice(before, 0, new VNode('#text', {}, [], ' '))
      gap = ''
    }
    return out
  }

  /** What an expression gave, as elements. `place` is where the compiler knows it by, `path` the components around it. */
  private toKids(v: unknown, place: string, path: string, out: VNode[], read?: Trace) {
    if (v === null || v === undefined || typeof v === 'boolean') return
    if (typeof v === 'string' || typeof v === 'number')
      return this.add(out, () => this.shown(String(v), place, read), 'expression')
    if (Array.isArray(v)) {
      for (const item of v) this.toKids(item, place, path, out, read)
      return
    }
    const s = v as Special
    if ('$v' in s) this.toKids(s.$v, place, path, out, s)
    else if ('$hole' in s) out.push(this.holeNode(s, 'expression'))
    else if ('$el' in s) {
      const at = `${path}${s.s}`
      const given = Object.entries(s.p ?? {}).flatMap(([name, value]): Given[] =>
        name === '...' ? spread(value) : [{ name, value }],
      )
      const kids = () => {
        const list: VNode[] = []
        s.k?.forEach((k, i) => this.toKids(k, `${at}.${i}`, path, list))
        return list
      }
      this.add(out, () => this.element(s.$el, at, given, kids), `<${s.$el}>`)
    } else if ('$call' in s) {
      const inner = `${path}${s.$call}>`
      const made: VNode[] = []
      this.toKids(s.k, inner, inner, made)
      if (s.key !== undefined && made.length === 1) made[0].key ??= s.key
      out.push(...made)
    } else if ('$kids' in s) out.push(...this.children(s.$kids))
    else this.note('warn', 'bad-child', 'An object cannot be shown as text')
  }

  /** The limit holds for the whole picture, wherever it is reached. */
  private add(out: VNode[], make: () => VNode[], where: string) {
    if (++this.elements > this.limits.elements)
      out.push(this.holeNode({ $hole: 'error', e: ['OverBudget', 'This draws too many elements', ''] }, where))
    else out.push(...make())
  }

  private shown(text: string, place: string, read?: Trace): VNode[] {
    const { p = 0, from } = this.origin(place, text, read)
    if (p & RANDOM && /\d/.test(text))
      return [this.holeNode({ $hole: 'error', e: ['Error', RANDOM_SAYS_NOTHING, ''] }, 'expression')]
    const origin = originOf(p)
    if (p & STAND_IN && numbersIn(text).size && this.o.catalog.unsourced === 'mark')
      this.note('warn', 'unsourced', `${short(text)} stands in for missing data and has no source`, [
        ...numbersIn(text),
      ])
    const meta: PropMeta = from.size ? { origin, from: [...from] } : { origin }
    return this.words(text, origin === 'literal' ? {} : { $meta: { text: meta } })
  }

  private element(type: string, at: string, given: Given[], kids: () => VNode[]): VNode[] {
    if (type === 'cite')
      return this.reference(
        Number(given.find((g) => g.name === 'n')?.value),
        String(given.find((g) => g.name === 'said')?.value),
      )
    if (type === 'Unknown') {
      this.note('error', 'unknown-component', String(given[0]?.value))
      return kids() // show what is inside rather than nothing
    }
    if (type === 'div') {
      const group = this.element('Fragment', at, given, kids)
      for (const v of group) v.line = 'alone'
      return group
    }
    const known = this.o.catalog.components.get(type)
    // What the compiler makes by itself is nothing a program can put together.
    const spec = known?.internal && !given.every((g) => g.constant) ? undefined : known
    if (this.o.catalog.drawings && Object.hasOwn(SVG, type) && !spec) return this.shape(type, given, kids)
    if (this.drawing && (spec || (DRAWN.has(type) && type !== 'Fragment'))) {
      this.note('error', 'not-a-shape', `<${type}> cannot stand in a drawing, only shapes and <text> can`)
      return []
    }
    if (!spec && !DRAWN.has(type) && !DRAWN.has(PROSE[type]?.as)) {
      this.note(
        'error',
        'unknown-component',
        this.drawing ? `<${type}> cannot be used in a drawing` : `There is no component called <${type}>`,
      )
      return kids()
    }

    const node = new VNode(type)
    const pending: string[] = []
    const meta: Record<string, PropMeta> = {}
    /** What the model wrote as it is, and did not work out. */
    const typed = new Set<string>()
    let failed: string | undefined
    let inside: VNode[] | undefined

    for (const { name, value: raw, constant } of given) {
      const read = typeof raw === 'object' && raw !== null && '$v' in raw ? (raw as Trace & { $v: unknown }) : undefined
      const v = read ? read.$v : raw
      if (isHole(v)) {
        if (v.$hole === 'pending') pending.push(name)
        else {
          const message = this.problem(v, `<${type}>`)
          failed ??= message
        }
        continue
      }
      if (v === undefined || v === null) continue
      if (name === 'key') {
        node.key = String(v)
        continue
      }
      if (name === 'children') {
        this.toKids(v, `${at}.children`, '', (inside = []), read)
        continue
      }
      if (SILENT.has(name)) continue
      if (!spec) {
        // Markdown attributes arrive as constants and are already safe.
        if (constant && MARKDOWN_PROPS.has(name)) node.props[name] = v
        continue
      }
      const field = spec.types.get(name)
      if (!field) {
        this.note('warn', 'unknown-prop', `<${type}> has no prop "${name}"`)
        continue
      }
      if (isFunction(v)) {
        if (coerce(field.of, { $h: '' }).ok) node.fns[name] = v.$h
        else this.note('warn', 'bad-prop', `<${type}> ${name} does not take a function`)
        continue
      }
      const { p, from } = constant ? { p: LIT, from: new Set<string>() } : this.origin(`${at}.${name}`, v, read)
      if (p !== undefined && p & RANDOM) {
        failed ??= this.problem({ $hole: 'error', e: ['Error', RANDOM_SAYS_NOTHING, ''] }, `<${type}>`)
        continue
      }
      // An address the model made up could carry something out, so it has to be one of the data.
      if (field.of.t === 'url' && !(p !== undefined && p & (DATA | WEB) && !(p & ~(DATA | WEB)))) {
        this.note(
          'error',
          'bad-prop',
          `<${type}> ${name} takes a field of the data as it is, not an address of your own`,
        )
        continue
      }
      const web = new Set<string>()
      const clean = this.plain(v, (s, pages) => this.unmarked(s, web, pages))
      if (clean === undefined || clean === null) continue
      const r = coerce(field.of, clean)
      if (!r.ok) {
        this.note('warn', 'bad-prop', `<${type}> ${name} does not accept ${short(clean)}`)
        continue
      }
      node.props[name] = r.value
      if (constant) typed.add(name)
      for (const page of web) from.add(page)
      if (p === undefined && !web.size) continue
      const origin = originOf(web.size ? (p ?? 0) | WEB : p!)
      // Only what the model wrote itself is looked through. Data can be thousands of rows, every time.
      const numbers =
        origin === 'literal' && (spec.facts?.includes(name) || Array.isArray(r.value))
          ? [...numbersIn(JSON.stringify(r.value))]
          : []
      if (
        origin === 'literal' &&
        spec.facts?.includes(name) &&
        numbers.some((n) => !this.disputed.has(n)) &&
        this.o.catalog.unsourced === 'mark'
      ) {
        const where = this.pages.length ? whereElse(this.pages, numbers[0]) : ''
        this.note(
          'warn',
          'unsourced',
          `${tagOf(type, node.props)} ${name} is ${short(r.value)}, which has no source${where}`,
          numbers,
        )
      }
      if (origin !== 'literal') meta[name] = from.size ? { origin, from: [...from] } : { origin }
      else if (numbers.length || typeof r.value === 'number') meta[name] = { origin }
    }

    if (spec) {
      for (const [name, field] of spec.types) {
        if (
          field.optional ||
          name in node.props ||
          name in node.fns ||
          pending.includes(name) ||
          pending.includes('...') ||
          failed !== undefined
        )
          continue
        this.note('warn', 'missing-prop', `<${type}> needs "${name}"`)
      }
      if (!pending.length && failed === undefined) {
        const lacks = (spec.needs ?? []).flatMap((n) =>
          lacking(n, node.props, typed, () => (meta[n.rows]?.from ?? []).flatMap((key) => this.silent(key))),
        )
        for (const { what, minor } of lacks)
          this.note(minor ? 'warn' : 'error', 'missing-field', `${tagOf(type, node.props)} ${what}`)
        // In a field that none of them has, all rows are the same. But then that is not what is wrong with them.
        if (lacks.every((l) => l.minor)) {
          const again = (spec.distinct ?? []).filter((d) => this.compare(type, d, node.props))
          // Rows have to be added up first. A loss in one month may not be left in the whole year.
          const low = again.length ? [] : (spec.needs ?? []).flatMap((n) => tooLow(n, node.props) ?? [])
          for (const what of low) this.note('error', 'below-zero', `${tagOf(type, node.props)} ${what}`)
        }
      }
      if (pending.length) node.props.$pending = pending
      if (failed !== undefined) node.props.$error = failed
      if (Object.keys(meta).length) node.props.$meta = meta
    }
    if (spec?.children !== 'none') node.kids = inside ?? kids()
    if (spec?.only || spec?.parents) this.placing = true
    if (spec?.only) node.kids = direct(node.kids, spec.only)
    else if (spec ? spec.children === 'flow' : type === 'blockquote') node.kids = paragraphs(node.kids)
    // A group (<>, <div>) draws nothing, so it does not come between a component and the place where that has to stand.
    if (type === 'Fragment' && this.placing && node.kids.some((k) => this.o.catalog.components.get(k.type)?.parents))
      return ungrouped(node)
    return [node]
  }

  /** Fields that a source has, but has nothing to say in. It may leave them out as well. */
  private silent(key: string): string[] {
    const fields = Object.keys(this.o.catalog.sources.get(key.split('?')[0])?.fields ?? {})
    const got = this.data.get(key)
    const rows: any[] = got && 'value' in got ? [got.value].flat() : []
    return fields.filter((field) => !rows.some((row) => isSomething(row?.[field])))
  }

  /**
   * Whether rows would be drawn in one place. The component makes the best of that. But what they are together, a sum or an
   * average or only the last of them, is something that only the model knows.
   */
  private compare(type: string, d: DistinctRows, props: Record<string, unknown>): boolean {
    const list = props[d.rows]
    if (!Array.isArray(list) || !applies(d.when, props) || (d.unless && props[d.unless])) return false
    if (!d.by.every((name) => props[name])) return false
    const measures = [props[d.value] ?? []].flat().map(String)
    // Each of several measures is a series of its own, and leaves no room for groups.
    const names = d.also && props[d.also] && measures.length < 2 ? [...d.by, d.also] : d.by
    const fields = names.map((name) => String(props[name]))
    const seen = new Set<string>()
    const again = (d.curve ? withoutCurves(list, fields) : list).find((row) =>
      measures.some((m) => {
        if (!isNumeric(row?.[m])) return false
        const key = JSON.stringify([m, ...fields.map((f) => String(row[f]))])
        const known = seen.has(key)
        seen.add(key)
        return known
      }),
    )
    if (!again) return false
    const other = d.also && names === d.by && measures.length < 2 ? `, or tell them apart with ${d.also}` : ''
    this.note(
      'error',
      'repeated',
      `${tagOf(type, props)} ${d.rows} has several rows with the same ${fields.join(' and ')} (${fields.map((f) => short(again[f])).join(', ')}). Add them up or average them first${other}`,
    )
    return true
  }

  /**
   * Whether everything stands where it may. This goes by what came out, because a loop or a condition
   * may have put it there. What stands in the wrong place is drawn all the same, so that nothing is lost.
   * `inText` says that there is Markdown between these elements and the component around them.
   */
  private place(kids: VNode[], around?: CompiledComponent, inText = false) {
    const here = around?.name ?? ROOT
    for (const kid of kids) {
      if (kid.type === '#hole') continue // it may still become anything
      const spec = this.o.catalog.components.get(kid.type)
      const allowed = spec?.parents?.includes(here)
      if (spec?.parents && (!allowed || inText)) {
        const where = allowed ? 'in text' : around ? `in <${here}>` : 'at the top level'
        this.note('error', 'misplaced', `<${kid.type}> can only stand ${places(spec.parents)}, not ${where}`)
      } else if (around?.only && !around.only.includes(kid.type) && kid.type !== 'Fragment') {
        const what = spec?.internal ? 'an HTML page' : spec || kid.type === 'svg' ? `<${kid.type}>` : 'text'
        this.note('error', 'misplaced', `Only ${tags(around.only, 'and')} can stand directly in <${here}>, not ${what}`)
      }
      if (spec) this.place(kid.kids, spec)
      // Text that should not be there has been mentioned. What is in it is looked at as if the text were gone.
      else if (kid.type !== 'svg') this.place(kid.kids, around, !around?.only && (inText || kid.type !== 'Fragment'))
    }
  }

  /** Part of a drawing. Its attributes are checked one by one, see svg.ts. */
  private shape(type: string, given: Given[], kids: () => VNode[]): VNode[] {
    const outer = this.drawing
    if (type !== 'svg' && !outer) {
      this.note('error', 'not-a-shape', `<${type}> has to stand inside <svg>`)
      return []
    }
    const node = new VNode(type)
    for (const { name, value: raw } of given) {
      const v = typeof raw === 'object' && raw !== null && '$v' in raw ? raw.$v : raw
      if (isHole(v)) {
        if (v.$hole === 'error') this.problem(v, `<${type}>`)
        return [] // half a shape says something wrong
      }
      if (v === undefined || v === null || name === 'children') continue
      if (name === 'key') node.key = String(v)
      else if (isFunction(v)) {
        const event = svgEvent(name)
        if (event) node.fns[event] = v.$h
        else this.note('warn', 'unknown-prop', `<${type}> has no event "${name}"`)
      } else {
        const a = svgAttribute(name, v)
        if (a === null) continue
        if ('value' in a) node.props[a.name] = a.value
        else {
          this.note('warn', 'bad-prop', `<${type}> ${a.problem}`)
          if (name === 'attributeName') return [] // an animation of nothing
        }
      }
    }
    this.drawing = true
    try {
      const inside = kids()
      node.kids = SVG[type] === 'text' ? inside : withoutText(inside)
    } finally {
      this.drawing = outer
    }
    return [node]
  }

  /** [^3] in the text. A page that is not there leaves nothing to show. */
  private reference(n: number, said: string): VNode[] {
    const fine = this.vouched(n, said)
    return this.pages.some((p) => p.n === n) ? [new VNode('cite', fine ? { n } : { n, wrong: true })] : []
  }

  /** Text from an expression, where references and formulas are not read yet. */
  private words(text: string, props: Record<string, unknown> = {}): VNode[] {
    const out: VNode[] = []
    let done = 0
    const say = (to: number) => {
      if (done < to) out.push(new VNode('#text', props, [], text.slice(done, to)))
    }
    const formulas = this.drawing ? [] : formulasIn(text)
    const marks = text.includes('[^') ? [...text.matchAll(MARK)] : []
    while (formulas.length || marks.length) {
      const formula = marks.length && marks[0].index < (formulas[0]?.at ?? Infinity) ? undefined : formulas.shift()
      if (formula) {
        say(formula.at)
        const source = new VNode('#text', props, [], formula.v)
        out.push(new VNode('math', formula.block ? { block: true } : {}, [source]))
        done = formula.end
        continue
      }
      const mark = marks.shift()!
      if (mark.index < done) continue // in a formula
      say(mark.index)
      out.push(...this.reference(Number(mark[1]), sentenceBefore(text, mark.index)))
      done = mark.index + mark[0].length
    }
    say(text.length)
    return out
  }

  /** Text for a component has no place for a reference. It is taken out, looked up all the same, and kept beside the text. */
  private unmarked(text: string, web: Set<string>, pages?: Set<number>): string {
    if (!text.includes('[^')) return text
    return text.replace(MARK, (_all, n: string, at: number) => {
      if (this.vouched(Number(n), sentenceBefore(text, at))) {
        web.add(`web:${n}`)
        pages?.add(Number(n))
      }
      return ''
    })
  }

  /** Turn what the sandbox wrote into plain data that may go to a component. */
  private plain(v: unknown, text: (s: string, pages?: Set<number>) => string, depth = 0): unknown {
    if (typeof v === 'string') return text(v)
    if (typeof v !== 'object' || v === null) return v
    if (depth > 12) return undefined
    if (Array.isArray(v)) return v.map((x) => this.plain(x, text, depth + 1) ?? null)
    const o = v as Record<string, unknown>
    if (typeof o.$data === 'string') {
      const there = this.data.get(o.$data)
      return there && 'value' in there ? there.value : undefined
    }
    if ('$h' in o || '$el' in o || '$call' in o || '$kids' in o || '$hole' in o) return undefined
    const out: Record<string, unknown> = {}
    const pages = new Set<number>()
    for (const [k, x] of Object.entries(o)) {
      if (k === '__proto__') continue
      const c = typeof x === 'string' ? text(x, pages) : this.plain(x, text, depth + 1)
      if (c !== undefined) out[k] = c
    }
    // So that a list can name the source of every entry.
    if (pages.size) out.$pages = [...pages]
    return out
  }

  private holeNode(hole: Hole, where: string): VNode {
    return new VNode(
      '#hole',
      hole.$hole === 'pending' ? { kind: 'pending' } : { kind: 'error', message: this.problem(hole, where) },
    )
  }

  // --- Drawing the difference ---------------------------------------------------------

  private reconcile(parent: Live, next: VNode[], ops: UiOp[]) {
    const before = parent.kids
    const reuse = match(before, next, this.first)
    const after: Live[] = next.map((v, i) => {
      const old = reuse[i]
      const live: Live = old ?? {
        id: 'u' + ++this.counter,
        type: v.type,
        key: v.key,
        props: {},
        text: undefined,
        kids: [],
      }
      const props = { ...v.props }
      for (const [name, fn] of Object.entries(v.fns)) {
        const h = `${live.id}:${name}`
        this.handlers.set(h, fn)
        props[name] = { $h: h }
      }
      if (!old)
        ops.push(
          v.text === undefined
            ? { op: 'put', id: live.id, type: v.type, props }
            : { op: 'put', id: live.id, type: v.type, props, text: v.text },
        )
      else {
        const changed = changes(old.props, props)
        const text = old.text !== v.text ? v.text : undefined
        if (changed || text !== undefined)
          ops.push({ op: 'set', id: live.id, ...changed, ...(text !== undefined ? { text } : {}) })
      }
      live.key = v.key
      live.props = props
      live.text = v.text
      this.reconcile(live, v.kids, ops)
      return live
    })
    const kept = new Set(after)
    const gone = before.filter((l) => !kept.has(l))
    parent.kids = after
    if (before.length !== after.length || before.some((l, i) => l !== after[i]))
      ops.push({ op: 'kids', id: parent.id, kids: after.map((l) => l.id) })
    if (gone.length) ops.push({ op: 'del', ids: gone.flatMap(allIds) })
  }

  // --- Problems ---------------------------------------------------------------------

  /** Report a failure, unless it was reported where it started. Returns what to say about it. */
  private problem(f: Failure, where: string): string {
    const message = this.explain(f)
    if (!f.told)
      this.note(
        'error',
        f.e && (f.e[0] === 'OverBudget' || tooMuch(f.e[1]) !== f.e[1]) ? 'over-budget' : 'runtime',
        `${where}: ${message}`,
      )
    return message
  }

  /** The engine says "not a function". This says what was not, and what to do instead. */
  private explain(f: Failure, acting = false): string {
    if (f.data !== undefined || !f.e) return f.data ?? ''
    const [, message, stack] = f.e
    const [, line, column] = /program\.js:(\d+):(\d+)/.exec(stack) ?? []
    const before = (this.text[Number(line) - 1] ?? '').slice(0, Number(column) - 1)
    const code = (/(?:[\w$.?]|\[[^\][]*\]|\([^()]*\)|\)|\])+$/.exec(before)?.[0] ?? '')
      .replaceAll('?.', '.')
      .replaceAll('$.', '')
      .replace(/\.(?=[[(])/g, '')
    if (message === 'not a function')
      return code ? `${code.length > 60 ? '…' + code.slice(-60) : code} is not a function` : message
    if (/read-only|not extensible|could not delete/.test(message)) {
      const name = /^'(.*)' is read-only$/.exec(message)?.[1]
      if (
        acting &&
        (name === undefined
          ? code === ''
          : /\$\.$/.test(before) ||
            before.endsWith(`$.${name}`) ||
            new RegExp(`\\$\\.${escaped(name)}\\s*([-+*/%]?=|\\+\\+|--)`).test(this.text[Number(line) - 1] ?? ''))
      )
        return `"${name ?? code}" is worked out anew every time. To remember something, keep it with useState`
      return `Data cannot be changed${name === undefined ? '' : ` ("${name}")`}; copy it first: [...rows], { ...row }`
    }
    return tooMuch(message)
  }

  private note(level: Diagnostic['level'], code: string, message: string, value?: unknown) {
    this.problems.set(code + message, { level, code, message, ...(value !== undefined ? { value } : {}) })
  }

  private report() {
    if (!this.o.onDiagnostics) return
    const list = [...this.problems.values(), ...this.handlerProblems.values()]
    const print = JSON.stringify(list)
    if (print === this.reported) return
    this.reported = print
    this.o.onDiagnostics(list)
  }
}

// --- Helpers --------------------------------------------------------------------------

/** One prop as it was given: a constant, or whatever the sandbox made of it. */
interface Given {
  name: string
  value: unknown
  constant?: boolean
}

const MARKDOWN_PROPS = new Set(['align', 'href', 'lang', 'start', 'block'])

const RANDOM_SAYS_NOTHING = 'Random numbers cannot stand for data: every number needs a source'

/** What a component is called when something is wrong with it. There may be several of its kind. */
const tagOf = (type: string, props: Record<string, unknown>) => {
  const about = props.label ?? props.title
  return `<${type}${about ? ` ${about}` : ''}>`
}

/** Only the rows of lines that do not run back. Every group has a line of its own. */
function withoutCurves(rows: any[], [x, ...groups]: string[]): any[] {
  const lines = new Map<string, any[]>()
  for (const row of rows) {
    const line = JSON.stringify(groups.map((g) => String(row?.[g])))
    lines.get(line)?.push(row) ?? lines.set(line, [row])
  }
  return [...lines.values()].filter((line) => !runsBack(line.map((row) => row?.[x]))).flat()
}

const isFunction = (v: unknown): v is { $h: number } =>
  typeof v === 'object' && v !== null && typeof (v as { $h?: unknown }).$h === 'number'

/** {...rest} */
function spread(value: unknown): Given[] {
  const v = typeof value === 'object' && value !== null && '$v' in value ? value.$v : value
  if (isHole(v)) return [{ name: '...', value: v }]
  return typeof v === 'object' && v !== null && !Array.isArray(v)
    ? Object.entries(v).map(([name, x]) => ({ name, value: x }))
    : []
}

const IN_TEXT = new Set(['#text', '#hole', 'strong', 'em', 'del', 'code', 'a', 'cite', 'br'])
/** Part of a sentence, and nothing that takes up lines of its own. */
const isText = (v: VNode): boolean =>
  IN_TEXT.has(v.type) ||
  (v.type === 'math' && !v.props.block) ||
  (v.type === 'Fragment' && v.kids.length > 0 && v.kids.every((k, i) => isText(k) && !(i && parts(v.kids[i - 1], k))))
/** Whether two neighbours stand on lines of their own. */
const parts = (a: VNode | undefined, b: VNode): boolean => a?.line === 'alone' || b.line !== undefined

/**
 * Puts text between components into paragraphs. For what is written down, the compiler has done so.
 * Whether {…} on a line of its own is text only shows when it has been worked out.
 */
function paragraphs(kids: VNode[]): VNode[] {
  const out: VNode[] = []
  let line: VNode[] = []
  const end = () => {
    // Something that is still missing may become a component, and a blank is nothing to see.
    const says = line.some((v) => v.type !== '#hole' && v.type !== 'br' && (v.type !== '#text' || v.text?.trim()))
    out.push(...(says ? [new VNode('p', {}, line)] : line))
    line = []
  }
  kids.forEach((v, i) => {
    const text = isText(v)
    if (!text || parts(kids[i - 1], v)) end()
    if (text) line.push(v)
    else {
      if (v.type === 'Fragment') v.kids = paragraphs(v.kids)
      out.push(v)
    }
  })
  end()
  return out
}

/** What is in a group, to stand where the group stood. */
function ungrouped(group: VNode): VNode[] {
  if (group.kids.length === 1) group.kids[0].key ??= group.key
  return group.kids
}

/** What stands directly in an element that takes only certain others: no groups, no blanks, no lines of text around them. */
function direct(kids: VNode[], only: string[]): VNode[] {
  return kids.flatMap((k) => {
    if (k.type === 'br' || k.type === 'hr' || (k.type === '#text' && !k.text?.trim())) return []
    const opens = k.type === 'Fragment' || (k.type === 'p' && k.kids.some((x) => only.includes(x.type)))
    return opens ? direct(ungrouped(k), only) : [k]
  })
}

/** <A>, <B> and <C> */
const tags = (names: string[], word: string) =>
  names.map((name, i) => `${i === 0 ? '' : i === names.length - 1 ? ` ${word} ` : ', '}<${name}>`).join('')

/** Where a component may stand, in words. */
function places(parents: string[]): string {
  const others = parents.filter((name) => name !== ROOT)
  return [
    ...(others.length < parents.length ? ['at the top level'] : []),
    ...(others.length ? [`directly in ${tags(others, 'or')}`] : []),
  ].join(' or ')
}

/** Between shapes there is no text. */
const withoutText = (kids: VNode[]): VNode[] => kids.filter((k) => k.type !== '#text' && k.type !== 'cite')

const escaped = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

function allIds(l: Live): string[] {
  return [l.id, ...l.kids.flatMap(allIds)]
}

const HINTS = ['title', 'label', 'name', 'id']
function identity(v: { type: string; key: string | undefined; props: Record<string, unknown> }): string {
  if (v.key !== undefined) return `${v.type}#${v.key}`
  const hint = HINTS.map((h) => v.props[h]).find((x) => typeof x === 'string')
  return `${v.type}:${hint ?? ''}`
}

/** Whether they are the same as before in another order, going by their names. */
function swapped(before: Live[], next: VNode[]): boolean {
  const names = before.map(identity)
  const now = next.map(identity)
  const all = new Set(names)
  return now.some((n, i) => n !== names[i]) && all.size === names.length && now.every((n) => all.has(n))
}

/** Decide which elements on screen the new ones continue. Only another version of the program puts things elsewhere. */
function match(before: Live[], next: VNode[], first: boolean): (Live | undefined)[] {
  if (
    before.length === next.length &&
    next.every((v, i) => before[i].type === v.type && before[i].key === v.key) &&
    !(first && swapped(before, next))
  )
    return before
  const out: (Live | undefined)[] = new Array(next.length).fill(undefined)
  const byIdentity = new Map<string, Live[]>()
  for (const l of before) {
    const k = identity(l)
    byIdentity.get(k)?.push(l) ?? byIdentity.set(k, [l])
  }
  const used = new Set<Live>()
  next.forEach((v, i) => {
    const l = byIdentity.get(identity(v))?.shift()
    if (!l) return
    out[i] = l
    used.add(l)
  })
  // Same kind of element without a better match: the title was edited, not the element.
  const rest = before.filter((l) => !used.has(l) && l.key === undefined)
  next.forEach((v, i) => {
    if (out[i] || v.key !== undefined) return
    const k = rest.findIndex((l) => l.type === v.type)
    if (k >= 0) out[i] = rest.splice(k, 1)[0]
  })
  return out
}

function changes(
  a: Record<string, unknown>,
  b: Record<string, unknown>,
): { props?: Record<string, unknown>; drop?: string[] } | null {
  const props: Record<string, unknown> = {}
  const drop: string[] = []
  for (const [k, v] of Object.entries(b)) if (!same(a[k], v)) props[k] = v
  for (const k of Object.keys(a)) if (!(k in b)) drop.push(k)
  const out: { props?: Record<string, unknown>; drop?: string[] } = {}
  if (Object.keys(props).length) out.props = props
  if (drop.length) out.drop = drop
  return out.props || out.drop ? out : null
}

function same(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false
  if (Array.isArray(a) !== Array.isArray(b)) return false
  const ka = Object.keys(a)
  if (ka.length !== Object.keys(b).length) return false
  return ka.every(
    (k) => Object.hasOwn(b, k) && same((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]),
  )
}
