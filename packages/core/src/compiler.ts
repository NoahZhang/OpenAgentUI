import type { Catalog } from './catalog.ts'
import { Emitter } from './emit.ts'
import { flows, type Parts } from './flow.ts'
import { atom, decodeEntities, type Md, parseBlocks, parseInline, parsePlain } from './markdown.ts'
import { INSIDE_LEAF, SVG } from './svg.ts'
import {
  constantOf,
  declaredNames,
  findQueries,
  type Node,
  parseExpression,
  parseStatements,
  type SyntaxProblem,
  toProblem,
} from './syntax.ts'
import { PROSE } from './tags.ts'
import {
  type Diagnostic,
  type Json,
  type ProgramNode,
  type ProgramOp,
  type Prop,
  ROOT,
  type Statement,
} from './types.ts'
import { formulasIn, verbatimAt } from './verbatim.ts'

/**
 * How the inside of an element is read: not at all, as one line of text, as paragraphs, or, in
 * a drawing, as shapes without any text between them, or as text without any marks.
 */
type Inside = 'none' | 'inline' | 'flow' | 'shapes' | 'text'

interface Container {
  id: string
  /** Name as written, to match the closing tag. */
  tag: string
  children: Inside
  /** Text with atoms standing in for components and expressions. */
  raw: string
  atoms: string[]
  closed: boolean
  dirty: boolean
  /** What was last sent for the nodes made from this container's text. */
  sent: Map<string, string>
}

/** An expression in braces: what it says, and the JavaScript it becomes. */
interface Code {
  node: Node
  js: string
  spread?: boolean
}

type Attribute = { name: string; value: Json } | { name: string; code: Code } | { code: Code }

/** Where something stands in the text of a document, as offsets. For whoever changes that text without a model. */
export interface Spot {
  /** Its first character, a "<" or a "{". */
  from: number
  /** Right behind the tag that opens it. What is in it begins here. */
  open: number
  /** Where the tag that closes it begins. If it has none, this is the same as `to`. */
  close: number
  /** Right behind all of it. */
  to: number
}

/** A document the way the compiler understands it, for finding out what it is made of. */
export interface Program {
  elements: Map<
    string,
    { type: string; attributes: ({ name: string; value: Json } | { name?: string; node: Node })[]; component?: Node }
  >
  /** Expressions that stand between the elements. */
  shown: Map<string, Node>
  kids: Map<string, string[]>
  statements: Node[]
  /** Where elements and expressions stand in the text. What Markdown makes of a line is not among them. */
  spots: Map<string, Spot>
}

export interface CompilerOptions {
  catalog: Catalog
  /** Called the moment a request with fixed parameters is fully written: for data, or for what a component looks up. */
  onQuery?: (source: string, params: Json) => void
}

export interface CompilerStats {
  chars: number
  nodes: number
  statements: number
}

/**
 * Turns model output into a program while it is still being written.
 *
 * push() takes any slice of text and returns the updates that slice made possible.
 * A component is sent as soon as its opening tag is complete; its closing tag is
 * implied until the real one arrives.
 */
export class StreamCompiler {
  readonly diagnostics: Diagnostic[] = []
  readonly program: Program = {
    elements: new Map(),
    shown: new Map(),
    kids: new Map(),
    statements: [],
    spots: new Map(),
  }
  readonly stats: CompilerStats = { chars: 0, nodes: 0, statements: 0 }
  private readonly catalog: Catalog
  private readonly onQuery?: CompilerOptions['onQuery']
  private buf = ''
  private pos = 0
  /** Where the text began that is being read: behind the last tag, expression, code or formula. */
  private plain = 0
  private ended = false
  private wrapped = false // the whole answer sits inside a ``` fence
  private stack: Container[]
  private dirty = new Set<Container>()
  private script: { from: number; search: number } | null = null
  private fence: { id: string; from: number; sent: string; indent: number; frame?: Prop[] } | null = null
  private memo = new Map<
    number,
    { next: number; suspect?: number; error?: SyntaxProblem; done?: { end: number; code: Code | null } }
  >()
  private ops: ProgramOp[] = []
  private readonly emitter: Emitter
  /** What was last said about where values come from, by place. */
  private readonly from = new Map<string, string>()
  private newCode = false
  private counter = 0

