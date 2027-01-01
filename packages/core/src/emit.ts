import type { Catalog } from './catalog.ts'
import { SVG } from './svg.ts'
import {
  bare,
  calls,
  constantOf,
  declaredNames,
  isFunction,
  isJsx,
  jsxAttrs,
  jsxKids,
  jsxTag,
  kidsOf,
  madeUp,
  type Node,
  namesIn,
  refuseDeep,
  SyntaxProblem,
  varsIn,
} from './syntax.ts'
import { PROSE } from './tags.ts'
import type { Statement } from './types.ts'

/**
 * Turns what the model wrote into the JavaScript that runs in the sandbox (prelude.ts).
 * It stays the same program, with a few changes that make it fit for a document that is
 * still being written and for data that is still on its way:
 *
 *   total                    $.total              names at the top belong to $, so that one that
 *                                                 is not there yet can say so
 *   rows[0].gdp              $.rows?.[0]?.gdp     a missing row shows a dash instead of an error
 *   `${gdp} 亿元`             $text`${gdp} 亿元`    the same inside a text
 *   <Stat value={r.gdp} />   $h(7, "Stat", …)     elements are plain values
 *   useData('Orders')        useData(3, 'Orders') calls get a number, for telling where a value is from
 *   a ?? 500                 a ?? $at(4, 500)     and so does the use of a made-up number
 */

/** Names that get a clear refusal. This is a courtesy, not the wall: nothing of the kind exists in the sandbox. */
const FORBIDDEN = new Set([
  'window',
  'document',
  'globalThis',
  'fetch',
  'XMLHttpRequest',
  'WebSocket',
  'EventSource',
  'Worker',
  'SharedWorker',
  'importScripts',
  'postMessage',
  'eval',
  'Function',
  'Reflect',
  'Proxy',
  'Symbol',
  'require',
  'arguments',
  'localStorage',
  'sessionStorage',
  'indexedDB',
  'setTimeout',
  'setInterval',
  'requestAnimationFrame',
  'queueMicrotask',
])

/** What programs find in the sandbox. Every other name is one of their own. */
const GLOBALS = new Set([
  'undefined',
  'NaN',
  'Infinity',
  'Object',
  'Array',
  'String',
  'Number',
  'Boolean',
  'Math',
  'JSON',
  'Date',
  'Map',
  'Set',
  'RegExp',
  'Intl',
  'Error',
  'TypeError',
  'RangeError',
  'parseInt',
  'parseFloat',
  'isNaN',
  'isFinite',
  'structuredClone',
  'console',
  'useState',
  'useData',
  'useMemo',
  'useCallback',
  'useEffect',
  'useTick',
  'useTime',
  'layout',
  'dispatch',
  'cite',
])

const REFUSED: Record<string, string> = {
  ThisExpression: '"this"',
  Super: '"super"',
  ClassDeclaration: 'A class',
  ClassExpression: 'A class',
  AwaitExpression: '"await"',
  YieldExpression: '"yield"',
  ImportDeclaration: '"import"',
  ImportExpression: 'import()',
  MetaProperty: 'import.meta',
  ExportNamedDeclaration: '"export"',
  ExportDefaultDeclaration: '"export"',
  ExportAllDeclaration: '"export"',
  TaggedTemplateExpression: 'A tagged template',
  WithStatement: '"with"',
  DebuggerStatement: '"debugger"',
}

/** Their results are always there, so nothing needs to be careful about them. */
const SURE = new Set([
  'map',
  'filter',
  'slice',
  'concat',
  'flat',
  'flatMap',
  'sort',
  'toSorted',
  'reverse',
  'toReversed',
  'split',
  'join',
  'trim',
  'keys',
  'values',
  'entries',
  'toFixed',
  'toLocaleString',
  'toString',
  'toUpperCase',
  'toLowerCase',
  'padStart',
  'padEnd',
  'replace',
  'replaceAll',
  'repeat',
  'from',
  'fromEntries',
  'groupBy',
  'stringify',
])
/** These change what they are called on. */
export const CHANGES = new Set([
  'push',
  'pop',
  'shift',
  'unshift',
  'splice',
  'sort',
  'reverse',
  'fill',
  'copyWithin',
  'set',
  'add',
  'delete',
  'clear',
])

function refuse(what: string, node: Node): never {
  throw new SyntaxProblem(`${what} is not available here`, node.start, true)
}

