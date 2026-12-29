import { DEFAULT_LANGUAGE, inLanguage, type Text } from './language.ts'
import { type Json, ROOT } from './types.ts'

/**
 * The catalog is the contract between the model, the compiler and the renderer:
 * which components exist, which props they take, which data can be read and which
 * actions can be asked for. Whoever uses the library registers their own.
 *
 * Every text in it may be given in several languages, see `Text`.
 */
export interface ComponentSpec<T extends Text = Text> {
  /** Props in TypeScript syntax, e.g. "label: string; tone?: 'good' | 'bad'". */
  props?: string
  /** One or two sentences for the model: what it is, and when to use it. */
  desc: T
  /**
   * none   - no children, a missing "/>" is repaired
   * inline - a label: text stays on one line
   * flow   - anything, text is laid out as paragraphs (default)
   * a list - only these components, each of them directly in it: ['Tab']. 'svg' in it stands for a drawing
   */
  children?: 'none' | 'inline' | 'flow' | string[]
  /** The only components it may stand directly in, when it makes no sense elsewhere. 'root' is the top level. */
  parents?: string[]
  /** Shown to the model as is. */
  example?: T
  /** Props that state facts. A number the model writes into one of these by itself has no source. */
  facts?: string[]
  /**
   * Props that say what to look up, and under which name: { find: '$pictures' }. The app gets to
   * read "$pictures" with { find: 'red panda' } as soon as that is written, before the component
   * itself is there. The component gets the answer from useLookup().
   */
  lookup?: Record<string, `$${string}`>
  /** Rows that have to differ, as they would be drawn in one place otherwise. The model gets to know when they do not. */
  distinct?: DistinctRows[]
  /** Fields that rows have to have, as there is nothing to draw otherwise. The model gets to know when they do not. */
  needs?: NeededFields[]
}

/**
 * All but `rows` are props that name fields. A chart of columns has one for every x, or for every x and group:
 * { rows: 'data', by: ['x'], also: 'group', value: 'y', when: { type: ['column', 'bar'] }, unless: 'stack' }
 */
export interface DistinctRows {
  /** The prop with the list. */
  rows: string
  /** What tells its rows apart. All of these have to be given. */
  by: string[]
  /** What may do so as well, unless there are several measures. If it is not given, the model gets to know that it would help. */
  also?: string
  /** The numbers that are drawn. A row without one is not in anybody's way. */
  value: string
  /** Only if these props have one of these values. */
  when?: Record<string, string[]>
  /** Not if this prop is set. */
  unless?: string
  /** A line runs through the rows, in their order. Where it runs back, they are other points of it, see `runsBack`. */
  curve?: boolean
}

/** A chart with names below and numbers beside them: { rows: 'data', names: ['x', 'group'], numbers: ['y'] } */
export interface NeededFields {
  /** The prop with the list. */
  rows: string
  /** Props that name a field, or several. */
  names?: string[]
  /** Those where it has to have numbers in it. */
  numbers?: string[]
  /** Those of which one is enough, as the others may be names. The first is the one to ask for. */
  either?: string[]
  /** `names` and `numbers` are the fields themselves. No prop can choose others. */
  fixed?: boolean
  /**
   * No number may be below zero, because it is drawn as a size, and a slice of a pie cannot be smaller than nothing. This is
   * what the model reads then: 'Use type="column" instead'
   */
  belowZero?: string
  /** Only if these props have one of these values. */
  when?: Record<string, string[]>
}

/**
 * The first of these numbers that is below zero. What is left over from fractions does not count: 0.3 - 0.2 - 0.1 is a little
 * less than nothing for a computer.
 */
export function belowZero(numbers: readonly number[]): number | undefined {
  const there = numbers.filter(Number.isFinite)
  const most = there.reduce((so, n) => Math.max(so, Math.abs(n)), 0)
  return there.find((n) => n < -1e-12 * most)
}

/**
 * Whether numbers rise for a while and fall for a while, such as 0, 1, 2, 1, 0: a curve that runs back, as the one of a
 * magnet does. Several rows for the same number look otherwise: 1, 1, 2, 2 or 1, 2, 3, 1, 2, 3.
 */
