import { CHANGES, isText, type Numbers } from './emit.ts'
import { claims, DATA, type Flow, LIT, MATH, NUM, RANDOM, STAND_IN, STATE, WEB } from './origin.ts'
import { numbersIn } from './pages.ts'
import { bare, calls, constantOf, isFunction, jsxAttrs, jsxKids, jsxTag, keyOf, kidsOf, type Node } from './syntax.ts'

/**
 * Finds out which values can end up where: which requests are behind a number on screen,
 * whether something was calculated, and whether the model just wrote it down.
 *
 * It walks the program once, the way it will run, without values. Every variable, object and
 * list is a Place; whatever is put into it becomes an edge. What reaches a place on screen is
 * then everything that can be reached from it. Functions are followed anew for every call, so
 * a helper that formats two numbers does not mix them up.
 *
 * Which of two alternatives was used is only known when the program runs. The compiler has
 * numbered them (emit.ts), and an edge with such a number counts only if it was passed.
 */

interface Fn {
  node: Node
  env: Env
}

class Place {
  bits: number
  site: number | undefined
  readonly to: Edge[] = []
  fns: Fn[] | undefined
  /** Objects written as such: what is known about each property, and everything that is not known by name. */
  fields: Map<string, Place> | undefined
  rest: Place | undefined
  /** A list or an object of its own. What is changed in it changes nothing else. */
  own = false
  constructor(bits = 0, from: Place[] = []) {
    this.bits = bits
    for (const p of from) this.to.push({ to: p, mark: 0, bits: 0 })
  }
}

interface Edge {
  to: Place
  mark: number
  bits: number
  /** The constant it brings, when it is one. */
  constant?: unknown
}

class Env {
  private readonly vars = new Map<string, Place>()
  private readonly outer: Env | null
  constructor(outer: Env | null) {
    this.outer = outer
  }
  find(name: string): Place | undefined {
    return this.vars.get(name) ?? this.outer?.find(name)
  }
  own(name: string): Place | undefined {
    return this.vars.get(name)
  }
  set(name: string, p: Place) {
    this.vars.set(name, p)
  }
}

/** The dynamic parts of a document, in the order they are written. */
export interface Parts {
  statements: Node[]
  /** Something to show, by the id of the node it stands for. */
  shown: Iterable<{ id: string; node: Node }>
  /** An element with attributes to work out. `component` is one the program made itself. */
  elements: Iterable<{
    id: string
    type: string
    props: { name: string; node: Node }[]
    spreads: Node[]
    component?: Node
  }>
}

const MOST = 20_000

const QUIET = new Place()
const WORDS = new Place(LIT)
const NUMBER = new Place(LIT | NUM)
const CLOCK = new Place(DATA)
const COMPUTED = new Place(MATH)
const FIXED = new Set([QUIET, WORDS, NUMBER, CLOCK, COMPUTED])

/** Same value, only written or picked differently: the result is as good as what went in. */
const SAME = new Set(['round', 'floor', 'ceil', 'trunc', 'abs', 'min', 'max', 'fround'])
/** Methods that call a function for every item. */
const EACH = new Set([
  'map',
  'flatMap',
  'filter',
  'forEach',
  'find',
  'findLast',
  'findIndex',
  'findLastIndex',
  'some',
  'every',
])
/** Methods that give a new list, or one or more of the items. */
const COPIES = new Set([
  'filter',
  'slice',
  'concat',
  'flat',
  'toSorted',
  'toReversed',
  'toSpliced',
  'with',
  'keys',
  'values',
  'entries',
  'split',
])
/** Methods whose arguments say how, not what. */
const HOW = new Set([
  'toFixed',
  'toPrecision',
  'toLocaleString',
  'toLocaleDateString',
  'toLocaleTimeString',
  'toString',
  'slice',
  'substring',
  'at',
  'get',
  'has',
  'includes',
  'indexOf',
  'startsWith',
  'endsWith',
  'join',
  'flat',
  'padStart',
  'padEnd',
  'split',
  'charAt',
  'test',
  'match',
  'localeCompare',
  'delete',
  'pop',
  'shift',
  'trim',
  'getFullYear',
  'getMonth',
  'getDate',
])