  constructor(options: CompilerOptions) {
    this.catalog = options.catalog
    this.onQuery = options.onQuery
    this.emitter = new Emitter(options.catalog)
    this.stack = [this.container(ROOT, '', 'flow')]
  }

  push(chunk: string): ProgramOp[] {
    this.buf += chunk
    this.stats.chars += chunk.length
    return this.run()
  }

  end(): ProgramOp[] {
    if (this.ended) return []
    this.ended = true
    const ops = this.run()
    ops.push({ op: 'end' })
    return ops
  }

  get source(): string {
    return this.buf
  }

  private run(): ProgramOp[] {
    this.ops = []
    // The end of a code block may be the last there is.
    if (this.ended && this.fence) this.inFence()
    while (this.pos < this.buf.length && this.step());
    if (this.ended) {
      if (this.script) this.statements(this.buf.length, true)
      if (this.pos < this.buf.length) this.warn('truncated', 'The answer stopped in the middle of a tag or expression')
      while (this.stack.length > 1) this.close(this.stack.length - 1, this.buf.length)
      this.stack[0].closed = true
      this.dirty.add(this.stack[0])
    }
    for (const c of this.dirty) this.emit(c)
    this.dirty.clear()
    if (this.newCode) this.sayWhereFrom()
    return this.ops
  }

  /** One more statement can change what is known about all the others. Only news is sent. */
  private sayWhereFrom() {
    this.newCode = false
    const { statements, shown, elements } = this.program
    const parts: Parts = {
      statements,
      shown: [...shown].map(([id, node]) => ({ id, node })),
      elements: [...elements]
        .filter(([, e]) => e.component || e.attributes.some((a) => 'node' in a))
        .map(([id, e]) => ({
          id,
          type: e.type,
          component: e.component,
          props: e.attributes.flatMap((a) =>
            a.name === undefined
              ? []
              : 'node' in a
                ? [{ name: a.name, node: a.node }]
                : e.component
                  ? [{ name: a.name, node: literal(a.value) }]
                  : [],
          ),
          spreads: e.attributes.flatMap((a) => (a.name === undefined && 'node' in a ? [a.node] : [])),
        })),
    }
    const known = flows(parts, this.emitter.numbers, (tag) => this.catalog.components.has(tag))
    for (const at of [...this.from.keys()])
      if (!known.has(at)) {
        this.from.delete(at)
        this.ops.push({ op: 'from', at, is: null })
      }
    for (const [at, is] of known) {
      const print = JSON.stringify(is)
      if ((this.from.get(at) ?? '[]') === print) continue
      this.from.set(at, print)
      this.ops.push({ op: 'from', at, is })
    }
  }

  /** Consume one token. Returns false when the rest of it has not arrived yet. */
  private step(): boolean {
    if (!this.script && !this.fence) {
      if ((this.pos === 0 || this.atLineStart()) && !this.inDrawing()) {
        const wait = this.fenceOpen()
        if (wait === 'wait') return false
        if (wait === 'done') return true
      }
      const { to, wait } = this.textAhead()
      if (to !== this.pos) {
        this.text(this.buf.slice(this.pos, to))
        this.pos = to
        return true
      }
      if (wait) return false
    }
    const went = this.script
      ? this.inScript()
      : this.fence
        ? this.inFence()
        : this.buf[this.pos] === '{'
          ? this.expression()
          : this.angle()
    this.plain = this.pos
    return went
  }

  // --- Text ----------------------------------------------------------------