export function runsBack(values: readonly unknown[]): boolean {
  const ways = values.slice(1).flatMap((v, i) => Math.sign(Number(v) - Number(values[i])) || [])
  return new Set(ways).size > 1 && ways.every((way, i) => way === ways[i - 1] || way === ways[i + 1])
}

export interface FieldSpec<T extends Text = Text> {
  type: 'string' | 'number' | 'boolean' | 'string[]' | 'number[]'
  /** What people call it. Tables and charts use it as the default heading. */
  label?: T
  unit?: T
  /** The only values it can have, when there are few. */
  values?: string[]
}

export interface SourceSpec<T extends Text = Text> {
  desc: T
  /** What people call it, for showing where a number came from. */
  label?: T
  /** Fields of one row. */
  fields: Record<string, FieldSpec<T>>
  /** Accepted parameters, in TypeScript syntax. */
  params?: string
}

export interface ActionSpec<T extends Text = Text> {
  desc: T
  /** What it takes, in TypeScript syntax. Anything else is refused, and without this it takes nothing. */
  params?: string
}

export interface CatalogInput<T extends Text = Text> {
  /** Which language to speak: "en" (default), "zh-CN". It goes for the prompt, for messages and for how numbers look. */
  language?: string
  components: Record<string, ComponentSpec<T>>
  sources?: Record<string, SourceSpec<T>>
  actions?: Record<string, ActionSpec<T>>
  /** Whether the model may draw with <svg> where no component fits. It may, unless this is false. */
  drawings?: boolean
  /**
   * Whether the model may write whole HTML pages for what nothing else can do, such as 3D and
   * sound. They run in a frame of their own without a network. Off unless this is true.
   */
  frames?: boolean
  /**
   * What to make of a number the model writes down by itself.
   * mark  - show that nothing backs it up, and have the model correct it (default where there are data sources)
   * allow - take it as the model's own knowledge, as in a chat
   */
  unsourced?: 'mark' | 'allow'
}

export interface CompiledComponent extends ComponentSpec<string> {
  name: string
  /** Made by the compiler, and nothing a model can write as a tag. */
  internal?: true
  /** How what is between the tags is read. */
  children: 'none' | 'inline' | 'flow'
  /** The only components that may stand directly in it. */
  only?: string[]
  types: Map<string, PropType>
}

export interface Catalog {
  language: string
  components: Map<string, CompiledComponent>
  sources: Map<string, SourceSpec<string>>
  /** Names of what components look up by themselves. */
  lookups: Set<string>
  actions: Map<string, ActionSpec<string>>
  drawings: boolean
  frames: boolean
  unsourced: 'mark' | 'allow'
}

export function defineCatalog(given: CatalogInput): Catalog {
  const input = localize(given)
  const components = new Map<string, CompiledComponent>()
  for (const [name, spec] of Object.entries(input.components)) {
    if (!/^[A-Z][A-Za-z0-9]*$/.test(name)) throw new Error(`Component names start with a capital letter: ${name}`)
    const { children = 'flow' } = spec
    const inside = Array.isArray(children) ? { children: 'flow' as const, only: children } : { children }
    components.set(name, { ...spec, ...inside, name, types: parseFields(spec.props ?? '') })
  }
  for (const { name, only, parents, distinct = [], needs = [], types } of components.values()) {
    const unknown =
      only?.find((n) => !components.has(n) && !(n === 'svg' && input.drawings !== false)) ??
      parents?.find((n) => n !== ROOT && !components.has(n))
    if (unknown !== undefined) throw new Error(`${name}: there is no component called "${unknown}"`)
    if (only?.length === 0 || parents?.length === 0) throw new Error(`${name}: a list of components cannot be empty`)
    const props = [
      ...distinct.flatMap((d) => [...d.by, d.also, d.value, d.unless]),
      ...needs.flatMap(({ names = [], numbers = [], either = [], fixed }) =>
        fixed ? either : [...names, ...numbers, ...either],
      ),
      ...[...distinct, ...needs].flatMap(({ rows, when = {} }) => [rows, ...Object.keys(when)]),
    ]
    const missing = props.find((prop) => prop && !types.has(prop))
    if (missing !== undefined) throw new Error(`${name}: there is no prop called "${missing}"`)
  }
  // What stands in ```html run becomes one of these.
  if (input.frames)
    components.set('Frame', {
      name: 'Frame',
      desc: '',
      children: 'none',
      internal: true,
      types: parseFields('title?: string; height?: number; code?: string; lines?: number'),
    })
  const sources = new Map(Object.entries(input.sources ?? {}))
  const actions = new Map(Object.entries(input.actions ?? {}))
  for (const action of actions.values()) parseFields(action.params ?? '') // a typo shows now and not at the first click
  return {
    language: input.language!,
    components,
    sources,
    lookups: new Set([...components.values()].flatMap((c) => Object.values(c.lookup ?? {}))),
    actions,
    drawings: input.drawings ?? true,
    frames: input.frames ?? false,
    unsourced: input.unsourced ?? (sources.size ? 'mark' : 'allow'),
  }
}