class Scope {
  readonly names: Set<string>
  readonly outer: Scope | null
  constructor(outer: Scope | null, names: string[]) {
    this.outer = outer
    this.names = new Set(names)
    for (const name of names)
      if (name.startsWith('$'))
        throw new SyntaxProblem(`Names that start with $ are not available here (${name})`, 0, true)
  }
  has(name: string): boolean {
    return this.names.has(name) || (this.outer?.has(name) ?? false)
  }
}
type In = Scope | null

/** Numbers the compiler gives out, so that what happens in the sandbox can be told from outside. */
export interface Numbers {
  /** Elements, and calls of useData and cite. */
  sites: WeakMap<Node, number>
  /** Alternatives that say when they are used. */
  marks: WeakMap<Node, number>
}

export class Emitter {
  readonly numbers: Numbers = { sites: new WeakMap(), marks: new WeakMap() }
  /** Names at the top, and whether they may be assigned to. */
  readonly declared = new Map<string, 'const' | 'let'>()
  private readonly catalog: Catalog
  private src = ''
  private count = 0
  /** The variable a useState or useTime call is stored in. State is kept under that name. */
  private readonly hints = new WeakMap<Node, string>()
  /** Top names a statement changes, apart from those it declares. */
  private touched = new Set<string>()
  /** Returns that give a constant while others give something else. */
  private readonly exits = new WeakSet<Node>()

  constructor(catalog: Catalog) {
    this.catalog = catalog
  }

  expression(src: string, node: Node): string {
    refuseDeep(node)
    this.src = src
    const js = this.gen(node, null)
    return node.type === 'ObjectExpression' ? `(${js})` : js
  }

  statement(src: string, node: Node): Statement {
    refuseDeep(node)
    this.src = src
    this.touched = new Set()
    const names = [...declaredNames(node), ...(node.type === 'FunctionDeclaration' ? [] : varsIn(node))].filter(
      (n, i, all) => all.indexOf(n) === i,
    )
    new Scope(null, names) // refuses the ones that are ours
    for (const name of names)
      this.declared.set(name, node.type === 'VariableDeclaration' && node.kind === 'const' ? 'const' : 'let')
    if (node.type === 'FunctionDeclaration')
      return { js: `$.${node.id.name} = ${this.gen(node, null)}`, names, first: true }
    const js = this.gen(node, null)
    const touches = [...this.touched].filter((n) => !names.includes(n))
    return { js, names, ...(touches.length ? { touches } : {}) }
  }

  /** An element of the document that is a component the program made itself. */
  component(id: string, tag: string, props: string[], node: Node, kids: boolean): string {
    return `$call(${this.number(node)}, ${JSON.stringify(tag)}, ${record(props)}${kids ? `, $kids(${JSON.stringify(id)})` : ''})`
  }

  private number(node: Node, as: WeakMap<Node, number> = this.numbers.sites): number {
    let n = as.get(node)
    if (n === undefined) as.set(node, (n = ++this.count))
    return n
  }

  // --- Expressions -------------------------------------------------------------------------