/** By place on screen. A place that is not in it is one nothing is known about. */
export function flows(parts: Parts, numbers: Numbers, isStandard: (tag: string) => boolean): Map<string, Flow> {
  return new Analysis(numbers, isStandard).run(parts)
}

class Analysis {
  private readonly numbers: Numbers
  private readonly isStandard: (tag: string) => boolean
  private readonly top = new Env(null)
  /** What reaches each place on screen. */
  private readonly shown = new Map<string, Place>()
  /** Edges that lead to one alternative among several. */
  private readonly choices: { edge: Edge; others: () => Place[] }[] = []
  /** Components the current one stands in. */
  private path = ''
  /** What decides how often the current code runs. A counter counts these. */
  private control: Place[] = []
  private readonly active: { node: Node; params: Place[]; result: Place }[] = []
  private results: Place[] = []
  private work = 0

  constructor(numbers: Numbers, isStandard: (tag: string) => boolean) {
    this.numbers = numbers
    this.isStandard = isStandard
  }

  run(parts: Parts): Map<string, Flow> {
    this.block(parts.statements, this.top)
    for (const e of parts.elements) {
      if (e.component) {
        const props = this.record()
        for (const p of e.props) this.put(this.field(props, p.name), this.of(p.node, this.top))
        for (const s of e.spreads) this.put(props.rest!, this.of(s, this.top))
        this.component(e.type, this.numbers.sites.get(e.component)!, props, this.top)
        continue
      }
      for (const p of e.props) this.show(`${e.id}.${p.name}`, this.of(p.node, this.top))
      for (const s of e.spreads) this.show(`${e.id}.*`, this.of(s, this.top))
    }
    for (const { id, node } of parts.shown) this.show(id, this.of(node, this.top))
    if (this.work > MOST) return new Map() // half an answer would be wrong
    this.judge()
    return new Map([...this.shown].map(([key, place]) => [key, trace(place)]))
  }

  private show(key: string, place: Place) {
    const at = this.path + key
    const there = this.shown.get(at)
    this.shown.set(at, there ? new Place(0, [there, place]) : place)
  }

  /** A made-up number where data should have been is worse than one that stands on its own. */
  private judge() {
    const reach = new Map<Place, number>()
    const bitsOf = (p: Place): number => {
      const known = reach.get(p)
      if (known !== undefined) return known
      let bits = 0
      const seen = new Set([p])
      for (const x of seen) {
        bits |= x.bits | (x.site !== undefined && !x.bits ? WEB : 0)
        for (const e of x.to) seen.add(e.to)
      }
      reach.set(p, bits)
      return bits
    }
    for (const { edge, others } of this.choices) {
      const mine = bitsOf(edge.to)
      if (mine & NUM && !(mine & (DATA | WEB | STATE)) && others().some((o) => bitsOf(o) & (DATA | WEB)))
        edge.bits |= STAND_IN
    }
  }

  // --- Places ---------------------------------------------------------------------------

  private put(into: Place, from: Place, mark = 0): Edge {
    const edge = { to: from, mark, bits: 0 }
    if (!FIXED.has(into) && from !== QUIET && from !== into) into.to.push(edge)
    return edge
  }

  /** Something is changed inside a value. It may be a part of others, and they change with it. */
  private change(inside: Place, from: Place, seen = new Set<Place>()) {
    if (seen.has(inside) || inside.site !== undefined) return
    seen.add(inside)
    this.put(inside.rest ?? inside, from)
    if (!inside.own) for (const e of [...inside.to]) if (e.to !== from) this.change(e.to, from, seen)
  }

  private mix(places: Place[], bits = 0): Place {
    const all = places.filter((p) => p !== QUIET)
    return all.length === 1 && !bits ? all[0] : new Place(bits, all)
  }

  /** A list or object of its own with the same content. */
  private copy(of: Place): Place {
    const p = new Place(0, [of])
    p.own = true
    return p
  }

