import type { QuickJSContext, QuickJSHandle, QuickJSRuntime, QuickJSWASMModule } from 'quickjs-emscripten-core'
import type { layout as Layout } from './layout.ts'
import { PRELUDE } from './prelude.ts'
import { Stopwatch } from './stopwatch.ts'
import type { Json } from './types.ts'

/**
 * QuickJS, a whole JavaScript engine compiled to WebAssembly. A program that runs in it has the
 * language and nothing else: no page, no network, no files, not even the memory around it. That
 * holds in a browser and on a server alike.
 */

export interface Limits {
  /** Milliseconds for working everything out once, or for one event. A moment in which the computer stands still does not count. */
  time: number
  /** Bytes a program may use, with its data. */
  memory: number
  /** Elements in the whole picture. */
  elements: number
  /** Characters of JSON for one value on screen. */
  output: number
}
export const DEFAULT_LIMITS: Limits = { time: 250, memory: 64 * 1024 * 1024, elements: 2_000, output: 4_000_000 }
/**
 * Milliseconds without an answer after which a program counts as stuck, for whoever watches its thread from outside. By
 * then the engine has stopped what takes too long and tried again without it, unless a single step is so slow that it
 * does not get to look at the clock.
 */
export const stuckAfter = (limits?: Partial<Limits>): number => Math.max(3000, 4 * (limits?.time ?? 0))

/** Deep enough for any sensible recursion, and far from what would hurt the engine itself. */
const STACK = 64 * 1024

/** Something went wrong in the engine and not in the program: its memory cannot be trusted any more. */
export class Crashed extends Error {}
class Stopped extends Error {}
/** The engine broke down while it was working for somebody else. */
export class Gone extends Crashed {}

let ready: Promise<Engine> | undefined

/** The engine, loaded once and shared. Every program gets a sandbox of its own in it. */
export function loadEngine(): Promise<Engine> {
  return (ready ??= start().catch((err) => {
    ready = undefined
    throw err
  }))
}

let arrange: typeof Layout | undefined
let arriving: Promise<void> | undefined

/** What layout() needs. Most programs do without it, so it is only loaded for those that call it. */
export function loadLayout(): Promise<void> {
  return (arriving ??= fetchLayout().catch((err) => {
    arriving = undefined
    throw err
  }))
}

// Both of these are async functions because some bundlers do not reject when a file is missing, but throw.
async function fetchLayout(): Promise<void> {
  arrange = (await import('./layout.ts')).layout
}

async function start(): Promise<Engine> {
  const [{ newQuickJSWASMModuleFromVariant }, variant] = await Promise.all([
    import('quickjs-emscripten-core'),
    import('@jitl/quickjs-singlefile-browser-release-sync'),
  ])
  return new Engine(await newQuickJSWASMModuleFromVariant(variant.default))
}

export class Engine {
  broken = false
  private readonly wasm: QuickJSWASMModule
  constructor(wasm: QuickJSWASMModule) {
    this.wasm = wasm
  }

  open(options: SandboxOptions): Sandbox {
    return this.guard(() => new Sandbox(this, this.wasm.newRuntime(), options))
  }

  /** Whatever is thrown through the engine leaves it halfway through something. It is not used again. */
  guard<T>(run: () => T): T {
    if (this.broken) throw new Gone('The engine is gone')
    try {
      return run()
    } catch (err) {
      if (err instanceof Stopped) throw err
      this.broken = true
      ready = undefined
      throw new Crashed(err instanceof Error ? err.message : String(err))
    }
  }
}

export interface SandboxOptions {
  limits: Limits
  locale: string
  sources: string[]
  actions: string[]
}

/** What a program found missing or wrong: [name, message, stack]. */
export type Failure = { $hole: 'error'; e?: [string, string, string]; data?: string; told?: 1 }
export type Hole = { $hole: 'pending' } | Failure
/** A numbered call of useData, with the request it made; and one of cite, with the page and what it is said to say. */
export type Read = [site: number, key: string]
export type Cited = [site: number, page: number, said: string]

/** What one run gives. */
export interface Outcome {
  /** By place: `n7.value` for an attribute, `n9` for an expression. */
  values: Record<string, unknown>
  run: {
    failed: Failure[]
    marks: number[]
    keys: Record<string, string[]>
    cites: Cited[]
    needs: [key: string, source: string, params: Json][]
    used: string[]
    state: Record<string, unknown>
    /** Those that are not as the program begins with them. */
    set: string[]
    ticks: number[]
    clocks: Record<string, boolean>
    notes: [code: string, message: string][]
  }
}