  private gen(n: Node, s: In): string {
    if (n.type in REFUSED) refuse(REFUSED[n.type], n)
    switch (n.type) {
      case 'Identifier':
        return this.name(n, s)
      case 'Literal':
        if (typeof n.value === 'bigint') refuse('BigInt', n)
        return n.source ?? this.src.slice(n.start, n.end)
      case 'TemplateElement':
        return n.source ?? this.src.slice(n.start, n.end)
      case 'TemplateLiteral':
        return (n.expressions.length ? '$text' : '') + this.stitch(n, s)
      case 'MemberExpression':
        return this.member(n, s, false)
      case 'CallExpression':
        return this.call(n, s)
      case 'NewExpression':
        return this.stitch(n, s, (k) => (k === n.callee ? this.target(k, s) : this.gen(k, s)))
      case 'BinaryExpression':
        if (n.left.type === 'PrivateIdentifier') refuse('A class member', n)
        return isText(n) ? `$text(${this.pieces(n, s).join(', ')})` : this.stitch(n, s)
      case 'UnaryExpression':
        if (n.operator === 'typeof' && n.argument.type === 'Identifier' && !this.isKnown(n.argument.name, s))
          return `$kind(${JSON.stringify(n.argument.name)})`
        return this.stitch(n, s, (k) => (n.operator === 'delete' ? this.target(k, s) : this.gen(k, s)))
      case 'ConditionalExpression': {
        const marked = [n.consequent, n.alternate].every((x) => !isQuiet(x)) && differ(n.consequent, n.alternate)
        return this.stitch(n, s, (k) => (k === n.test || !marked ? this.gen(k, s) : this.marked(k, s)))
      }
      case 'LogicalExpression':
        return this.stitch(n, s, (k) =>
          k === n.right && n.operator !== '&&' && !isQuiet(k) ? this.marked(k, s) : this.gen(k, s),
        )
      case 'AssignmentExpression':
        return this.assign(n, s)
      case 'UpdateExpression':
        this.touch(n.argument, s)
        return this.isFixed(n.argument, s)
          ? `$fixed(${JSON.stringify(n.argument.name)})`
          : this.stitch(n, s, (k) => this.target(k, s))
      case 'Property':
        if (n.kind !== 'init') refuse('A getter or setter', n)
        return n.shorthand ? this.shorthand(n.value, this.gen(n.value, s)) : this.stitch(n, s)
      case 'AssignmentPattern':
        return this.pattern(n, s)
      case 'JSXElement':
      case 'JSXFragment':
        return this.jsx(n, s)
      case 'JSXEmptyExpression':
        return 'null'
      case 'ArrowFunctionExpression':
      case 'FunctionExpression':
      case 'FunctionDeclaration':
        return this.func(n, s)
      default:
        return this.statementOr(n, s)
    }
  }

  /** The source of this node, with the parts below it replaced by what they become. */
  private stitch(n: Node, s: In, each: (kid: Node) => string = (k) => this.gen(k, s)): string {
    let out = ''
    let at = n.start
    for (const kid of kidsOf(n)) {
      out += this.src.slice(at, kid.start) + each(kid)
      at = kid.end
    }
    return out + this.src.slice(at, n.end)
  }

  private isKnown(name: string, s: In): boolean {
    return (s?.has(name) ?? false) || this.declared.has(name) || GLOBALS.has(name)
  }

  private name(n: Node, s: In): string {
    if (s?.has(n.name)) return n.name
    if (!this.declared.has(n.name)) {
      if (GLOBALS.has(n.name)) return n.name
      if (FORBIDDEN.has(n.name)) refuse(`"${n.name}"`, n)
      if (n.name.startsWith('$')) refuse(`A name that starts with $ (${n.name})`, n)
    }
    return `$.${n.name}`
  }

  private shorthand(value: Node, text: string): string {
    const name = (value.type === 'AssignmentPattern' ? value.left : value).name
    return text === this.src.slice(value.start, value.end) ? text : `${name}: ${text}`
  }

  /** Mark that this alternative was the one that was used. */
  private marked(n: Node, s: In): string {
    return `$at(${this.number(n, this.numbers.marks)}, ${this.gen(n, s)})`
  }

  private member(n: Node, s: In, asTarget: boolean): string {
    if (n.property.type === 'PrivateIdentifier') refuse('A class member', n)
    const object = asTarget ? this.target(n.object, s) : this.gen(n.object, s)
    const key = n.computed ? this.gen(n.property, s) : n.property.name
    const gap = this.src.slice(n.object.end, n.property.start)
    const end = this.src.slice(n.property.end, n.end)
    if (asTarget || n.optional || gap.includes('/') || this.isSure(n.object, s)) return object + gap + key + end
    const at = gap.indexOf(n.computed ? '[' : '.')
    return `${object}${gap.slice(0, at)}?.${gap.slice(n.computed ? at : at + 1)}${key}${end}`
  }

  /** Can this be null or undefined? Being wrong costs a few characters, not more. */
  private isSure(n: Node, s: In): boolean {
    switch (n.type) {
      case 'Literal':
        return n.value !== null || Boolean(n.regex)
      case 'TemplateLiteral':
      case 'ArrayExpression':
      case 'ObjectExpression':
      case 'NewExpression':
      case 'ArrowFunctionExpression':
      case 'FunctionExpression':
        return true
      case 'BinaryExpression':
        return true
      case 'ParenthesizedExpression':
        return n.expression.type !== 'CallExpression' && this.isSure(n.expression, s)
      case 'Identifier':
        return GLOBALS.has(n.name) && n.name !== 'undefined' && !s?.has(n.name) && !this.declared.has(n.name)
      case 'CallExpression': {
        const f = n.callee
        if (f.type === 'MemberExpression') return !f.computed && SURE.has(f.property.name)
        return f.type === 'Identifier' && ['String', 'Number', 'cite'].includes(f.name)
      }
      default:
        return false
    }
  }