  private record(): Place {
    const p = new Place()
    p.own = true
    p.fields = new Map()
    p.rest = new Place()
    p.rest.own = true
    this.put(p, p.rest)
    return p
  }

  private field(of: Place, name: string | undefined): Place {
    if (!of.fields || name === undefined) return of
    let f = of.fields.get(name)
    if (!f) {
      f = new Place(0, [of.rest!])
      of.fields.set(name, f)
      of.to.push({ to: f, mark: 0, bits: 0 })
    }
    return f
  }

  /** One of several. Only what was used counts, where that can be told. */
  private choose(options: { node: Node | null; place: Place }[]): Place {
    const p = new Place()
    for (const o of options) {
      const mark = o.node ? this.numbers.marks.get(o.node) : undefined
      const edge = this.put(p, o.place, mark ?? 0)
      if (mark) this.choice(edge, o.node, () => options.filter((x) => x !== o).map((x) => x.place))
    }
    return p
  }

  private choice(edge: Edge, node: Node | null, others: () => Place[]) {
    edge.constant = constantOf(node)
    this.choices.push({ edge, others })
  }

  private functionsIn(p: Place): Fn[] {
    const out = new Set<Fn>()
    const seen = new Set([p])
    for (const x of seen) {
      for (const f of x.fns ?? []) out.add(f)
      if (seen.size < 500) for (const e of x.to) seen.add(e.to)
    }
    return [...out]
  }

  // --- Expressions ------------------------------------------------------------------------

  private of(n: Node | null | undefined, env: Env): Place {
    if (!n || ++this.work > MOST) return QUIET
    const c = constantOf(n)
    if (c !== undefined && (typeof c !== 'object' || c === null)) return claims(c) ? NUMBER : WORDS
    switch (n.type) {
      case 'ParenthesizedExpression':
      case 'ChainExpression':
        return this.of(n.expression, env)
      case 'Identifier':
        return n.name === 'undefined' ? QUIET : (env.find(n.name) ?? WORDS)
      case 'TemplateLiteral':
        return new Place(
          LIT,
          n.expressions.map((x: Node) => this.of(x, env)),
        )
      case 'ArrayExpression': {
        const p = new Place(
          0,
          n.elements.filter(Boolean).map((x: Node) => this.of(x.type === 'SpreadElement' ? x.argument : x, env)),
        )
        p.own = true
        return p
      }
      case 'ObjectExpression': {
        const p = this.record()
        for (const x of n.properties) {
          if (x.type === 'SpreadElement') this.put(p.rest!, this.of(x.argument, env))
          else
            this.put(
              this.field(p, keyOf(x.key, x.computed)) === p ? p.rest! : this.field(p, keyOf(x.key, x.computed)),
              this.of(x.value, env),
            )
        }
        return p
      }
      case 'MemberExpression': {
        const of = this.of(n.object, env)
        if (n.computed) this.of(n.property, env)
        const key = keyOf(n.property, n.computed)
        if (key === 'length' || key === 'size') return new Place(MATH, [of])
        return this.field(of, key)
      }
      case 'CallExpression':
        return this.call(n, env)
      case 'NewExpression': {
        const args = this.args(n.arguments, env)
        if (n.callee.type === 'Identifier' && n.callee.name === 'Date') return args.length ? this.mix(args) : CLOCK
        return this.copy(this.mix(args))
      }
      case 'ConditionalExpression':
        this.of(n.test, env)
        return this.choose([
          { node: n.consequent, place: this.of(n.consequent, env) },
          { node: n.alternate, place: this.of(n.alternate, env) },
        ])
      case 'LogicalExpression': {
        const left = this.of(n.left, env)
        const right = this.of(n.right, env)
        if (n.operator === '&&') return right
        return this.choose([
          { node: null, place: left },
          { node: n.right, place: right },
        ])
      }
      case 'BinaryExpression':
        return new Place(!isText(n) && /^([-+*/%]|\*\*)$/.test(n.operator) ? MATH : 0, [
          this.of(n.left, env),
          this.of(n.right, env),
        ])
      case 'UnaryExpression':
        return this.of(n.argument, env)
      case 'AssignmentExpression':
        return this.assign(n, env)
      case 'UpdateExpression':
        this.store(n.argument, this.mix([COMPUTED, ...this.control]), env)
        return this.of(n.argument, env)
      case 'SequenceExpression':
        return n.expressions.map((x: Node) => this.of(x, env)).at(-1)
      case 'ArrowFunctionExpression':
      case 'FunctionExpression':
        return this.function(n, env)
      case 'JSXElement':
      case 'JSXFragment':
        this.element(n, env)
        return QUIET
      default:
        return this.mix(kidsOf(n).map((k) => this.of(k, env)))
    }
  }

