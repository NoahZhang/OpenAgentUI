import { Parser } from 'acorn'
import jsx from 'acorn-jsx'
import { claims } from './origin.ts'
import { latexIn } from './verbatim.ts'

/** An ESTree node as the parser gives it. `start` and `end` are positions in the piece of source it was read from. */
export interface Node {
  type: string
  start: number
  end: number
  [key: string]: any
}

const JsxParser = Parser.extend(jsx())
const OPTIONS = { ecmaVersion: 2024, sourceType: 'module', preserveParens: true } as const

/**
 * Code goes this many levels deep at most, and people write a few dozen. Whoever walks through it takes some room on the
 * stack for every level, and without a limit a long enough chain of a + b + c would end the whole server.
 */
const DEEPEST = 500
const TOO_DEEP = `Code that goes more than ${DEEPEST} levels deep is not available here`

export class SyntaxProblem extends Error {
  readonly at: number
  /** True when more text makes it no better: it uses something that is not offered here, or goes too deep. */
  readonly refused: boolean
  constructor(message: string, at: number, refused = false) {
    super(message)
    this.at = at
    this.refused = refused
  }
}

/** Read one complete expression. Throws SyntaxProblem when it is wrong or not finished yet. */
export function parseExpression(source: string): Node {
  let node: Node
  try {
    node = JsxParser.parseExpressionAt(source, 0, OPTIONS) as Node
  } catch (err) {
    throw toProblem(err)
  }
  const rest = source.slice(node.end).replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '')
  if (rest.trim() !== '') throw new SyntaxProblem('Unexpected content after the expression', node.end)
  mendFormulas([node], source)
  return node
}

/** Read complete statements. Throws SyntaxProblem when the code does not parse. */
export function parseStatements(source: string): Node[] {
  let nodes: Node[]
  try {
    nodes = JsxParser.parse(source, OPTIONS).body as Node[]
  } catch (err) {
    throw toProblem(err)
  }
  mendFormulas(nodes, source)
  return nodes
}