export interface Now {
  ended: boolean
  version: number
  ticks: Record<string, number>
  clocks: Record<string, number>
}

/** One program with its state and its data. */
export class Sandbox {
  /** The part that is being worked out, to know which one it was when something goes wrong. */
  at = -1
  private readonly engine: Engine
  private readonly rt: QuickJSRuntime
  private readonly vm: QuickJSContext
  private readonly api: QuickJSHandle
  private readonly limits: Limits
  private readonly watch = new Stopwatch()
  private closed = false

  constructor(engine: Engine, rt: QuickJSRuntime, options: SandboxOptions) {
    this.engine = engine
    this.rt = rt
    this.limits = options.limits
    rt.setMemoryLimit(options.limits.memory)
    rt.setMaxStackSize(STACK)
    rt.setInterruptHandler(() => this.watch.isOver())
    const vm = (this.vm = rt.newContext())
    const people = speak(options.locale)
    const host = vm.newObject()
    const offer = (name: string, run: (...args: string[]) => string | number | void) => {
      const f = vm.newFunction(name, (...args) => {
        const r = run(...args.map((a) => String(vm.typeof(a) === 'number' ? vm.getNumber(a) : vm.getString(a))))
        return typeof r === 'string' ? vm.newString(r) : typeof r === 'number' ? vm.newNumber(r) : undefined
      })
      vm.setProp(host, name, f)
      f.dispose()
    }
    offer('at', (n) => void (this.at = Number(n)))
    offer('format', people.format)
    offer('compare', people.compare)
    offer('order', people.order)
    offer('layout', arranged())
    const setUp = vm.unwrapResult(vm.evalCode(PRELUDE, 'prelude.js'))
    const config = vm.newString(
      JSON.stringify({
        elements: options.limits.elements,
        output: options.limits.output,
        sources: options.sources,
        actions: options.actions,
      }),
    )
    this.api = vm.unwrapResult(vm.callFunction(setUp, vm.undefined, config, host))
    for (const h of [setUp, config, host]) h.dispose()
  }

  /** Take in a program. Returns what is wrong with it, or null. */
  load(program: string): string | null {
    return this.engine.guard(() => {
      this.watch.start(Infinity)
      this.call('clear')
      this.watch.start(this.limits.time)
      const r = this.vm.evalCode(program, 'program.js')
      if (!r.error) {
        r.value.dispose()
        return null
      }
      const e = this.vm.dump(r.error)
      r.error.dispose()
      return String(e?.message ?? e)
    })
  }

  /** What the engine has against a piece of code, or null. Nothing of it is run. */
  objection(js: string): string | null {
    return this.engine.guard(() => {
      const r = this.vm.evalCode(`'use strict'; void (() => { ${js}\n })`, 'part.js')
      const message = r.error ? String(this.vm.dump(r.error)?.message ?? 'unknown') : null
      ;(r.error ?? r.value).dispose()
      return message
    })
  }

  /** Work everything out. What takes too long is left out, the rest goes on. */
  run(now: Now): Outcome {
    return this.engine.guard(() => {
      this.watch.start(Infinity)
      this.call('begin', JSON.stringify(now))
      for (let tries = 1; ; tries++) {
        // After a few of them there is not much time left for the others.
        this.watch.start(tries <= 3 ? this.limits.time : this.limits.time / 10)
        try {
          return JSON.parse(this.call('go')) as Outcome
        } catch (err) {
          if (!(err instanceof Stopped) || tries > 200) throw err instanceof Stopped ? new Error(err.message) : err
          this.watch.start(Infinity)
          this.call('skip', tooMuch(err.message))
        }
      }
    })
  }

  /** Let a handler answer an event. While a pointer only passes, it cannot ask for an action. */
  event(handler: number, args: unknown[], passing: boolean): { asked: [string, Json][]; error?: Failure } {
    return this.engine.guard(() => {
      this.watch.start(this.limits.time)
      try {
        return JSON.parse(this.call('event', handler, JSON.stringify(args), passing ? 1 : 0))
      } catch (err) {
        if (!(err instanceof Stopped)) throw err
        return { asked: [], error: { $hole: 'error', e: ['OverBudget', tooMuch(err.message), ''] } }
      }
    })
  }

  data(key: string, value: unknown) {
    this.set('data', key, JSON.stringify(value) ?? 'null')
  }

  missing(key: string, error: string) {
    this.set('missing', key, error)
  }

  drop(key: string) {
    this.set('drop', key)
  }

  /** Exactly this is set now, and nothing else. */
  restore(state: Record<string, unknown>) {
    this.set('restore', JSON.stringify(state))
  }