  private function(node: Node, env: Env): Place {
    const p = new Place()
    p.fns = [{ node, env }]
    return p
  }

  private args(list: Node[], env: Env): Place[] {
    return list.map((a) => this.of(a.type === 'SpreadElement' ? a.argument : a, env))
  }

  private call(n: Node, env: Env): Place {
    const f = bare(n.callee)
    const name = calls(n)
    if (name !== undefined && !env.find(name)) {
      const site = this.numbers.sites.get(n)
      switch (name) {
        case 'useData': {
          this.args(n.arguments, env)
          const p = new Place(DATA)
          p.site = site
          p.own = true
          return p
        }
        case 'cite': {
          this.args(n.arguments, env)
          const p = new Place()
          p.site = site
          return p
        }
        case 'useState':
        case 'useTick':
        case 'useTime':
          this.args(n.arguments, env)
          return new Place(STATE)
        case 'useMemo':
          return this.invoke(this.functionsIn(this.of(n.arguments[0], env)), [])
        case 'dispatch':
        case 'useEffect':
          return QUIET
        case 'structuredClone':
          return this.copy(this.of(n.arguments[0], env))
        case 'layout':
          return this.copy(this.mix(this.args(n.arguments.slice(0, 2), env)))
        default:
          return this.mix(this.args(n.arguments, env)) // Number(x), String(x), useCallback(f), …
      }
    }
    if (f.type === 'MemberExpression') return this.method(n, f, env)
    const args = this.args(n.arguments, env)
    const fns = isFunction(f) ? [{ node: f, env }] : this.functionsIn(this.of(f, env))
    return fns.length ? this.invoke(fns, args) : this.mix([...args, this.of(f, env)])
  }

  private method(n: Node, f: Node, env: Env): Place {
    const name = keyOf(f.property, f.computed)
    const space = f.object.type === 'Identifier' && !env.find(f.object.name) ? f.object.name : undefined
    if (space !== undefined) {
      const args = this.args(n.arguments, env)
      const [first = QUIET] = args
      if (space === 'Math')
        return name === 'random' ? new Place(RANDOM) : SAME.has(name!) ? this.mix(args) : new Place(MATH, args)
      if (space === 'Date') return CLOCK
      if (space === 'Object' && name === 'assign') {
        this.change(first, this.mix(args.slice(1)))
        return first
      }
      if (space === 'Object' && name === 'groupBy') this.each(args[1], first)
      if (space === 'Array' && name === 'from' && args[1]) {
        const items = n.arguments[0].type === 'ObjectExpression' ? QUIET : first
        return this.copy(this.each(args[1], items))
      }
      return this.copy(this.mix(args))
    }

    const on = this.of(f.object, env)
    // An object may hold functions: format.money(x), or format[kind](x).
    const held = this.functionsIn(on.fields && name !== undefined ? this.field(on, name) : f.computed ? on : QUIET)
    if (held.length) return this.invoke(held, this.args(n.arguments, env))
    if (name === undefined) return this.mix([on, ...this.args(n.arguments, env)])

    if (name === 'reduce' || name === 'reduceRight') {
      const [step, start] = this.args(n.arguments, env)
      const total = new Place(0, start ? [start] : [])
      this.put(
        total,
        this.within(on, () => this.invoke(this.functionsIn(step ?? QUIET), [total, on, WORDS, on])),
      )
      return new Place(0, [total, on]) // counting rows is about the rows, whatever is added for each
    }
    if (EACH.has(name)) {
      const result = this.each(this.of(n.arguments[0], env), on)
      if (name === 'map' || name === 'flatMap') return this.copy(result)
      return name === 'filter' ? this.copy(on) : name === 'forEach' ? QUIET : name.startsWith('findI') ? WORDS : on
    }
    const args = this.args(n.arguments, env)
    if (CHANGES.has(name)) {
      const added =
        name === 'splice' ? args.slice(2) : name === 'sort' || name === 'reverse' || name === 'delete' ? [] : args
      if (added.length) this.change(on, this.mix(added))
      return on
    }
    if (COPIES.has(name)) return this.copy(name === 'concat' ? this.mix([on, ...args]) : on)
    if (HOW.has(name)) return on
    const given = args.flatMap((a) => this.functionsIn(a))
    return this.mix([on, ...args, ...(given.length ? [this.invoke(given, [on, on])] : [])])
  }