  private call(n: Node, s: In): string {
    const f = n.callee
    if (f.type === 'MemberExpression' && !f.computed && CHANGES.has(f.property.name)) this.touch(f.object, s)
    if (
      f.type === 'MemberExpression' &&
      f.object.type === 'Identifier' &&
      f.object.name === 'Object' &&
      f.property.name === 'assign' &&
      n.arguments[0]
    )
      this.touch(n.arguments[0], s)
    if (f.type === 'Identifier' && !s?.has(f.name) && !this.declared.has(f.name)) {
      const extra =
        f.name === 'useState' || f.name === 'useTime'
          ? JSON.stringify(this.hints.get(n) ?? null)
          : f.name === 'useData' || f.name === 'cite'
            ? String(this.number(n))
            : undefined
      if (extra !== undefined)
        return `${f.name}(${[extra, ...n.arguments.map((a: Node) => this.gen(a, s))].join(', ')})`
    }
    return this.stitch(n, s)
  }

  /** `a + '亿'` puts a dash where a is missing, like a template does. */
  private pieces(n: Node, s: In): string[] {
    const left = n.left.type === 'BinaryExpression' && isText(n.left) ? this.pieces(n.left, s) : [this.gen(n.left, s)]
    return [...left, this.gen(n.right, s)]
  }

  // --- Names and places that get a value -----------------------------------------------------

  private touch(n: Node, s: In) {
    let root = bare(n)
    while (root.type === 'MemberExpression') root = bare(root.object)
    if (root.type !== 'Identifier' || s?.has(root.name)) return
    if (this.declared.has(root.name) || !GLOBALS.has(root.name)) this.touched.add(root.name)
  }

  /** What is assigned to. Nothing optional may stand there. */
  private target(n: Node, s: In): string {
    if (n.type === 'MemberExpression') return this.member(n, s, true)
    if (n.type === 'ParenthesizedExpression' || n.type === 'ChainExpression')
      return this.stitch(n, s, (k) => this.target(k, s))
    return this.gen(n, s)
  }

  private isFixed(n: Node, s: In): boolean {
    return (
      n.type === 'Identifier' &&
      !s?.has(n.name) &&
      (this.declared.has(n.name) ? this.declared.get(n.name) === 'const' : GLOBALS.has(n.name))
    )
  }

  private assign(n: Node, s: In): string {
    this.touch(n.left, s)
    if (this.isFixed(n.left, s)) return `$fixed(${JSON.stringify(n.left.name)})`
    return this.stitch(n, s, (k) => {
      if (k === n.left)
        return k.type === 'Identifier' || k.type === 'MemberExpression' ? this.target(k, s) : this.pattern(k, s)
      return n.operator === '=' && madeUp(k) ? this.marked(k, s) : this.gen(k, s)
    })
  }

  private pattern(n: Node, s: In): string {
    switch (n.type) {
      case 'Identifier':
        return s?.has(n.name) ? n.name : `$.${n.name}`
      case 'MemberExpression':
        this.touch(n, s)
        return this.member(n, s, true)
      case 'AssignmentPattern':
        return this.stitch(n, s, (k) =>
          k === n.left ? this.pattern(k, s) : madeUp(k) ? this.marked(k, s) : this.gen(k, s),
        )
      case 'Property':
        if (n.shorthand) return this.shorthand(n.value, this.pattern(n.value, s))
        return this.stitch(n, s, (k) => (k === n.value ? this.pattern(k, s) : this.gen(k, s)))
      default:
        return this.stitch(n, s, (k) => this.pattern(k, s)) // lists, objects, ...rest
    }
  }

  // --- Functions and statements ----------------------------------------------------------------