/** Combine catalogs, later ones win. Lets an app add its own components to a standard set. */
export function mergeCatalogs(...inputs: CatalogInput[]): CatalogInput {
  const last = <K extends 'language' | 'drawings' | 'frames' | 'unsourced'>(key: K): Pick<CatalogInput, K> => {
    const value = inputs.findLast((i) => i[key] !== undefined)?.[key]
    return (value === undefined ? {} : { [key]: value }) as Pick<CatalogInput, K>
  }
  return {
    ...last('language'),
    components: Object.assign({}, ...inputs.map((i) => i.components)),
    sources: Object.assign({}, ...inputs.map((i) => i.sources ?? {})),
    actions: Object.assign({}, ...inputs.map((i) => i.actions ?? {})),
    ...last('drawings'),
    ...last('frames'),
    ...last('unsourced'),
  }
}

/** The same catalog with every text in its own language. */
export function localize(input: CatalogInput): CatalogInput<string> {
  const language = input.language ?? DEFAULT_LANGUAGE
  const say = (text: Text | undefined) => (text === undefined ? undefined : inLanguage(text, language))
  const each = <A, B>(list: Record<string, A> | undefined, change: (a: A) => B): Record<string, B> =>
    Object.fromEntries(Object.entries(list ?? {}).map(([name, a]) => [name, change(a)]))
  return {
    ...input,
    language,
    components: each(input.components, (c) => ({ ...c, desc: say(c.desc)!, example: say(c.example) })),
    sources: each(input.sources, (s) => ({
      ...s,
      desc: say(s.desc)!,
      label: say(s.label),
      fields: each(s.fields, (f) => ({ ...f, label: say(f.label), unit: say(f.unit) })),
    })),
    actions: each(input.actions, (a) => ({ ...a, desc: say(a.desc)! })),
  }
}

// --- Prop types ------------------------------------------------------------

export type PropType = { optional: boolean; of: TypeExpr }

export type TypeExpr =
  | { t: 'string' | 'number' | 'boolean' | 'any' | 'function' | 'url' }
  | { t: 'literal'; value: string | number | boolean }
  | { t: 'array'; of: TypeExpr }
  | { t: 'object'; fields: Map<string, PropType> }
  | { t: 'union'; of: TypeExpr[] }

/** Parses the small subset of TypeScript used in catalogs. Throws on a typo, at startup. */
export function parseFields(source: string): Map<string, PropType> {
  const p = new TypeParser(source)
  const fields = p.fields('')
  return fields
}

class TypeParser {
  private readonly src: string
  private pos = 0
  constructor(src: string) {
    this.src = src
  }

  fields(until: string): Map<string, PropType> {
    const out = new Map<string, PropType>()
    for (;;) {
      this.ws()
      while (this.eat(';') || this.eat(',')) this.ws()
      if (this.pos >= this.src.length || (until && this.src[this.pos] === until)) return out
      const name = this.word()
      if (!name) throw this.fail('a prop name')
      this.ws()
      const optional = this.eat('?')
      this.ws()
      if (!this.eat(':')) throw this.fail('":"')
      out.set(name, { optional, of: this.union() })
    }
  }