  /** A function called for every item of a list. */
  private each(f: Place, items: Place): Place {
    return this.within(items, () => this.invoke(this.functionsIn(f), [items, WORDS, items]))
  }

  private within<T>(what: Place, run: () => T): T {
    this.control.push(what)
    try {
      return run()
    } finally {
      this.control.pop()
    }
  }

  private invoke(fns: Fn[], args: Place[]): Place {
    return this.mix(fns.map((f) => this.follow(f, args)))
  }

  private follow(f: Fn, args: Place[]): Place {
    const again = this.active.findLast((a) => a.node === f.node)
    if (again && this.active.filter((a) => a.node === f.node).length > 1) {
      // A function that calls itself: what comes in now joins what came in before.
      again.params.forEach((p, i) => args[i] && this.put(p, args[i]))
      return again.result
    }
    if (this.active.length > 40 || this.work > MOST) return this.mix(args)
    const env = new Env(f.env)
    const result = new Place()
    if (f.node.type === 'FunctionExpression' && f.node.id) env.set(f.node.id.name, this.function(f.node, f.env))
    const params = f.node.params.map((p: Node, i: number) => {
      const given = p.type === 'RestElement' ? this.copy(this.mix(args.slice(i))) : (args[i] ?? QUIET)
      // Kept as it is, so that what is known about its properties stays known.
      const place = FIXED.has(given) ? new Place(0, [given]) : given
      this.bind(p.type === 'RestElement' ? p.argument : p, place, env)
      return place
    })
    this.active.push({ node: f.node, params, result })
    const outer = this.results
    this.results = [result]
    try {
      if (f.node.body.type === 'BlockStatement') this.block(f.node.body.body, env)
      else this.put(result, this.of(f.node.body, env))
    } finally {
      this.results = outer
      this.active.pop()
    }
    return result
  }

  // --- Names ---------------------------------------------------------------------------------

  private bind(pattern: Node, value: Place, env: Env, fresh = false): void {
    switch (pattern.type) {
      case 'Identifier': {
        const there = env.own(pattern.name)
        if (there) this.put(there, value)
        else env.set(pattern.name, fresh || FIXED.has(value) ? new Place(0, [value]) : value)
        return
      }
      case 'AssignmentPattern':
        return this.bind(
          pattern.left,
          this.choose([
            { node: null, place: value },
            { node: pattern.right, place: this.of(pattern.right, env) },
          ]),
          env,
          fresh,
        )
      case 'ArrayPattern':
        for (const p of pattern.elements) if (p) this.bind(p.type === 'RestElement' ? p.argument : p, value, env, fresh)
        return
      case 'ObjectPattern':
        for (const p of pattern.properties) {
          if (p.type === 'RestElement') this.bind(p.argument, this.copy(value), env, fresh)
          else this.bind(p.value, this.field(value, keyOf(p.key, p.computed)), env, fresh)
        }
        return
      default:
        this.store(pattern, value, env)
    }
  }