  private func(n: Node, s: In): string {
    if (n.async) refuse('async', n)
    if (n.generator) refuse('A generator', n)
    const params: Node[] = n.params
    const inner = new Scope(s, [
      ...(n.id ? [n.id.name] : []),
      ...params.flatMap((p) => namesIn(p)),
      ...(n.body.type === 'BlockStatement' ? varsIn(n.body) : []),
    ])
    // With more than one way out, a constant is one alternative among others.
    const exits = n.body.type === 'BlockStatement' ? returnsIn(n.body) : []
    if (exits.length > 1) for (const r of exits) if (r.argument && madeUp(r.argument)) this.exits.add(r)
    return this.stitch(n, s, (k) => (params.includes(k) ? this.pattern(k, inner) : this.gen(k, inner)))
  }

  private statementOr(n: Node, s: In): string {
    switch (n.type) {
      case 'BlockStatement':
        return this.stitch(n, new Scope(s, blockNames(n.body)))
      case 'SwitchStatement': {
        const inner = new Scope(s, blockNames(n.cases.flatMap((c: Node) => c.consequent)))
        return this.stitch(n, s, (k) => this.gen(k, k === n.discriminant ? s : inner))
      }
      case 'ForStatement': {
        const inner =
          n.init?.type === 'VariableDeclaration' && n.init.kind !== 'var' ? new Scope(s, declaredNames(n.init)) : s
        return this.stitch(n, inner)
      }
      case 'ForOfStatement':
      case 'ForInStatement': {
        if (n.await) refuse('"await"', n)
        const names = declaredNames(n.left)
        const inner = names.length && n.left.kind !== 'var' ? new Scope(s, names) : s
        return this.stitch(n, s, (k) => {
          if (k === n.right) return this.gen(k, s)
          if (k !== n.left) return this.gen(k, inner)
          if (k.type !== 'VariableDeclaration') return this.pattern(k, s)
          // A `var` at the top is one of the names of the program.
          return (inner?.has(names[0]) ? `${k.kind} ` : '') + this.pattern(k.declarations[0].id, inner)
        })
      }
      case 'CatchClause': {
        // Waiting for data is not an error a program can handle: it goes on to whoever knows what to do about it.
        const inner = new Scope(s, namesIn(n.param))
        const body = this.gen(n.body, inner)
        const open = n.param?.type === 'Identifier' ? '' : n.param ? ` const ${this.pattern(n.param, inner)} = $e;` : ''
        const name = n.param?.type === 'Identifier' ? n.param.name : '$e'
        return `catch (${name}) { $pass(${name});${open} ${body} }`
      }
      case 'ReturnStatement':
        return this.exits.has(n) ? this.stitch(n, s, (k) => this.marked(k, s)) : this.stitch(n, s)
      case 'VariableDeclaration': {
        for (const d of n.declarations) {
          const init = d.init && bare(d.init)
          const by = calls(init)
          if (by === 'useState' || by === 'useTime') this.hints.set(init, namesIn(d.id)[0])
        }
        const [name] = declaredNames(n)
        if (name === undefined || s?.has(name))
          return this.stitch(n, s, (d) => this.stitch(d, s, (k) => (k === d.id ? this.pattern(k, s) : this.gen(k, s))))
        const list = n.declarations.map((d: Node) => {
          const into = this.pattern(d.id, s)
          const value = d.init ? this.gen(d.init, s) : 'undefined'
          return d.id.type === 'ObjectPattern' ? `(${into} = ${value})` : `${into} = ${value}`
        })
        return list.join(', ') + (this.src[n.end - 1] === ';' ? ';' : '')
      }
      default:
        return this.stitch(n, s)
    }
  }

  // --- Elements ----------------------------------------------------------------------------------

  private jsx(n: Node, s: In): string {
    const site = this.number(n)
    const written = jsxTag(n)
    const standard =
      this.catalog.components.has(written) ||
      Object.hasOwn(SVG, written) ||
      !/^[A-Z]/.test(written) ||
      written === 'Fragment'
    const tag = this.catalog.components.has(written) ? written : (PROSE[written]?.as ?? written)
    const part = (e: Node) => (standard && !this.isCalm(e, s) ? `$part(() => ${this.value(e, s)})` : this.gen(e, s))
    const props = jsxAttrs(n).map((a) => {
      if ('spread' in a)
        return `...${standard && !this.isCalm(a.spread, s) ? `$spread(() => ${this.value(a.spread, s)})` : this.gen(a.spread, s)}`
      return `${propertyName(a.name)}: ${'expr' in a ? part(a.expr) : JSON.stringify(a.value)}`
    })
    const kids = jsxKids(n).map((k) => (typeof k === 'string' ? JSON.stringify(k) : part(k)))
    const name = standard || !s?.has(written) ? JSON.stringify(tag) : written
    return `${standard ? '$h' : '$call'}(${[site, name, record(props), ...kids].join(', ')})`
  }

