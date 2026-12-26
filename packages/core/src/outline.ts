import type { Program } from './compiler.ts'
import { MARK, type Page } from './pages.ts'
import {
  bare,
  calls,
  constantOf,
  declaredNames,
  isJsx,
  jsxAttrs,
  jsxKids,
  jsxTag,
  kidsOf,
  type Node,
} from './syntax.ts'
import { type Json, ROOT } from './types.ts'

/**
 * What a document is made of, as plain data: its components, what each one shows, what
 * people can change and what it can ask for. Stored next to the document it turns questions
 * such as "which screens use this source" into a query.
 */
export interface Outline {
  blocks: OutlineBlock[]
  data: { name?: string; source: string; params?: Json }[]
  inputs: { name: string; initial?: Json }[]
  actions: string[]
}

export interface OutlineBlock {
  type: string
  /** Its title or label, where that is written out. */
  title?: string
  /** Index of the block it sits in. */
  in?: number
  /** Sources behind what it shows, directly or through a calculation. */
  shows?: string[]
  /** Inputs that change what it shows. */
  follows?: string[]
  /** Inputs it changes. */
  changes?: string[]
}

interface Uses {
  sources: Set<string>
  states: Set<string>
  setters: Set<string>
}
const none = (): Uses => ({ sources: new Set(), states: new Set(), setters: new Set() })
const add = (to: Uses, from: Uses | undefined) => {
  if (!from) return
  for (const k of ['sources', 'states', 'setters'] as const) for (const x of from[k]) to[k].add(x)
}

type Attribute = { name?: string; value?: unknown; node?: Node }