  private store(target: Node, value: Place, env: Env, mark = 0, node: Node | null = null) {
    const t = bare(target)
    if (t.type === 'Identifier') {
      let there = env.find(t.name)
      if (!there) this.top.set(t.name, (there = new Place()))
      const edge = this.put(there, value, mark)
      if (mark) this.choice(edge, node, () => there.to.filter((e) => e !== edge).map((e) => e.to))
    } else if (t.type === 'MemberExpression') {
      const on = this.of(t.object, env)
      const key = keyOf(t.property, t.computed)
      if (on.fields && key !== undefined) this.put(this.field(on, key), value, mark)
      else {
        this.change(on, value)
        // count[row.kind] = 1: the names come from the rows.
        if (t.computed) this.change(on, this.of(t.property, env))
      }
    } else if (t.type.endsWith('Pattern')) this.bindAll(t, value, env)
  }

  /** [a, b] = [b, a] */
  private bindAll(pattern: Node, value: Place, env: Env) {
    for (const p of pattern.type === 'ArrayPattern' ? pattern.elements : pattern.properties) {
      if (!p) continue
      const into = p.type === 'Property' ? p.value : p.type === 'RestElement' ? p.argument : p
      this.store(
        into.type === 'AssignmentPattern' ? into.left : into,
        p.type === 'Property' ? this.field(value, keyOf(p.key, p.computed)) : value,
        env,
      )
    }
  }

  private assign(n: Node, env: Env): Place {
    const value = this.of(n.right, env)
    const op = n.operator
    if (op === '=') this.store(n.left, value, env, this.numbers.marks.get(n.right) ?? 0, n.right)
    else if (/^(\|\||&&|\?\?)=$/.test(op)) this.store(n.left, value, env)
    else {
      const counts = constantOf(n.right) !== undefined
      this.store(n.left, new Place(isText(n.right) ? 0 : MATH, [value, ...(counts ? this.control : [])]), env)
    }
    return value
  }

  // --- Statements --------------------------------------------------------------------------------

  private block(body: Node[], env: Env) {
    for (const s of body) if (s.type === 'FunctionDeclaration') this.bind(s.id, this.function(s, env), env)
    for (const s of body) this.exec(s, env)
  }

  private exec(s: Node | null | undefined, env: Env): void {
    if (!s || ++this.work > MOST) return
    switch (s.type) {
      case 'FunctionDeclaration':
      case 'EmptyStatement':
        return
      case 'VariableDeclaration':
        for (const d of s.declarations) {
          if (d.init) this.bind(d.id, this.of(d.init, env), env, s.kind !== 'const')
          else if (d.id.type === 'Identifier' && !env.own(d.id.name)) env.set(d.id.name, new Place())
        }
        return
      case 'ExpressionStatement':
        this.of(s.expression, env)
        return
      case 'ReturnStatement': {
        const result = this.results[0]
        if (!result || !s.argument) return
        const mark = this.numbers.marks.get(s.argument) ?? 0
        const edge = this.put(result, this.of(s.argument, env), mark)
        if (mark) this.choice(edge, s.argument, () => result.to.filter((e) => e !== edge).map((e) => e.to))
        return
      }
      case 'BlockStatement':
        return this.block(s.body, new Env(env))
      case 'IfStatement':
        return this.within(this.of(s.test, env), () => {
          this.exec(s.consequent, env)
          this.exec(s.alternate, env)
        })
      case 'ForOfStatement':
      case 'ForInStatement': {
        const inner = new Env(env)
        const items = this.of(s.right, env)
        if (s.left.type === 'VariableDeclaration') this.bind(s.left.declarations[0].id, items, inner)
        else this.store(s.left, items, env)
        return this.within(items, () => this.exec(s.body, inner))
      }
      case 'ForStatement': {
        const inner = new Env(env)
        if (s.init?.type === 'VariableDeclaration') this.exec(s.init, inner)
        else this.of(s.init, inner)
        return this.within(this.of(s.test, inner), () => {
          this.exec(s.body, inner)
          this.of(s.update, inner)
        })
      }
      case 'WhileStatement':
      case 'DoWhileStatement':
        return this.within(this.of(s.test, env), () => this.exec(s.body, env))
      case 'SwitchStatement': {
        const inner = new Env(env)
        return this.within(this.of(s.discriminant, env), () =>
          this.block(
            s.cases.flatMap((c: Node) => c.consequent),
            inner,
          ),
        )
      }
      case 'TryStatement':
        this.exec(s.block, env)
        this.exec(s.handler?.body, new Env(env))
        return this.exec(s.finalizer, env)
      case 'LabeledStatement':
        return this.exec(s.body, env)
      default:
        for (const k of kidsOf(s)) this.of(k, env)
    }
  }

