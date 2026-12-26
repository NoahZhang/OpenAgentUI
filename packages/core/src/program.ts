import type { ProgramNode, ProgramOp, Statement } from './types.ts'

/** One piece of the program that is worked out on its own. */
export interface Part {
  /** Where its value goes: `n7.value`, `n9`. Statements have none. */
  key?: string
  /** What people know it as, for messages. */
  where: string
  js: string
  /** The line it becomes, with this or something else in it. */
  line: (js: string) => string
}

/** The JavaScript the sandbox runs, piece by piece: statements first, then everything they are needed for. */
export function partsOf(statements: Iterable<Statement>, nodes: Iterable<ProgramNode>): Part[] {
  const parts: Part[] = []
  const list = [...statements].filter(Boolean)
  for (const s of [...list.filter((s) => s.first), ...list.filter((s) => !s.first)])
    parts.push({
      where: 'script',
      js: s.js,
      line: (js) =>
        `$step(${JSON.stringify(s.names)}, () => { ${js} }${s.touches ? `, ${JSON.stringify(s.touches)}` : ''});`,
    })
  for (const node of nodes) {
    if (node.k === 'expr')
      parts.push({
        key: node.id,
        where: 'expression',
        js: node.js,
        line: (js) => `$show(${JSON.stringify(node.id)}, () => ${js});`,
      })
    else if (node.k === 'el')
      node.props.forEach((p, i) => {
        if (!('js' in p)) return
        const key = `${node.id}.${'n' in p ? p.n : `*${i}`}`
        parts.push({
          key,
          where: `<${node.type}>`,
          js: p.js,
          line: (js) => `$set(${JSON.stringify(key)}, () => ${js});`,
        })
      })
  }
  return parts
}

/** A compiled program as text, for people who want to see what the sandbox runs. */
export function toJavaScript(ops: ProgramOp[]): string {
  const statements: Statement[] = []
  const nodes = new Map<string, ProgramNode>()
  for (const op of ops) {
    if (op.op === 'stmt') statements[op.at] = op.s
    else if (op.op === 'node') nodes.set(op.node.id, op.node)
    else if (op.op === 'del') for (const id of op.ids) nodes.delete(id)
  }
  return partsOf(statements, nodes.values())
    .map((p) => p.line(p.js))
    .join('\n')
}