/** `program` comes from compile(). */
export function outline(program: Program): Outline {
  const out: Outline = { blocks: [], data: [], inputs: [], actions: [] }
  const names = new Map<string, Uses>()
  const actions = new Set<string>()

  /** Everything an expression leads back to. */
  const uses = (n: Node | null | undefined, to: Uses = none()): Uses => {
    if (!n) return to
    if (n.type === 'Identifier') add(to, names.get(n.name))
    const name = calls(n)
    const first = name === undefined ? undefined : constantOf(n.arguments[0])
    if (typeof first === 'string') {
      if (name === 'dispatch') actions.add(first)
      if (name === 'useData') to.sources.add(first)
    }
    for (const kid of kidsOf(n)) uses(kid, to)
    return to
  }

  const readsIn = (n: Node | null | undefined, name?: string) => {
    if (!n) return
    if (calls(n) === 'useData') {
      const source = constantOf(n.arguments[0])
      const params = constantOf(n.arguments[1]) as Json | undefined
      if (typeof source === 'string')
        out.data.push({ ...(name ? { name } : {}), source, ...(params !== undefined ? { params } : {}) })
    }
    // `useData(...)[0]` still belongs to the variable it is stored in.
    for (const kid of kidsOf(n)) readsIn(kid, n.type === 'MemberExpression' && kid === n.object ? name : undefined)
  }

  for (const s of program.statements) {
    if (s.type !== 'VariableDeclaration') {
      const u = uses(s)
      for (const name of declaredNames(s)) names.set(name, u)
      readsIn(s)
      continue
    }
    for (const d of s.declarations) {
      const init = d.init && bare(d.init)
      if (calls(init) === 'useState' && d.id.type === 'ArrayPattern') {
        const [cell, setter] = d.id.elements
        if (cell?.type === 'Identifier') {
          const initial = constantOf(init.arguments[0]) as Json | undefined
          out.inputs.push({ name: cell.name, ...(initial !== undefined ? { initial } : {}) })
          names.set(cell.name, { ...none(), states: new Set([cell.name]) })
          if (setter?.type === 'Identifier') names.set(setter.name, { ...none(), setters: new Set([cell.name]) })
        }
        continue
      }
      const u = uses(init)
      for (const name of declaredNames({ type: 'VariableDeclaration', start: 0, end: 0, declarations: [d] }))
        names.set(name, u)
      readsIn(init, d.id.type === 'Identifier' ? d.id.name : undefined)
    }
  }

  const block = (type: string, attributes: Attribute[], parent: number | undefined, around?: Uses): number => {
    const seen = none()
    const literal = (name: string) => attributes.find((a) => a.name === name && a.node === undefined)?.value
    for (const a of attributes) uses(a.node, seen)
    if (around && attributes.some((a) => a.node)) add(seen, around)
    const title = literal('title') ?? literal('label')
    out.blocks.push({
      type,
      ...(typeof title === 'string' ? { title } : {}),
      ...(parent !== undefined ? { in: parent } : {}),
    })
    credit(out.blocks.length - 1, seen)
    return out.blocks.length - 1
  }
  const credit = (at: number | undefined, u: Uses) => {
    if (at === undefined) return
    const b = out.blocks[at]
    const join = (have: string[] | undefined, more: Set<string>) =>
      more.size || have ? [...new Set([...(have ?? []), ...more])] : undefined
    for (const [k, v] of [
      ['shows', u.sources],
      ['follows', u.states],
      ['changes', u.setters],
    ] as const) {
      const list = join(b[k], v)
      if (list) b[k] = list
    }
  }
  /** Shapes in a drawing belong to the drawing. */
  const isBlock = (type: string) => (/^[A-Z]/.test(type) && type !== 'Fragment') || type === 'svg'

  /** Elements written inside an expression, such as rows.map(r => <Stat … />). */
  const inside = (n: Node, parent: number | undefined, around: Uses): boolean => {
    if (!isJsx(n))
      return kidsOf(n)
        .map((k) => inside(k, parent, around))
        .some(Boolean)
    const attributes: Attribute[] = jsxAttrs(n).map((a) =>
      'spread' in a
        ? { node: a.spread }
        : 'expr' in a
          ? constantOf(a.expr) === undefined
            ? { name: a.name, node: a.expr }
            : { name: a.name, value: constantOf(a.expr) }
          : a,
    )
    let at = parent
    if (isBlock(jsxTag(n))) at = block(jsxTag(n), attributes, parent, around)
    else if (attributes.some((a) => a.node)) {
      const u = none()
      add(u, around)
      for (const a of attributes) uses(a.node, u)
      credit(parent, u)
    }
    for (const kid of jsxKids(n)) if (typeof kid !== 'string' && !inside(kid, at, around)) credit(at, uses(kid))
    return true
  }

  const walk = (id: string, parent: number | undefined) => {
    for (const kid of program.kids.get(id) ?? []) {
      const shown = program.shown.get(kid)
      const element = program.elements.get(kid)
      if (shown) {
        const u = uses(shown)
        if (!inside(shown, parent, u)) credit(parent, u)
      } else if (element) {
        const attributes = element.attributes as Attribute[]
        if (isBlock(element.type)) walk(kid, block(element.type, attributes, parent))
        else {
          for (const a of attributes) credit(parent, uses(a.node))
          walk(kid, parent)
        }
      } else walk(kid, parent) // from Markdown
    }
  }
  walk(ROOT, undefined)
  out.actions = [...actions]
  return out
}

/** The pages a document refers to, out of all that were found. */
export function citedIn(source: string, program: Program, pages: Page[]): Page[] {
  const used = new Set<unknown>([...source.matchAll(MARK)].map((m) => Number(m[1])))
  let unclear = false // cite(row.value, row.page): nobody can tell from here
  const walk = (n: Node | undefined) => {
    if (!n) return
    if (calls(n) === 'cite') {
      const page = constantOf(n.arguments[1])
      used.add(page)
      if (typeof page !== 'number') unclear = true
    }
    for (const kid of kidsOf(n)) walk(kid)
  }
  for (const s of program.statements) walk(s)
  for (const n of program.shown.values()) walk(n)
  for (const e of program.elements.values()) for (const a of e.attributes) if ('node' in a) walk(a.node)
  return unclear ? pages : pages.filter((p) => used.has(p.n))
}