  close() {
    if (this.closed || this.engine.broken) return
    this.closed = true
    this.engine.guard(() => {
      this.api.dispose()
      this.vm.dispose()
      this.rt.dispose()
    })
  }

  private set(name: string, ...args: string[]) {
    this.engine.guard(() => {
      this.watch.start(Infinity) // our own work, not the program's
      this.call(name, ...args)
    })
  }

  private call(name: string, ...args: (string | number)[]): string {
    const { vm } = this
    const f = vm.getProp(this.api, name)
    const given = args.map((a) => (typeof a === 'number' ? vm.newNumber(a) : vm.newString(a)))
    const r = vm.callFunction(f, vm.undefined, ...given)
    for (const h of [f, ...given]) h.dispose()
    if (r.error) {
      const e = vm.dump(r.error)
      r.error.dispose()
      throw new Stopped(String(e?.message ?? e))
    }
    const text = vm.typeof(r.value) === 'string' ? vm.getString(r.value) : ''
    r.value.dispose()
    return text
  }
}

/**
 * layout() works outside of the engine, where it is fifty times as fast. What was worked out
 * is kept, because a program asks again whenever anything on screen changes.
 */
function arranged() {
  const known = new Map<string, string>()
  return (asked: string): string => {
    if (!arrange) return '' // on its way
    let answer = known.get(asked)
    if (answer === undefined) {
      try {
        const [nodes, links, options] = JSON.parse(asked)
        answer = JSON.stringify(arrange(nodes, links, options))
      } catch (err) {
        answer = JSON.stringify({ error: err instanceof Error ? err.message : String(err) })
      }
      if (known.size > 50) known.clear()
      known.set(asked, answer)
    }
    return answer
  }
}

/** What the engine says when it stops a program, in the words of the runtime. */
export function tooMuch(message: string): string {
  if (/interrupted/.test(message)) return 'This takes too long'
  if (/out of memory/.test(message)) return 'This needs too much memory'
  if (/stack overflow|call stack/i.test(message)) return 'Functions call each other too deeply'
  if (/string too long|invalid array length|invalid repeat count/.test(message)) return 'This text or list is too long'
  return message
}

/** Numbers, dates and names the way people write them. The engine itself knows no languages. */
function speak(locale: string) {
  const formats = new Map<string, (value: number) => string>()
  const orders = new Map<string, (a: string, b: string) => number>()
  const options = (json: string): [string, Record<string, any> | undefined] => {
    const [asked, o] = JSON.parse(json)
    return [asked ?? locale, o ?? undefined]
  }
  const make = (kind: string, json: string): ((value: number) => string) => {
    const [l, o] = options(json)
    if (kind === 'number') {
      const f = new Intl.NumberFormat(l, o)
      return (v) => f.format(v)
    }
    const has = o && Object.keys(o).some((k) => k !== 'hour12' && k !== 'timeZone')
    const standard =
      kind === 'time'
        ? { hour: 'numeric', minute: '2-digit', second: '2-digit' }
        : kind === 'date'
          ? { year: 'numeric', month: 'numeric', day: 'numeric' }
          : { year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit', second: '2-digit' }
    const f = new Intl.DateTimeFormat(l, has ? o : ({ ...standard, ...o } as Intl.DateTimeFormatOptions))
    return (v) => f.format(v)
  }
  return {
    format(kind: string, value: string, json: string): string {
      const id = kind + json
      let f = formats.get(id)
      if (!f) {
        try {
          f = make(kind, json)
        } catch {
          f = make(kind, '[null, null]') // an option nobody knows
        }
        if (formats.size > 200) formats.clear()
        formats.set(id, f)
      }
      return f(Number(value))
    },
    compare(a: string, b: string, json: string): number {
      let f = orders.get(json)
      if (!f) {
        const [l, o] = options(json)
        try {
          f = new Intl.Collator(l, o).compare
        } catch {
          f = new Intl.Collator(locale).compare
        }
        orders.set(json, f)
      }
      return f(a, b)
    },
    /** The place of each name when all of them are put in order. */
    order(json: string): string {
      const names: string[] = JSON.parse(json)
      const { compare } = new Intl.Collator(locale)
      const sorted = names.map((_, i) => i).sort((a, b) => compare(names[a], names[b]))
      const ranks: number[] = new Array(names.length)
      let rank = 0
      sorted.forEach((at, i) => {
        if (i > 0 && compare(names[sorted[i - 1]], names[at]) !== 0) rank = i
        ranks[at] = rank
      })
      return JSON.stringify(ranks)
    },
  }
}