  private value(e: Node, s: In): string {
    return e.type === 'ObjectExpression' ? `(${this.gen(e, s)})` : this.gen(e, s)
  }

  /** Nothing in it can fail or be waited for. Everything else is worked out on its own, so that a failure stays where it is. */
  private isCalm(n: Node, s: In): boolean {
    switch (n.type) {
      case 'Literal':
      case 'ArrowFunctionExpression':
      case 'FunctionExpression':
      case 'JSXFragment':
        return true
      case 'JSXElement':
        return this.catalog.components.has(jsxTag(n)) || !/^[A-Z]/.test(jsxTag(n))
      case 'Identifier':
        return Boolean(s?.has(n.name)) || n.name === 'undefined'
      case 'MemberExpression':
        return n.object.type !== 'Super' && this.isCalm(n.object, s) && (!n.computed || this.isCalm(n.property, s))
      case 'ParenthesizedExpression':
      case 'ChainExpression':
      case 'TemplateLiteral':
      case 'ConditionalExpression':
      case 'LogicalExpression':
      case 'BinaryExpression':
        return (
          n.operator !== 'in' &&
          n.operator !== 'instanceof' &&
          kidsOf(n).every((k) => k.type === 'TemplateElement' || this.isCalm(k, s))
        )
      case 'UnaryExpression':
        return n.operator !== 'delete' && this.isCalm(n.argument, s)
      case 'CallExpression': // Math.sin(x)
        return (
          n.callee.type === 'MemberExpression' &&
          n.callee.object.name === 'Math' &&
          this.isSure(n.callee.object, s) &&
          !n.callee.computed &&
          n.arguments.every((a: Node) => a.type !== 'SpreadElement' && this.isCalm(a, s))
        )
      case 'ArrayExpression':
        return n.elements.every((e: Node | null) => !e || (e.type !== 'SpreadElement' && this.isCalm(e, s)))
      case 'ObjectExpression':
        return n.properties.every((p: Node) =>
          p.type === 'SpreadElement' ? this.isCalm(p.argument, s) : !p.computed && this.isCalm(p.value, s),
        )
      default:
        return false
    }
  }
}

/** Names that belong to a block: const, let and functions written directly in it. */
const blockNames = (body: Node[]) =>
  body.filter((x) => x.type !== 'VariableDeclaration' || x.kind !== 'var').flatMap(declaredNames)

function returnsIn(n: Node, out: Node[] = []): Node[] {
  if (n.type === 'ReturnStatement') out.push(n)
  for (const kid of kidsOf(n)) if (!isFunction(kid)) returnsIn(kid, out)
  return out
}

const propertyName = (name: string) =>
  /^[A-Za-z_][\w]*$/.test(name) && name !== '__proto__' ? name : JSON.stringify(name)
const record = (props: string[]) => (props.length ? `{ ${props.join(', ')} }` : 'null')

/** A chain of + with a text in it puts texts together. */
export function isText(n: Node): boolean {
  if (n.type === 'ParenthesizedExpression') return isText(n.expression)
  if (n.type === 'Literal') return typeof n.value === 'string'
  if (n.type === 'TemplateLiteral') return true
  return n.type === 'BinaryExpression' && n.operator === '+' && (isText(n.left) || isText(n.right))
}

/** Says nothing about the world: an element, a function, or a constant without a number. */
const isQuiet = (n: Node): boolean => {
  const inner = bare(n)
  return (
    isJsx(inner) ||
    isFunction(inner) ||
    (inner.type === 'Identifier' && inner.name === 'undefined') ||
    (constantOf(inner) !== undefined && !madeUp(inner))
  )
}

/** Do two alternatives draw on different things? */
function differ(a: Node, b: Node): boolean {
  const roots = (n: Node, out = new Set<string>()): Set<string> => {
    if (n.type === 'Identifier') out.add(n.name)
    else if (n.type === 'Literal' && typeof n.value === 'number' && n.value !== 0) out.add('a number')
    else for (const kid of kidsOf(n)) roots(kid, out)
    return out
  }
  return [...roots(a)].sort().join() !== [...roots(b)].sort().join()
}