  private union(): TypeExpr {
    this.ws()
    this.eat('|')
    const parts = [this.postfix()]
    for (;;) {
      this.ws()
      if (!this.eat('|')) break
      parts.push(this.postfix())
    }
    return parts.length === 1 ? parts[0] : { t: 'union', of: parts }
  }

  private postfix(): TypeExpr {
    let type = this.primary()
    while (this.src.startsWith('[]', this.pos)) {
      this.pos += 2
      type = { t: 'array', of: type }
    }
    return type
  }

  private primary(): TypeExpr {
    this.ws()
    const ch = this.src[this.pos]
    if (ch === "'" || ch === '"') {
      const end = this.src.indexOf(ch, this.pos + 1)
      if (end < 0) throw this.fail('a closing quote')
      const value = this.src.slice(this.pos + 1, end)
      this.pos = end + 1
      return { t: 'literal', value }
    }
    if (ch === '{') {
      this.pos++
      const fields = this.fields('}')
      if (!this.eat('}')) throw this.fail('"}"')
      return { t: 'object', fields }
    }
    if (ch === '(') {
      // Either a function type or a parenthesised union.
      const close = this.matching('(', ')')
      const after = this.src.slice(close + 1).match(/^\s*=>\s*/)
      if (after) {
        this.pos = close + 1 + after[0].length
        this.postfix() // the return type carries no information here
        return { t: 'function' }
      }
      this.pos++
      const inner = this.union()
      this.ws()
      if (!this.eat(')')) throw this.fail('")"')
      return inner
    }
    const num = this.src.slice(this.pos).match(/^-?\d+(\.\d+)?/)
    if (num) {
      this.pos += num[0].length
      return { t: 'literal', value: Number(num[0]) }
    }
    const word = this.word()
    switch (word) {
      case 'string':
      case 'number':
      case 'boolean':
      case 'any':
      case 'url': // an address, taken from the data as it is
        return { t: word }
      case 'true':
      case 'false':
        return { t: 'literal', value: word === 'true' }
      case 'void':
      case 'unknown':
        return { t: 'any' }
      default:
        throw this.fail(`a known type instead of "${word}"`)
    }
  }

  private matching(open: string, close: string): number {
    let depth = 0
    for (let i = this.pos; i < this.src.length; i++) {
      if (this.src[i] === open) depth++
      else if (this.src[i] === close && --depth === 0) return i
    }
    throw this.fail(`"${close}"`)
  }

  private word(): string {
    const m = this.src.slice(this.pos).match(/^[A-Za-z_$][\w$]*/)
    if (!m) return ''
    this.pos += m[0].length
    return m[0]
  }

  private ws() {
    while (/\s/.test(this.src[this.pos] ?? '')) this.pos++
  }

  private eat(ch: string): boolean {
    if (this.src[this.pos] !== ch) return false
    this.pos++
    return true
  }

  private fail(expected: string): Error {
    return new Error(
      `Catalog type syntax: expected ${expected} at "${this.src.slice(this.pos, this.pos + 24)}" in "${this.src}"`,
    )
  }
}

export type Coerced = { ok: true; value: unknown } | { ok: false }

/**
 * Bend a value into the declared type, or refuse it. A refused prop is dropped and
 * the component falls back to its default, so one bad value never breaks a screen.
 * For the same reason a list only loses its bad entries. With `whole`, they spoil all of it.
 */