  /** How far the text goes from here, and whether more has to arrive to tell what comes then. */
  private textAhead(): { to: number; wait?: boolean } {
    const { buf, pos } = this
    const drawing = this.inDrawing()
    // Whether this is the middle of some code or a formula shows from the start of the line.
    let i = drawing ? pos : Math.max(this.plain, buf.lastIndexOf('\n', pos - 1) + 1)
    while (i < buf.length) {
      const ch = buf[i]
      if (!drawing && (ch === '`' || ch === '$' || ch === '\\')) {
        const found = verbatimAt(buf, i, this.ended)
        if (found === 'wait' || (ch === '\\' && i + 1 === buf.length && !this.ended))
          return { to: Math.max(i, pos), wait: true }
        if (found === 'perhaps') {
          let to = Math.max(i, pos)
          while (to < buf.length && buf[to] !== '<' && buf[to] !== '{') to++
          return { to, wait: true }
        }
        if (found) this.plain = i = found.end
        else if (ch === '\\') i += buf[i + 1] === '\n' ? 1 : 2
        else while (buf[i] === ch) i++
        continue
      }
      if (i >= pos) {
        if ((ch === '<' || ch === '{') && buf[i - 1] !== '\\') return { to: i }
        if (ch === '\n' && !drawing) {
          // Stop after a line break when the next line opens a code fence, or may turn out to.
          const next = /^[ \t]*(`{0,3})/.exec(buf.slice(i + 1, i + 40))!
          const growing = !this.ended && i + 1 + next[0].length === buf.length
          if (next[1].length === 3 || growing) return { to: i + 1 }
        }
      }
      i++
    }
    return { to: buf.length }
  }

  private text(value: string) {
    if (!value) return
    const c = this.stack[this.stack.length - 1]
    // The placeholder characters are private: text must not be able to forge one.
    c.raw += value.replace(/[\uE000\uE001]/g, '').replace(/\r/g, '')
    this.touch(c)
  }

  private inDrawing(): boolean {
    return this.catalog.drawings && this.stack.some((c) => c.tag === 'svg')
  }

  private atLineStart(): boolean {
    return this.buf[this.pos - 1] === '\n'
  }

  // --- Code fences -----------------------------------------------------------

  private fenceOpen(): 'wait' | 'done' | 'no' {
    const rest = this.buf.slice(this.pos)
    if (!this.ended && /^\s*`{0,2}$/.test(rest)) return 'wait'
    const m = rest.match(/^[ \t\n]*```([\w-]*)([^`\n]*)(\n|$)/)
    if (!m) return 'no'
    if (m[3] === '' && !this.ended) return 'wait'
    const lang = m[1]
    // In a list, the code stands as far to the right as its fence.
    const mark = this.pos + m[0].indexOf('```')
    const before = this.buf.slice(this.buf.lastIndexOf('\n', mark - 1) + 1, mark)
    const indent = before.trim() ? 0 : before.length
    if (lang === 'html' && /^\s+run\b/.test(m[2]) && this.catalog.frames) {
      const title = /\btitle=(?:"([^"]*)"|(\S+))/.exec(m[2])
      const height = /\bheight=["{]?(\d+)/.exec(m[2])
      const props: Prop[] = [
        ...(title ? [{ n: 'title', v: title[1] ?? title[2] }] : []),
        ...(height ? [{ n: 'height', v: Number(height[1]) }] : []),
      ]
      const id = this.newId()
      this.node({ k: 'el', id, type: 'Frame', props: [...props, { n: 'lines', v: 0 }] })
      this.addAtom(id)
      this.pos += m[0].length
      this.fence = { id, from: this.pos, sent: '', indent, frame: props }
      return 'done'
    }
    if (this.wrapped && lang === '') {
      this.pos += m[0].length
      return 'done'
    }
    if (this.buf.slice(0, this.pos).trim() === '' && /^(mdx?|jsx|tsx|html|xml|markdown|)$/.test(lang)) {
      // The model wrapped its whole answer in a fence. Read what is inside.
      this.wrapped = true
      this.pos += m[0].length
      return 'done'
    }
    const id = this.newId()
    this.node({ k: 'el', id, type: 'pre', props: lang ? [{ n: 'lang', v: lang }] : [] })
    this.addAtom(id)
    this.pos += m[0].length
    this.fence = { id, from: this.pos, sent: '', indent }
    return 'done'
  }

  private inFence(): boolean {
    const f = this.fence!
    const m = this.buf.slice(f.from).match(/(^|\n)[ \t]*```[^\S\n]*(?=\n|$)/)
    const closed = m && (this.ended || f.from + m.index! + m[0].length < this.buf.length)
    const stop = closed ? f.from + m.index! : this.buf.length
    // Up to three backticks at the end of what is there so far are the mark that closes it, not code.
    const value = this.buf
      .slice(f.from, stop)
      .replace(/(^|\n)[ \t]*`{0,3}[^\S\n]*$/, closed ? '$&' : '')
      .replace(new RegExp(`^[ \\t]{0,${f.indent}}`, 'gm'), '')
    if (f.frame) {
      // Half a page runs no better than none. Until it is whole, only its length is told.
      const lines = value.split('\n').length
      const whole = closed || this.ended
      if (whole || String(lines) !== f.sent) {
        const more: Prop = whole ? { n: 'code', v: value } : { n: 'lines', v: lines }
        this.node({ k: 'el', id: f.id, type: 'Frame', props: [...f.frame, more] })
      }
      f.sent = String(lines)
    } else if (value !== f.sent) {
      this.node({ k: 'text', id: f.id + '.0', value })
      if (!f.sent) this.ops.push({ op: 'kids', id: f.id, kids: [f.id + '.0'] })
      f.sent = value
    }
    if (closed) {
      this.pos = f.from + m.index! + m[0].length
      this.fence = null
      return true
    }
    this.pos = this.buf.length
    return false
  }

  // --- Tags ------------------------------------------------------------------

  private angle(): boolean {
    const rest = this.buf.slice(this.pos, this.pos + 2)
    if (rest.length < 2) {
      if (!this.ended) return false
      return this.literal(1)
    }
    if (rest === '<!') {
      const end = this.buf.indexOf('-->', this.pos)
      if (end < 0) return this.giveUp()
      this.pos = end + 3
      return true
    }
    if (rest === '</') {
      const close = this.buf.indexOf('>', this.pos)
      if (close < 0) return this.giveUp()
      const from = this.pos
      const name = this.buf.slice(from + 2, close).trim()
      this.pos = close + 1
      this.closeTag(name, from)
      return true
    }
    if (rest === '<>') {
      this.open('Fragment', [], false, this.pos + 2)
      return true
    }
    const m = /^<([A-Za-z][\w.]*)/.exec(this.buf.slice(this.pos, this.pos + 80))
    if (!m) return this.literal(1)
    const name = m[1]
    const nameEnd = this.pos + m[0].length
    if (nameEnd === this.buf.length && !this.ended) return false
    if (name === 'style') {
      // Style sheets would reach everything on the page.
      const close = /<\/style\s*>/i.exec(this.buf.slice(nameEnd))
      if (!close) return this.giveUp()
      this.error(
        'forbidden',
        '<style> cannot be used. Colours and widths of shapes are attributes, and the theme takes care of the rest',
      )
      this.pos = nameEnd + close.index + close[0].length
      return true
    }
    if (name === 'script') {
      const open = this.buf.indexOf('>', nameEnd)
      if (open < 0) return this.giveUp()
      this.pos = open + 1
      this.script = { from: this.pos, search: this.pos }
      return true
    }
    if (!/^[A-Z]/.test(name) && !this.inDrawing()) {
      // "a<b and c>d" in prose is a comparison, not a tag.
      if (!(name in PROSE) && !HTML_LIKE.has(name)) return this.literal(1)
      const after = /^\s*(\S)?/.exec(this.buf.slice(nameEnd, nameEnd + 80))!
      if (after[1] === undefined && !this.ended) return false
      if (!/[A-Za-z_/>{]/.test(after[1] ?? '')) return this.literal(1)
    }
    const tag = this.tag(nameEnd)
    if (!tag) return this.giveUp()
    this.open(name, tag.attributes, tag.selfClosing, tag.end)
    return true
  }

  private literal(n: number): boolean {
    this.text('\\' + this.buf.slice(this.pos, this.pos + n))
    this.pos += n
    return true
  }

  /** The token is incomplete. Wait for more, or drop it when nothing more will come. */
  private giveUp(): boolean {
    return false
  }

  private tag(from: number): { end: number; attributes: Attribute[]; selfClosing: boolean } | null {
    const buf = this.buf
    const attributes: Attribute[] = []
    let i = from
    for (;;) {
      while (/\s/.test(buf[i] ?? '')) i++
      if (i >= buf.length) return null
      const ch = buf[i]
      if (ch === '>') return { end: i + 1, attributes, selfClosing: false }
      if (ch === '/') {
        if (i + 1 >= buf.length) return null
        if (buf[i + 1] === '>') return { end: i + 2, attributes, selfClosing: true }
        i++
        continue
      }
      if (ch === '{') {
        const r = this.exprAt(i)
        if (!r) return null
        if (r.code?.spread) attributes.push({ code: r.code })
        i = r.end
        continue
      }
      const m = /^[A-Za-z_][\w:-]*/.exec(buf.slice(i, i + 80))
      if (!m) {
        i++ // stray character: skip it rather than lose the component
        continue
      }
      const name = m[0]
      i += name.length
      if (i >= buf.length) return null
      let j = i
      while (/\s/.test(buf[j] ?? '')) j++
      if (j >= buf.length) return null
      if (buf[j] !== '=') {
        attributes.push({ name, value: true })
        continue
      }
      i = j + 1
      while (/\s/.test(buf[i] ?? '')) i++
      if (i >= buf.length) return null
      const q = buf[i]
      if (q === '"' || q === "'") {
        const close = buf.indexOf(q, i + 1)
        if (close < 0) return null
        attributes.push({ name, value: decodeEntities(buf.slice(i + 1, close)) })
        i = close + 1
      } else if (q === '{') {
        const r = this.exprAt(i)
        if (!r) return null
        if (r.code) {
          const c = constantOf(r.code.node)
          attributes.push(c !== undefined ? { name, value: c as Json } : { name, code: r.code })
        }
        i = r.end
      } else {
        const v = /^[^\s/>]+/.exec(buf.slice(i, i + 200))
        if (!v || i + v[0].length >= buf.length) return null
        attributes.push({ name, value: v[0] })
        i += v[0].length
      }
    }
  }

  /** A tag that goes from here to `end`. */
  private open(name: string, attributes: Attribute[], selfClosing: boolean, end: number) {
    const from = this.pos
    this.pos = end
    const above = this.stack[this.stack.length - 1]
    // <circle …> without its "/": the next shape stands beside it, not in it.
    if (SVG[above.tag] === 'leaf' && !INSIDE_LEAF.has(name)) this.close(this.stack.length - 1, from)
    const drawing = (name === 'svg' && this.catalog.drawings) || this.inDrawing()
    const known = this.catalog.components.get(name)
    const spec = known?.internal ? undefined : known
    const prose = drawing || !Object.hasOwn(PROSE, name) ? undefined : PROSE[name]
    const shape = drawing && Object.hasOwn(SVG, name) ? SVG[name] : undefined
    const own = !spec && !prose && !shape && /^[A-Z]/.test(name) && this.emitter.declared.has(name)
    const type = spec || shape || own ? name : name === 'Fragment' ? 'Fragment' : prose ? prose.as : 'Unknown'
    const children: Inside = spec
      ? spec.children
      : shape
        ? shape === 'text'
          ? 'text'
          : 'shapes'
        : prose
          ? prose.children
          : drawing
            ? 'shapes'
            : 'flow'
    const id = this.newId()
    this.program.spots.set(id, { from, open: end, close: end, to: end })
    // The search for a picture starts now, long before the picture is drawn.
    for (const a of attributes)
      if ('value' in a && typeof a.value === 'string' && spec?.lookup?.[a.name])
        this.onQuery?.(spec.lookup[a.name], { find: a.value })
    const plain = attributes.map((a) =>
      'value' in a ? a : 'name' in a ? { name: a.name, node: a.code.node } : { node: a.code.node },
    )

    if (own) {
      // A component the program defined itself: const Pair = ({ a }) => <Row>…</Row>
      const component = { type: 'Component', start: this.pos, end: this.pos }
      const props = attributes.map((a) =>
        'value' in a
          ? `${JSON.stringify(a.name)}: ${JSON.stringify(a.value)}`
          : 'name' in a
            ? `${JSON.stringify(a.name)}: ${a.code.js}`
            : `...${a.code.js}`,
      )
      this.program.elements.set(id, { type: name, attributes: plain, component })
      this.node({ k: 'expr', id, js: this.emitter.component(id, name, props, component, !selfClosing) })
      this.newCode = true
    } else {
      let props: Prop[] = attributes.map((a) =>
        'value' in a ? { n: a.name, v: a.value } : 'name' in a ? { n: a.name, js: a.code.js } : { js: a.code.js },
      )
      if (type === 'Unknown') {
        const why =
          drawing && !/^[A-Z]/.test(name)
            ? `<${name}> cannot be used in a drawing`
            : `There is no component called <${name}>`
        this.error('unknown-component', why)
        props = [{ n: 'why', v: why }]
      } else if (props.some((p) => 'js' in p)) this.newCode = true
      this.program.elements.set(id, { type, attributes: type === 'Unknown' ? [] : plain })
      this.node({ k: 'el', id, type, props })
    }
    this.addAtom(id)
    if (selfClosing || children === 'none') return
    this.stack.push(this.container(id, name, children))
  }

  /** A closing tag that goes from `from` to here. */
  private closeTag(name: string, from: number) {
    const tag = name === '' ? 'Fragment' : name
    for (let i = this.stack.length - 1; i > 0; i--) {
      if (this.stack[i].tag !== tag) continue
      // Whatever is still open in it ends where this tag begins.
      while (this.stack.length > i + 1) this.close(this.stack.length - 1, from)
      this.close(i, from, this.pos)
      return
    }
    // A closing tag for something that never holds children, e.g. </Stat>: harmless.
  }

  private close(index: number, at: number, to = at) {
    const c = this.stack[index]
    c.closed = true
    Object.assign(this.program.spots.get(c.id)!, { close: at, to })
    this.touch(c)
    this.stack.length = index
  }

  // --- Expressions -----------------------------------------------------------

  private expression(): boolean {
    const from = this.pos
    const r = this.exprAt(from)
    if (!r) return this.giveUp()
    this.pos = r.end
    if (r.code) {
      const id = this.newId()
      this.program.spots.set(id, { from, open: from + 1, close: r.end - 1, to: r.end })
      const c = constantOf(r.code.node)
      // A reference in it, [^3], is for the runtime to look up, and so is a formula.
      if (typeof c === 'number' || (typeof c === 'string' && !c.includes('[^') && !formulasIn(c).length))
        this.node({ k: 'text', id, value: String(c) })
      else {
        this.program.shown.set(id, r.code.node)
        this.node({ k: 'expr', id, js: r.code.js })
        this.newCode = true
      }
      this.addAtom(id)
    }
    return true
  }

  /**
   * Read "{ ... }" starting at `start`. A "}" only ends the expression if what comes
   * before it parses, so strings, templates and nested braces need no special care.
   */
  private exprAt(start: number): { end: number; code: Code | null } | null {
    let memo = this.memo.get(start)
    if (!memo) this.memo.set(start, (memo = { next: start + 1 }))
    if (memo.done) return memo.done
    for (;;) {
      const close = this.buf.indexOf('}', memo.next)
      if (close < 0) break
      memo.next = close + 1
      const src = this.buf.slice(start + 1, close)
      const bare = src.replace(/\/\*[\s\S]*?\*\//g, '').trim()
      if (bare === '') return (memo.done = { end: close + 1, code: null })
      try {
        const spread = bare.startsWith('...')
        const text = spread ? bare.slice(3) : src
        const node = parseExpression(text)
        const js = this.emitter.expression(text, node)
        if (this.onQuery) findQueries(node, this.onQuery)
        return (memo.done = { end: close + 1, code: spread ? { node, js, spread } : { node, js } })
      } catch (err) {
        const problem = toProblem(err)
        if (problem.refused) return (memo.done = this.badExpr(close, start, problem))
        if (memo.suspect === undefined && isBalanced(src)) {
          memo.suspect = close
          memo.error = problem
        }
      }
    }
    // The braces matched but the code does not parse, and more text followed: it is broken, not unfinished.
    if (
      memo.suspect !== undefined &&
      (this.ended || this.buf.length - memo.suspect > 240 || /\n\s*\n/.test(this.buf.slice(memo.suspect)))
    ) {
      return (memo.done = this.badExpr(memo.suspect, start, memo.error!))
    }
    return null
  }

  private badExpr(close: number, start: number, problem: SyntaxProblem): { end: number; code: Code } {
    this.error('bad-expression', problem.message, start + 1 + problem.at)
    return {
      end: close + 1,
      code: { node: { type: 'Bad', start: 0, end: 0 }, js: `$bad(${JSON.stringify(problem.message)})` },
    }
  }

  // --- Scripts ---------------------------------------------------------------

  private inScript(): boolean {
    const end = this.buf.indexOf('</script', this.pos)
    if (end < 0) {
      this.statements(this.buf.length, false)
      return false
    }
    const close = this.buf.indexOf('>', end)
    if (close < 0 && !this.ended) return false
    this.statements(end, true)
    this.script = null
    this.pos = close < 0 ? this.buf.length : close + 1
    return true
  }

  /** Send each statement as soon as the line after it shows that it is complete. */
  private statements(limit: number, final: boolean) {
    const s = this.script!
    for (;;) {
      const nl = this.buf.indexOf('\n', s.search)
      if (nl < 0 || nl >= limit) break
      const chunk = this.buf.slice(s.from, nl)
      const after = this.buf.slice(nl, limit).trimStart()
      const terminated = /;\s*$/.test(chunk)
      if (chunk.trim() !== '' && !terminated && after === '' && !final) return
      s.search = nl + 1
      if (chunk.trim() === '') {
        s.from = nl + 1
        continue
      }
      if (!terminated && CONTINUES.test(after)) continue
      const parsed = this.tryStatements(chunk, s.from)
      if (!parsed) continue
      this.sendStatements(parsed)
      s.from = nl + 1
    }
    this.pos = Math.max(this.pos, s.from)
    if (!final) return
    const rest = this.buf.slice(s.from, limit)
    if (rest.trim() === '') return
    const parsed = this.tryStatements(rest, s.from)
    if (parsed) {
      this.sendStatements(parsed)
      return
    }
    this.salvage(rest, s.from)
  }

  /** One statement is broken. Report it and keep the ones after it. */
  private salvage(code: string, offset: number) {
    try {
      parseStatements(code)
    } catch (err) {
      const p = err as SyntaxProblem
      this.error('bad-script', p.message, offset + p.at)
    }
    const lines = code.split('\n')
    for (let k = 1; k < lines.length; k++) {
      const parsed = this.tryStatements(lines.slice(k).join('\n'), offset)
      if (parsed) {
        this.sendStatements(parsed)
        return
      }
    }
  }

  private tryStatements(code: string, offset: number): (() => void)[] | null {
    let list: Node[]
    try {
      list = parseStatements(code)
    } catch {
      return null
    }
    return list.filter((s) => s.type !== 'EmptyStatement').map((node) => () => this.statement(code, node, offset))
  }

  private sendStatements(list: (() => void)[]) {
    for (const send of list) send()
  }

  private statement(code: string, node: Node, offset: number) {
    let s: Statement
    try {
      s = this.emitter.statement(code, node)
    } catch (err) {
      // It parses, but uses something that is not offered here. The statements around it are fine.
      const problem = toProblem(err)
      this.error('forbidden', problem.message, offset + problem.at)
      const names = declaredNames(node)
      for (const name of names) this.emitter.declared.set(name, 'const')
      s = { js: `$bad(${JSON.stringify(problem.message)})`, names }
      node = { type: 'EmptyStatement', start: 0, end: 0 }
    }
    this.ops.push({ op: 'stmt', at: this.stats.statements++, s })
    this.program.statements.push(node)
    this.newCode = true
    if (this.onQuery) findQueries(node, this.onQuery)
  }

  // --- Output ----------------------------------------------------------------

  private container(id: string, tag: string, children: Container['children']): Container {
    return { id, tag, children, raw: '', atoms: [], closed: false, dirty: false, sent: new Map() }
  }

  private touch(c: Container) {
    this.dirty.add(c)
  }

  private newId(): string {
    return 'n' + ++this.counter
  }

  private node(node: ProgramNode) {
    this.stats.nodes++
    this.ops.push({ op: 'node', node })
  }

  private addAtom(id: string) {
    const c = this.stack[this.stack.length - 1]
    c.raw += atom(c.atoms.length)
    c.atoms.push(id)
    this.touch(c)
  }

  /** Re-read a container's text and send the nodes that differ from last time. */
  private emit(c: Container) {
    const md: Md[] =
      c.children === 'shapes'
        ? c.atoms.map((_, i) => ({ t: 'atom', i }))
        : c.children === 'text'
          ? parsePlain(c.raw)
          : c.children === 'inline'
            ? parseInline(c.raw.replace(/\s+/g, ' ').trim(), c.closed)
            : parseBlocks(c.raw, c.closed)
    const next = new Map<string, string>()
    this.place(c.id, md, c, next)
    const gone = [...c.sent.keys()].filter((id) => !next.has(id) && !id.endsWith(':kids'))
    if (gone.length) this.ops.push({ op: 'del', ids: gone })
    c.sent = next
  }

  private place(parent: string, list: Md[], c: Container, next: Map<string, string>) {
    const kids: string[] = []
    list.forEach((m, i) => {
      if (m.t === 'atom') {
        if (c.atoms[m.i]) kids.push(c.atoms[m.i])
        return
      }
      if (m.t === 'gap' && m.v === '\n' && [list[i - 1], list[i + 1]].some((a) => this.isComponent(a, c))) return
      const id = `${parent}.${i}`
      kids.push(id)
      const print = m.t === 'el' ? 'e' + m.type + JSON.stringify(m.attrs ?? {}) : m.t[0] + m.v
      next.set(id, print)
      if (c.sent.get(id) !== print) {
        if (m.t === 'gap') this.node({ k: 'text', id, value: m.v, gap: true })
        else if (m.t === 'text') this.node({ k: 'text', id, value: m.v })
        else if (m.type === 'a' && !m.attrs) {
          this.error('bad-link', 'An address in a Markdown link cannot have an expression in it. Use <Link to={…}>')
          this.node({ k: 'el', id, type: 'Fragment', props: [] })
        } else
          this.node({ k: 'el', id, type: m.type, props: Object.entries(m.attrs ?? {}).map(([n, v]) => ({ n, v })) })
      }
      if (m.t === 'el') this.place(id, m.kids, c, next)
    })
    const print = kids.join(' ')
    next.set(parent + ':kids', print)
    if (c.sent.get(parent + ':kids') !== print) {
      this.ops.push({ op: 'kids', id: parent, kids })
      this.program.kids.set(parent, kids)
    }
  }

  /** Never text, whatever happens. */
  private isComponent(m: Md | undefined, c: Container): boolean {
    const type = m?.t === 'atom' ? this.program.elements.get(c.atoms[m.i])?.type : undefined
    return type !== undefined && (this.catalog.components.has(type) || type === 'svg')
  }

  private error(code: string, message: string, at?: number) {
    this.diagnostics.push({ level: 'error', code, message, at: at ?? this.pos })
  }

  private warn(code: string, message: string) {
    this.diagnostics.push({ level: 'warn', code, message, at: this.pos })
  }
}

/** Lower-case HTML names we recognise as tags (and refuse) instead of showing them as text. */
const HTML_LIKE = new Set([
  'a',
  'img',
  'iframe',
  'object',
  'embed',
  'style',
  'link',
  'input',
  'button',
  'form',
  'svg',
  'video',
  'audio',
  'canvas',
  'table',
  'main',
  'header',
  'footer',
  'article',
  'label',
  'select',
  'textarea',
])

/** The next line starts like this: the statement above it goes on. */
const CONTINUES = /^(?:[.?+\-*/%&|=<>,:)\]}([`]|\/\/|$)/

/** Do all brackets and quotes match, ignoring what is inside strings and comments? */
function isBalanced(src: string): boolean {
  let depth = 0
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]
    if (ch === '"' || ch === "'" || ch === '`') {
      let j = i + 1
      while (j < src.length && src[j] !== ch) j += src[j] === '\\' ? 2 : 1
      if (j >= src.length) return false
      i = j
    } else if (ch === '(' || ch === '[' || ch === '{') depth++
    else if (ch === ')' || ch === ']' || ch === '}') depth--
    if (depth < 0) return false
  }
  return depth === 0
}

/** A constant attribute as if it had been written as an expression. */
const literal = (value: Json): Node =>
  typeof value === 'object' && value !== null
    ? { type: 'Literal', start: 0, end: 0, value: JSON.stringify(value) }
    : { type: 'Literal', start: 0, end: 0, value }