  // --- Elements --------------------------------------------------------------------------------------

  private element(n: Node, env: Env) {
    const id = this.numbers.sites.get(n)
    if (id === undefined) return
    const tag = jsxTag(n)
    const kids = jsxKids(n).map((k) => (typeof k === 'string' ? WORDS : this.of(k, env)))
    if (/^[A-Z]/.test(tag) && tag !== 'Fragment' && !this.isStandard(tag)) {
      const props = this.record()
      for (const a of jsxAttrs(n)) {
        if ('spread' in a) this.put(props.rest!, this.of(a.spread, env))
        else this.put(this.field(props, a.name), 'expr' in a ? this.of(a.expr, env) : claims(a.value) ? NUMBER : WORDS)
      }
      this.put(this.field(props, 'children'), this.mix(kids))
      this.component(tag, id, props, env)
      return
    }
    for (const a of jsxAttrs(n)) {
      if ('spread' in a) this.show(`${id}.*`, this.of(a.spread, env))
      else if ('expr' in a) this.show(`${id}.${a.name}`, this.of(a.expr, env))
      else this.show(`${id}.${a.name}`, claims(a.value) ? NUMBER : WORDS)
    }
    kids.forEach((k, i) => this.show(`${id}.${i}`, k))
  }

  /** What a component of the program draws is about what it was given here, not about what others gave it. */
  private component(tag: string, id: number, props: Place, env: Env) {
    const outer = this.path
    this.path = `${outer}${id}>`
    const result = this.invoke(this.functionsIn(env.find(tag) ?? QUIET), [props])
    this.show('', result)
    this.path = outer
  }
}

/** Everything that can be reached from a place, grouped by the marks on the way there. */
function trace(from: Place): Flow {
  const found = new Map<string, { bits: number; sites: Set<number>; marks: number[]; numbers?: number[] }>()
  const visited = new Map<string, Set<Place>>()
  const todo: { place: Place; marks: number[]; bits: number; numbers?: number[]; changed: boolean }[] = [
    { place: from, marks: [], bits: 0, changed: false },
  ]
  let steps = 0
  for (let next = todo.pop(); next; next = todo.pop()) {
    const { place, bits, numbers } = next
    const marks = ++steps > 4000 ? [] : next.marks // too many ways to tell apart: count everything
    const key = marks.join()
    let entry = found.get(key)
    if (!entry) found.set(key, (entry = { bits: 0, sites: new Set(), marks, numbers }))
    entry.bits |= bits | place.bits
    if (place.site !== undefined) entry.sites.add(place.site)
    let been = visited.get(key)
    if (!been) visited.set(key, (been = new Set()))
    if (been.has(place)) continue
    been.add(place)
    const changed = next.changed || Boolean(place.bits & MATH)
    // The last one in is the next one out: in reverse, sources come out in the order they are written.
    for (const e of place.to.toReversed())
      todo.push({
        place: e.to,
        marks: !e.mark || marks.includes(e.mark) ? marks : [...marks, e.mark].sort((a, b) => a - b),
        bits: e.bits,
        numbers: e.bits & STAND_IN && !changed ? [...numbersIn(JSON.stringify(e.constant) ?? '')] : undefined,
        changed,
      })
  }
  return [...found.values()]
    .filter((e) => e.bits || e.sites.size)
    .map((e) =>
      e.numbers?.length
        ? [e.bits, [...e.sites], e.marks, e.numbers]
        : e.marks.length
          ? [e.bits, [...e.sites], e.marks]
          : e.sites.size
            ? [e.bits, [...e.sites]]
            : [e.bits],
    )
}