export function coerce(type: TypeExpr, value: unknown, whole = false): Coerced {
  switch (type.t) {
    case 'any':
      return { ok: true, value }
    case 'string':
      if (typeof value === 'string') return { ok: true, value }
      if (typeof value === 'number' || typeof value === 'boolean') return { ok: true, value: String(value) }
      return { ok: false }
    case 'url':
      return typeof value === 'string' &&
        /^(https?:\/\/|\/(?![/\\])|data:image\/(png|jpeg|gif|webp|avif);)/i.test(value.trim())
        ? { ok: true, value: value.trim() }
        : { ok: false }
    case 'number': {
      if (typeof value === 'number') return { ok: true, value }
      if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value)))
        return { ok: true, value: Number(value) }
      return { ok: false }
    }
    case 'boolean':
      if (typeof value === 'boolean') return { ok: true, value }
      if (value === 'true' || value === 'false') return { ok: true, value: value === 'true' }
      return { ok: false }
    case 'function':
      return typeof value === 'object' && value !== null && '$h' in value ? { ok: true, value } : { ok: false }
    case 'literal':
      return value === type.value || String(value) === String(type.value)
        ? { ok: true, value: type.value }
        : { ok: false }
    case 'array': {
      if (!Array.isArray(value)) return { ok: false }
      const out: unknown[] = []
      for (const item of value) {
        const r = coerce(type.of, item, whole)
        if (r.ok) out.push(r.value)
        else if (whole) return { ok: false }
      }
      return out.length || value.length === 0 ? { ok: true, value: out } : { ok: false }
    }
    case 'object': {
      if (typeof value !== 'object' || value === null || Array.isArray(value)) return { ok: false }
      const out: Record<string, unknown> = { ...(value as Record<string, unknown>) }
      for (const [name, field] of type.fields) {
        if (!(name in out) || out[name] === undefined || out[name] === null) {
          if (field.optional) continue
          return { ok: false }
        }
        const r = coerce(field.of, out[name], whole)
        if (r.ok) out[name] = r.value
        else if (field.optional && !whole) delete out[name]
        else return { ok: false }
      }
      return { ok: true, value: out }
    }
    case 'union': {
      // Prefer an exact match over a conversion: 3 stays a number in "string | number".
      for (const t of type.of) if (matches(t, value)) return coerce(t, value, whole)
      for (const t of type.of) {
        const r = coerce(t, value, whole)
        if (r.ok) return r
      }
      return { ok: false }
    }
  }
}

function matches(type: TypeExpr, value: unknown): boolean {
  switch (type.t) {
    case 'any':
      return true
    case 'literal':
      return value === type.value
    case 'array':
      return Array.isArray(value)
    case 'object':
      return typeof value === 'object' && value !== null && !Array.isArray(value) && !('$h' in value)
    case 'function':
      return typeof value === 'object' && value !== null && '$h' in value
    case 'union':
      return type.of.some((t) => matches(t, value))
    case 'url':
      return typeof value === 'string'
    default:
      return typeof value === type.t
  }
}

/** Check request parameters against a declared shape. Returns a readable reason, or null when fine. */
export function checkParams(spec: string | undefined, params: Json): string | null {
  const fields = parseFields(spec ?? '')
  if (typeof params !== 'object' || params === null || Array.isArray(params)) return 'parameters must be an object'
  for (const key of Object.keys(params)) if (!fields.has(key)) return `unknown parameter "${key}"`
  for (const [name, field] of fields) {
    const value = (params as Record<string, Json>)[name]
    if (value === undefined || value === null) {
      if (!field.optional) return `missing parameter "${name}"`
    } else if (!coerce(field.of, value).ok) return `parameter "${name}" has the wrong type`
  }
  return null
}

/**
 * What an action gets: the parameters in their declared types, or the reason why it gets nothing.
 * Nothing is left out on the way, because an order without one of its lines is a different order.
 */
export function coerceParams(spec: string | undefined, params: Json): { params: Json } | { wrong: string } {
  const wrong = checkParams(spec, params)
  if (wrong) return { wrong }
  const given = params as Record<string, Json>
  const out: Record<string, unknown> = {}
  for (const [name, field] of parseFields(spec ?? '')) {
    if (given[name] === undefined || given[name] === null) continue
    const r = coerce(field.of, given[name], true)
    if (!r.ok) return { wrong: `parameter "${name}" has the wrong type` }
    out[name] = r.value
  }
  return { params: out as Json }
}