/** Texts with a formula that lacks backslashes get them, in their value and as `source`, which is written out instead. */
function mendFormulas(nodes: readonly Node[], source: string): void {
  if (!/\\[a-z([]/i.test(source)) return
  for (const node of nodes) {
    const isTemplate = node.type === 'TemplateLiteral'
    if (isTemplate || (node.type === 'Literal' && typeof node.value === 'string')) {
      const parts: Node[] = isTemplate ? node.quasis : [node]
      const mended = latexIn(parts.map((p) => source.slice(p.start, p.end)))
      if (mended) {
        const text = isTemplate ? `\`${mended.join('${0}')}\`` : mended[0]
        const read = JsxParser.parseExpressionAt(text, 0, OPTIONS) as Node
        parts.forEach((part, i) => {
          part.source = mended[i]
          part.value = isTemplate ? read.quasis[i].value : read.value
        })
      }
    }
    // An attribute in quotes is no text of a program. There, a backslash is a backslash.
    mendFormulas(
      kidsOf(node).filter((kid) => node.type !== 'JSXAttribute' || kid.type !== 'Literal'),
      source,
    )
  }
}

export function toProblem(err: unknown): SyntaxProblem {
  if (err instanceof SyntaxProblem) return err
  const e = err as { message?: string; pos?: number }
  // The parser itself has run out of room. Some versions of it say so in words of their own. More text makes it no better.
  if (err instanceof RangeError || /^Not enough stack space/.test(e.message ?? ''))
    return new SyntaxProblem(TOO_DEEP, e.pos ?? 0, true)
  return new SyntaxProblem(String(e.message ?? err).replace(/ \(\d+:\d+\)$/, ''), e.pos ?? 0)
}

/** Goes down level by level and not along every branch, as that is what there may be no room for. */
export function refuseDeep(node: Node) {
  let level = [node]
  for (let depth = 0; level.length; depth++) {
    if (depth === DEEPEST) throw new SyntaxProblem(TOO_DEEP, level[0].start, true)
    level = level.flatMap(kidsOf)
  }
}

/** The nodes directly below this one, in the order they are written. Names that only label something are left out. */
export function kidsOf(node: Node): Node[] {
  const out: Node[] = []
  for (const key in node) {
    const value = node[key]
    if (typeof value !== 'object' || value === null || isLabel(node, key)) continue
    if (Array.isArray(value)) {
      for (const v of value) if (typeof v?.type === 'string') out.push(v)
    } else if (typeof value.type === 'string') out.push(value)
  }
  return out.sort((a, b) => a.start - b.start)
}

function isLabel(node: Node, key: string): boolean {
  if (key === 'property') return node.type === 'MemberExpression' && !node.computed
  if (key === 'key') return !node.computed
  return key === 'label' || (key === 'id' && isFunction(node))
}

export const isFunction = (n: Node | null | undefined): boolean =>
  n?.type === 'ArrowFunctionExpression' || n?.type === 'FunctionExpression' || n?.type === 'FunctionDeclaration'
export const isJsx = (n: Node): boolean => n.type === 'JSXElement' || n.type === 'JSXFragment'

/** `(a)` and `a?.b` come wrapped in a node of their own. This is what is inside. */
export const bare = (n: Node): Node =>
  n.type === 'ParenthesizedExpression' || n.type === 'ChainExpression' ? bare(n.expression) : n

/** The name of the function when this is a call to a plain name, such as useData(...). */
export function calls(n: Node | null | undefined): string | undefined {
  return n?.type === 'CallExpression' && n.callee.type === 'Identifier' ? n.callee.name : undefined
}

/** Every name a pattern introduces: { a, b: [c] } gives a and c. */
export function namesIn(pattern: Node | null | undefined, out: string[] = []): string[] {
  if (!pattern) return out
  if (pattern.type === 'Identifier') out.push(pattern.name)
  else if (pattern.type === 'ArrayPattern') for (const p of pattern.elements) namesIn(p, out)
  else if (pattern.type === 'ObjectPattern')
    for (const p of pattern.properties) namesIn(p.type === 'Property' ? p.value : p.argument, out)
  else if (pattern.type === 'AssignmentPattern') namesIn(pattern.left, out)
  else if (pattern.type === 'RestElement') namesIn(pattern.argument, out)
  return out
}

/** Names a statement introduces where it stands. */
export function declaredNames(s: Node): string[] {
  if (s.type === 'FunctionDeclaration' || s.type === 'ClassDeclaration') return s.id ? [s.id.name] : []
  return s.type === 'VariableDeclaration' ? s.declarations.flatMap((d: Node) => namesIn(d.id)) : []
}

/** Names of `var` declarations anywhere below, except in other functions: they belong to the whole function. */
export function varsIn(node: Node, out: string[] = []): string[] {
  if (node.type === 'VariableDeclaration' && node.kind === 'var') out.push(...declaredNames(node))
  for (const kid of kidsOf(node)) if (!isFunction(kid)) varsIn(kid, out)
  return out
}

/** The name before a dot or a bracket, or before a colon. */
export function keyOf(node: Node, computed: boolean): string | undefined {
  if (!computed && node.type === 'Identifier') return node.name
  return node.type === 'Literal' ? String(node.value) : undefined
}

/** Attributes of a JSX element: a constant, an expression, or a spread. */
export type Attr = { name: string; value: string | true } | { name: string; expr: Node } | { spread: Node }

export function jsxTag(node: Node): string {
  if (node.type === 'JSXFragment') return 'Fragment'
  const name = node.openingElement.name
  if (name.type !== 'JSXIdentifier')
    throw new SyntaxProblem('A component name with a dot or a colon is not available here', name.start, true)
  return name.name
}

export function jsxAttrs(node: Node): Attr[] {
  if (node.type === 'JSXFragment') return []
  const out: Attr[] = []
  for (const a of node.openingElement.attributes) {
    if (a.type === 'JSXSpreadAttribute') {
      out.push({ spread: a.argument })
      continue
    }
    const name = a.name.type === 'JSXNamespacedName' ? `${a.name.namespace.name}:${a.name.name.name}` : a.name.name
    if (a.value === null) out.push({ name, value: true })
    else if (a.value.type === 'Literal') out.push({ name, value: a.value.value })
    else if (a.value.type !== 'JSXExpressionContainer') out.push({ name, expr: a.value })
    else if (a.value.expression.type !== 'JSXEmptyExpression') out.push({ name, expr: a.value.expression })
  }
  return out
}

/** What stands between the tags: text, or something to work out. */
export function jsxKids(node: Node): (string | Node)[] {
  const out: (string | Node)[] = []
  for (const child of node.children) {
    if (child.type === 'JSXText') {
      const text = jsxText(child.value)
      if (text) out.push(text)
    } else if (child.type === 'JSXExpressionContainer') {
      if (child.expression.type !== 'JSXEmptyExpression') out.push(child.expression)
    } else if (child.type === 'JSXSpreadChild') out.push(child.expression)
    else out.push(child)
  }
  return out
}

/** Same whitespace rules as React: line breaks and the indentation around them disappear. */
function jsxText(raw: string): string {
  const lines = raw.split(/\r?\n/)
  return lines
    .map((line, i) => {
      let s = line.replace(/\t/g, ' ')
      if (i > 0) s = s.replace(/^ +/, '')
      if (i < lines.length - 1) s = s.replace(/ +$/, '')
      return s
    })
    .filter(Boolean)
    .join(' ')
}

/** A value that can be written down as plain JSON, or undefined when it depends on something. */
export function constantOf(e: Node | null | undefined): unknown {
  if (!e) return undefined
  switch (e.type) {
    case 'Literal':
      return e.regex || typeof e.value === 'bigint' ? undefined : e.value
    case 'ParenthesizedExpression':
      return constantOf(e.expression)
    case 'TemplateLiteral':
      return e.expressions.length === 0 ? e.quasis[0].value.cooked : undefined
    case 'UnaryExpression': {
      const v = constantOf(e.argument)
      return e.operator === '-' && typeof v === 'number' ? -v : e.operator === '!' && v !== undefined ? !v : undefined
    }
    case 'ArrayExpression': {
      const out = []
      for (const item of e.elements) {
        const v = constantOf(item)
        if (v === undefined) return undefined
        out.push(v)
      }
      return out
    }
    case 'ObjectExpression': {
      const out: Record<string, unknown> = {}
      for (const p of e.properties) {
        const key = p.type === 'Property' && p.kind === 'init' && !p.computed ? keyOf(p.key, false) : undefined
        const v = key === undefined || key === '__proto__' ? undefined : constantOf(p.value)
        if (v === undefined) return undefined
        out[key!] = v
      }
      return out
    }
    default:
      return undefined
  }
}

/** Does this put a number on screen that nobody but the model vouches for? Zero is not a claim. */
export function madeUp(e: Node): boolean {
  const c = constantOf(e)
  return c !== undefined && claims(c)
}

/** Call `found` with every useData('Source', {...}) whose parameters are already known. */
export function findQueries(e: Node, found: (source: string, params: any, node: Node) => void) {
  if (calls(e) === 'useData') {
    const source = constantOf(e.arguments[0])
    const params = e.arguments.length > 1 ? constantOf(e.arguments[1]) : {}
    if (typeof source === 'string' && params !== undefined) found(source, params, e)
    return
  }
  for (const kid of kidsOf(e)) findQueries(kid, found)
}
