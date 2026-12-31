/**
 * What runs inside the sandbox before the program does: useState, useData and the rest, the
 * helpers the compiler writes into the program (emit.ts), and the loop that works everything out.
 *
 * This is the text of a program for QuickJS. It knows nothing about the page or the server it
 * runs on; all it gets is strings, and all it gives back is JSON. Whatever a program does in here,
 * the runtime outside checks everything that comes out of it.
 */
// biome-ignore lint/complexity/noUselessStringRaw: so that a backslash in here stays one
export const PRELUDE = String.raw`(config, host) => {
'use strict'
const { elements: MOST, output: LONGEST, sources, actions } = JSON.parse(config)
const { stringify, parse } = JSON
const { hasOwn, freeze, defineProperty } = Object
const { iterator } = Symbol
const G = globalThis
const { ReferenceError, SyntaxError } = G // these are not offered to programs
const hide = (on, name, value) => defineProperty(on, name, { value, enumerable: false, writable: false, configurable: false })

// --- What is not there -----------------------------------------------------------------
// A value that is still on its way, or that could not be worked out, is thrown by whoever
// needs it. So it stops exactly what depends on it.

class Hole {
  constructor(kind, more) { this.$hole = kind; if (more) Object.assign(this, more) }
}
class Gone {
  constructor(hole) { this.hole = hole }
}
const PENDING = new Hole('pending')
const holeOf = (e) => (e instanceof Gone ? e.hole : new Hole('error', { e: [String(e?.name ?? ''), String(e?.message ?? e), String(e?.stack ?? '')] }))
class OverBudget extends Error {}
hide(OverBudget.prototype, 'name', 'OverBudget')

// --- Names of the program ----------------------------------------------------------------

let ended = false
const nobody = new Proxy(Object.create(null), {
  get(_, name) {
    if (typeof name === 'symbol') return undefined
    if (!ended) throw new Gone(PENDING) // most likely it just has not been written yet
    throw new ReferenceError('"' + name + '" is not defined')
  },
})
const lose = (name, hole) =>
  defineProperty(G.$, name, {
    get() { throw new Gone(hole) },
    set(value) { defineProperty(G.$, name, { value, writable: true, enumerable: true, configurable: true }) },
    enumerable: true,
    configurable: true,
  })

// --- What the program is made of -----------------------------------------------------------

let jobs = []
const hash = (text) => { let h = 7; for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) | 0; return h }
G.$step = (names, run, touches = []) => { jobs.push({ names, touches, run, seed: hash(names.join()) }) }
G.$set = (key, run) => { jobs.push({ key, run, seed: hash(key) }) }
G.$show = (key, run) => { jobs.push({ key, run, seed: hash(key), shown: true }) }

// --- One run ---------------------------------------------------------------------------------

let at = 0
let out = []
let run // what this run leaves behind for the runtime
let trace = null // what the value that is being worked out has read
let path = '' // the components the current code belongs to
let nth = {}
let made = 0
let acting = false
let passing = false // the event is only a pointer on its way
let asked = []
let handlers = []
let writing = false
let version = 0

const data = new Map()
const cells = new Map()

const begin = (text) => {
  const now = parse(text)
  ended = now.ended
  version = now.version
  run = { failed: [], marks: new Set(), keys: {}, cites: [], needs: [], used: new Set(), state: new Set(), ticks: new Set(), clocks: {}, notes: [], time: now }
  G.$ = Object.create(nobody)
  at = 0
  out = []
  nth = {}
  made = 0
  handlers = []
  settle()
}

/** Nothing is half done. */
const settle = () => {
  trace = null
  path = ''
  acting = false
  writing = false
}

const fail = (job, hole) => {
  if (job.key !== undefined) {
    out.push(stringify(job.key) + ':' + stringify(hole))
    return
  }
  if (hole.$hole === 'error' && !hole.told) run.failed.push(hole)
  const told = hole.$hole === 'error' ? new Hole('error', { ...hole, told: 1 }) : hole
  for (const name of job.names) lose(name, told)
  // Half filled is worse than empty. Data cannot have been changed, so it is still good.
  for (const name of job.touches) {
    const now = Object.getOwnPropertyDescriptor(G.$, name)
    if (now && !(typeof now.value === 'object' && now.value !== null && Object.isFrozen(now.value))) lose(name, told)
  }
}

const go = () => {
  for (; at < jobs.length; at++) {
    const job = jobs[at]
    host.at(at)
    seed = job.seed
    settle()
    if (job.key === undefined) {
      try { job.run() } catch (e) { fail(job, holeOf(e)) }
    } else {
      const value = G.$part(job.run)
      out.push(stringify(job.key) + ':' + write(job.shown ? kid(value) : value))
    }
  }
  settle()
  freeze(G.$) // whatever an event changes in here would be gone with the next run
  // While data is missing, what depends on it is only not there yet.
  if (ended && !run.needs.length) for (const id of cells.keys()) if (!run.state.has(id)) cells.delete(id)
  const state = {}
  const set = []
  for (const id of run.state) {
    const { v, init } = cells.get(id)
    let print
    try { print = stringify(v) } catch {}
    state[id] = parse(print ?? 'null')
    if ((print ?? 'undefined') !== init) set.push(id)
  }
  const keys = {}
  for (const site in run.keys) keys[site] = [...run.keys[site]]
  const { failed, cites, needs, clocks, notes } = run
  return '{"values":{' + out.join() + '},"run":' + stringify({ failed, marks: [...run.marks], keys, cites, needs, used: [...run.used], state, set, ticks: [...run.ticks], clocks, notes }) + '}'
}

/** The current job was stopped from outside. Leave it and go on with the next one. */
const skip = (message) => {
  settle()
  if (at < jobs.length) fail(jobs[at], new Hole('error', { e: ['OverBudget', message, ''] }))
  at++
}

const write = (value) => {
  writing = true
  try {
    const text = stringify(value) ?? 'null'
    if (text.length > LONGEST) throw new OverBudget('This is too much to draw')
    return text
  } catch (e) {
    return stringify(holeOf(e))
  } finally {
    writing = false
  }
}
hide(Function.prototype, 'toJSON', function () { return writing ? { $h: handlers.push(this) - 1 } : undefined })
hide(Set.prototype, 'toJSON', function () { return [...this] })
hide(Map.prototype, 'toJSON', function () { return Object.fromEntries(this) })

// --- Values that go on screen -------------------------------------------------------------------

/** Text for people: a missing value is a dash, never "undefined" or "NaN". */
const show = (v) => {
  if (typeof v === 'string') return v
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : '—'
  if (v === null || v === undefined) return '—'
  if (Array.isArray(v)) return v.map(show).join()
  if (v instanceof Date) return v.toLocaleString()
  return typeof v === 'object' || typeof v === 'function' ? '' : String(v)
}

class El {
  constructor(tag, site, props, kids) {
    this.$el = tag
    this.s = site
    if (props) this.p = props
    if (kids.length) this.k = kids.map(kid)
  }
}
class Call {
  constructor(site, key, kids) {
    this.$call = site
    if (key !== undefined) this.key = show(key)
    this.k = kids
  }
}
class Kids {
  constructor(id) { this.$kids = id }
}
class Traced {
  constructor(value, trace) { this.$v = value; this.keys = trace.keys; this.cites = trace.cites }
}

const kid = (v) => {
  if (v === null || v === undefined || typeof v === 'boolean' || typeof v === 'function') return null
  if (typeof v === 'string') return v === 'NaN' || v === 'undefined' ? '—' : v
  if (typeof v !== 'object') return show(v)
  if (Array.isArray(v)) return v.map(kid)
  if (v instanceof El || v instanceof Call || v instanceof Hole || v instanceof Kids) return v
  if (v instanceof Traced) return new Traced(kid(v.$v), v)
  if (v instanceof Date) return show(v)
  if (typeof v[iterator] === 'function') return Array.from(v, kid)
  return { $odd: true }
}

const count = () => {
  if (++made > MOST) throw new OverBudget('This draws too many elements')
}
G.$h = (site, tag, props, ...kids) => {
  count()
  return new El(tag, site, props, kids)
}
/** A component of the program: const Pair = ({ a }) => <Row>…</Row> */
G.$call = (site, tag, props, ...kids) => {
  count()
  const name = typeof tag === 'string' ? tag : 'Component'
  const f = typeof tag === 'string' ? (hasOwn(G.$, tag) ? G.$[tag] : undefined) : tag
  if (typeof f !== 'function') return new El(name, site, props, kids)
  const { key, ...given } = props ?? {}
  if (kids.length) given.children = kids.length === 1 ? kids[0] : kids
  // Every one of them keeps its own state.
  const outer = path
  const me = outer + name + (key === undefined ? '' : '#' + show(key))
  nth[me] = (nth[me] ?? 0) + 1
  path = me + (nth[me] > 1 ? ':' + nth[me] : '') + '.'
  try {
    return new Call(site, key, kid(f(given)))
  } finally {
    path = outer
  }
}
G.$kids = (id) => new Kids(id)
/** Worked out on its own: when it fails, or is not there yet, nothing around it does. */
G.$part = (f) => {
  const outer = trace
  trace = { keys: [], cites: [] }
  try {
    const value = f()
    return trace.keys.length || trace.cites.length ? new Traced(value, trace) : value
  } catch (e) {
    return holeOf(e)
  } finally {
    trace = outer
  }
}
G.$spread = (f) => {
  const value = G.$part(f)
  return value instanceof Hole ? { '...': value } : value instanceof Traced ? value.$v : value
}
G.$text = (first, ...more) => {
  if (!Array.isArray(first?.raw)) return show(first) + more.map(show).join('')
  let text = first[0]
  for (let i = 0; i < more.length; i++) text += show(more[i]) + first[i + 1]
  return text
}
G.$at = (mark, value) => { run.marks.add(mark); return value }
G.$bad = (message) => { throw new SyntaxError(message) }
G.$fixed = (name) => { throw new TypeError('"' + name + '" cannot be assigned to. State changes through the function next to it in useState; use let for anything else') }
G.$kind = (name) => (hasOwn(G.$, name) ? typeof G.$[name] : 'undefined')
G.$pass = (e) => { if (e instanceof Gone) throw e }

// --- State, data, time -----------------------------------------------------------------------------

const outsideOnly = (what) => { if (acting) throw new Error(what + ' belongs at the top of a script, not in a handler') }
const stable = (v) => {
  if (v === null || typeof v !== 'object') return stringify(v) ?? 'null'
  if (Array.isArray(v)) return '[' + v.map(stable).join() + ']'
  return '{' + Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => stringify(k) + ':' + stable(v[k])).join() + '}'
}

G.useState = (name, init) => {
  outsideOnly('useState')
  if (name === null) throw new Error('Write it as: const [value, setValue] = useState(initial)')
  const id = path + name
  const value = typeof init === 'function' ? init() : init
  const print = stringify(value) ?? 'undefined'
  run.state.add(id)
  let cell = cells.get(id)
  if (cell && cell.init === undefined) cell.init = print // brought back after a crash
  // A different initial value takes effect when an edit introduced it, or when it depends on data
  // that has just arrived. Otherwise what people chose stays.
  if (!cell || (cell.init !== print && (cell.version !== version || !cell.touched))) cells.set(id, (cell = { v: value, init: print, touched: false }))
  cell.version = version
  return [
    cell.v,
    (next) => {
      if (!acting) throw new Error('"' + name + '" can only be changed in an event handler')
      const now = cells.get(id)
      if (!now) return
      now.v = typeof next === 'function' ? next(now.v) : next
      now.touched = true
    },
  ]
}
G.useData = (site, source, params) => {
  outsideOnly('useData')
  const name = show(source)
  if (!sources.includes(name)) throw new Error('There is no data source called "' + name + '"')
  const clean = parse(stringify(params ?? {}) ?? '{}')
  const key = name + '?' + stable(clean)
  ;(run.keys[site] ??= new Set()).add(key)
  run.used.add(key)
  if (trace) trace.keys.push([site, key])
  const there = data.get(key)
  if (there === undefined) {
    if (!run.needs.some((n) => n[0] === key)) run.needs.push([key, name, clean])
    throw new Gone(PENDING)
  }
  if (there.error !== undefined) throw new Gone(new Hole('error', { data: there.error, told: 1 }))
  return there.value
}
G.useMemo = (f) => (typeof f === 'function' ? f() : f)
G.useCallback = (f) => f
G.useEffect = () => { run.notes.push(['ignored', 'useEffect does nothing here: compute values directly, change state in event handlers']) }
G.useTick = (seconds) => {
  outsideOnly('useTick')
  const every = Math.max(0.03, Number(seconds) || 1)
  run.ticks.add(every)
  return run.time.ticks[every] ?? 0
}
G.useTime = (name, running = true) => {
  outsideOnly('useTime')
  const id = path + (name ?? 'time')
  run.clocks[id] = Boolean(running)
  return run.time.clocks[id] ?? 0
}
/** Works out where connected things go. Only ids and sizes leave; what comes back is put next to everything else that is known. */
G.layout = (nodes, links, options) => {
  const { size, nodeWidth, nodeHeight, ...how } = options ?? {}
  const [w, h] = Array.isArray(size) ? size : [nodeWidth ?? size ?? 96, nodeHeight ?? size ?? 36]
  const id = (v) => String(typeof v === 'object' && v !== null ? (v.id ?? v.name) : v)
  const things = Array.from(nodes ?? [], (n, i) => (typeof n === 'object' && n !== null ? (n.id === undefined ? { ...n, id: n.name ?? i } : n) : { id: n }))
  let ties = Array.from(links ?? [], (l) => (Array.isArray(l) ? { source: l[0], target: l[1] } : l))
  if (!ties.length) ties = things.filter((n) => (n.parent ?? null) !== null).map((n) => ({ source: n.parent, target: n.id }))
  const asked = [
    things.map((n) => ({ id: id(n.id), width: Number(n.width ?? (n.r ? 2 * n.r : w)), height: Number(n.height ?? (n.r ? 2 * n.r : h)), round: n.r ? true : undefined })),
    ties.map((l) => ({ source: id(l.source ?? l.from), target: id(l.target ?? l.to), width: l.label ? 8 * show(l.label).length : undefined, height: l.label ? 18 : undefined })),
    how,
  ]
  const answer = host.layout(stringify(asked))
  if (answer === '') throw new Gone(PENDING)
  const { error, width, height, nodes: at, links: lines } = parse(answer)
  if (error !== undefined) throw new Error(error)
  return {
    width,
    height,
    nodes: things.map((n, i) => ({ ...n, width: asked[0][i].width, height: asked[0][i].height, ...at[i] })),
    links: ties.flatMap((l, i) => (lines[i] ? [{ ...l, ...lines[i] }] : [])),
  }
}
G.cite = (site, value, n) => {
  if (typeof value !== 'number' && typeof value !== 'string') throw new Error('cite() takes a number or a text, and the number of a page')
  const said = [site, Number(n), String(value)]
  if (run) run.cites.push(said)
  if (trace) trace.cites.push(said)
  return value
}
G.dispatch = (name, params) => {
  if (!acting) throw new Error('dispatch() can only be called in an event handler')
  if (passing) throw new Error('dispatch() does not work while a pointer only passes (onPointerEnter, onPointerLeave, onPointerMove). Call it in onClick, onDrag or onDragEnd')
  const action = show(name)
  if (!actions.includes(action)) throw new Error('There is no action called "' + action + '"')
  asked.push([action, parse(stringify(params ?? {}) ?? '{}')])
}

/** Data is shared by everything that reads it, so it stays as it came. Sorting gives a new list. */
const keep = (v, key) => {
  if (typeof v !== 'object' || v === null) return v
  if (Array.isArray(v)) {
    for (const x of v) if (typeof x === 'object') keep(x)
    hide(v, 'sort', (f) => [...v].sort(f))
    hide(v, 'reverse', () => [...v].reverse())
    if (key !== undefined) hide(v, 'toJSON', () => (writing ? { $data: key } : v)) // it is there already
  } else for (const k in v) if (typeof v[k] === 'object') keep(v[k])
  return freeze(v)
}

// --- Events ---------------------------------------------------------------------------------------------

// onChange={e => setX(e.target.value)} is a habit from the web. Handlers get the value itself, so make both work.
const nothing = () => {}
for (const C of [Number, String, Boolean]) {
  for (const name of ['target', 'currentTarget'])
    defineProperty(C.prototype, name, { get() { 'use strict'; const value = this.valueOf(); return { value, checked: value } }, enumerable: false, configurable: false })
  hide(C.prototype, 'preventDefault', nothing)
  hide(C.prototype, 'stopPropagation', nothing)
}
/** Where a pointer is, in the coordinates of the drawing. The names from the web say the same. */
class Pointer {
  constructor(at) { Object.assign(this, at) }
  get clientX() { return this.x }
  get clientY() { return this.y }
  get pageX() { return this.x }
  get pageY() { return this.y }
  get offsetX() { return this.x }
  get offsetY() { return this.y }
  get movementX() { return this.dx }
  get movementY() { return this.dy }
  get nativeEvent() { return this }
  get target() { return this.currentTarget }
  get currentTarget() {
    const { width, height, left, top } = this
    const box = { left, top, x: left, y: top, width, height, right: left + width, bottom: top + height }
    const element = { getBoundingClientRect: () => box, setPointerCapture: nothing, releasePointerCapture: nothing }
    element.ownerSVGElement = element
    return element
  }
  preventDefault() {}
  stopPropagation() {}
  persist() {}
}
const event = (n, text, passes) => {
  settle()
  asked = []
  passing = passes === 1
  let error
  acting = true
  try {
    handlers[n]?.(...parse(text).map((a) => (a?.$pointer ? new Pointer(a.$pointer) : a)))
  } catch (e) {
    const hole = holeOf(e)
    if (hole.$hole === 'error' && !hole.told) error = hole
  } finally {
    acting = false
  }
  return stringify({ asked, error })
}

// --- The rest of the language ----------------------------------------------------------------------------

// The same picture every time: drawing twice must not move anything. Where such a number may go is checked outside.
let seed = 1
const chance = Math.random
Math.random = () => {
  if (acting) return chance()
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

const written = (kind, value, locale, options) => host.format(kind, value, stringify([typeof locale === 'string' ? locale : null, options ?? null]))
for (const name of ['toFixed', 'toPrecision']) {
  const plain = Number.prototype[name]
  Number.prototype[name] = function (digits) { return Number.isFinite(Number(this)) ? plain.call(this, digits) : '—' }
}
Number.prototype.toLocaleString = function (locale, options) { return Number.isFinite(Number(this)) ? written('number', Number(this), locale, options) : '—' }
const when = (kind) => function (locale, options) { return Number.isNaN(this.getTime()) ? '—' : written(kind, this.getTime(), locale, options) }
Date.prototype.toLocaleDateString = when('date')
Date.prototype.toLocaleTimeString = when('time')
Date.prototype.toLocaleString = when('datetime')
G.Intl = {
  NumberFormat: class NumberFormat {
    constructor(locale, options) { this.format = (v) => Number(v).toLocaleString(locale, options) }
  },
  DateTimeFormat: class DateTimeFormat {
    constructor(locale, options) { this.format = (v) => new Date(v ?? Date.now()).toLocaleDateString(locale, options) }
  },
}

/** The order people expect, such as by pinyin. Asking outside for every pair is slow, so names from the data are ranked once. */
let ranks
const rank = () => {
  const names = new Set()
  const look = (v) => {
    if (typeof v === 'string') { if (v.length <= 60) names.add(v) }
    else if (typeof v === 'object' && v !== null) for (const k in v) look(v[k])
  }
  for (const { value } of data.values()) look(value)
  ranks = new Map()
  if (names.size > 30000) return
  const list = [...names]
  parse(host.order(stringify(list))).forEach((r, i) => ranks.set(list[i], r))
}
String.prototype.localeCompare = function (other, locale, options) {
  const a = String(this)
  const b = String(other)
  if (!options) {
    if (!ranks) rank()
    const x = ranks.get(a)
    const y = ranks.get(b)
    if (x !== undefined && y !== undefined) return x < y ? -1 : x > y ? 1 : 0
  }
  return host.compare(a, b, stringify([typeof locale === 'string' ? locale : null, options ?? null]))
}

G.structuredClone = (v) => (v === undefined ? v : parse(stringify(v)))
G.console = { log: nothing, info: nothing, warn: nothing, error: nothing, debug: nothing, table: nothing }

// --- Closing the doors --------------------------------------------------------------------------------------

// Code can only come in through the compiler. Text cannot become code.
for (const f of [() => {}, async () => {}, function* () {}, async function* () {}]) {
  const proto = Object.getPrototypeOf(f)
  defineProperty(proto, 'constructor', { value: undefined, configurable: false })
  freeze(proto)
}
const open = new Set(['undefined', 'NaN', 'Infinity', 'Object', 'Array', 'String', 'Number', 'Boolean', 'Math', 'JSON', 'Date', 'Map', 'Set', 'RegExp', 'Intl', 'Error', 'TypeError', 'RangeError', 'parseInt', 'parseFloat', 'isNaN', 'isFinite', 'structuredClone', 'console', 'useState', 'useData', 'useMemo', 'useCallback', 'useEffect', 'useTick', 'useTime', 'layout', 'dispatch', 'cite'])
for (const name of Object.getOwnPropertyNames(G)) {
  const value = G[name]
  if (!open.has(name) && name[0] !== '$') { delete G[name]; continue }
  // What one version of a program does to these must not change the next one.
  if (typeof value === 'function' && value.prototype) freeze(value.prototype)
  if (typeof value === 'function' || (typeof value === 'object' && value !== null)) freeze(value)
  if (name !== '$' && !['undefined', 'NaN', 'Infinity'].includes(name)) hide(G, name, value)
}
freeze(Object.getPrototypeOf(Object.getPrototypeOf([][iterator]())))
G.$ = Object.create(nobody)

return {
  begin,
  go,
  skip,
  event,
  clear() { jobs = [] },
  data(key, text) { data.set(key, { value: keep(parse(text), key) }); ranks = undefined },
  missing(key, error) { data.set(key, { error }) },
  drop(key) { data.delete(key); ranks = undefined },
  restore(text) {
    const state = parse(text)
    cells.clear()
    for (const id in state) cells.set(id, { v: state[id], touched: true, version })
  },
}
}`
