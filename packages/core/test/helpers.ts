import {
  type Catalog,
  type Diagnostic,
  defineCatalog,
  type Json,
  loadEngine,
  type ProgramOp,
  Runtime,
  StreamCompiler,
  type UiOp,
  UiStore,
} from '../src/index.ts'

export const catalog = defineCatalog({
  language: 'zh-CN',
  components: {
    Row: { desc: 'side by side' },
    Panel: { desc: 'a titled area', props: 'title?: string' },
    Stat: {
      desc: 'one number',
      props: "label: string; value: number | string; unit?: string; tone?: 'neutral' | 'good' | 'bad'",
      children: 'none',
    },
    Chart: { desc: 'a chart', props: "type: 'bar' | 'line'; data: any[]; x?: string; y?: string", children: 'none' },
    Slider: {
      desc: 'a slider',
      props: 'value: number; min?: number; max?: number; onChange: (v: number) => void',
      children: 'none',
    },
    Button: { desc: 'a button', props: 'onClick: () => void', children: 'inline' },
    Text: { desc: 'text', children: 'inline' },
  },
  sources: {
    District: {
      desc: 'districts',
      fields: {
        name: { type: 'string' },
        gdp: { type: 'number', label: 'GDP', unit: '亿元' },
        growth: { type: 'number' },
      },
      params: 'where?: { name?: string }',
    },
  },
  actions: { focus: { desc: 'focus a thing', params: 'name: string' } },
})

const engine = await loadEngine()

export const DISTRICTS = [
  { name: '临港区', gdp: 1120, growth: 5.8 },
  { name: '东湾区', gdp: 1085, growth: 5.1 },
  { name: '禾丰区', gdp: 870, growth: 4.6 },
]

export function harness(
  options: { data?: boolean | Record<string, unknown>; limits?: Record<string, number>; catalog?: Catalog } = {},
) {
  const used = options.catalog ?? catalog
  const store = new UiStore()
  const ui: UiOp[][] = []
  const actions: { name: string; params: Json }[] = []
  const needs: { key: string; source: string; params: Json }[] = []
  const dropped: string[] = []
  let diagnostics: Diagnostic[] = []
  const runtime = new Runtime({
    catalog: used,
    engine,
    onUi(ops, news) {
      ui.push(ops)
      store.apply(ops, news)
    },
    onNeedData(key, source, params) {
      needs.push({ key, source, params })
      if (options.data !== false)
        runtime.setData(key, {
          value: (params as { where?: { name?: string } }).where?.name
            ? DISTRICTS.filter((d) => d.name === (params as any).where.name)
            : DISTRICTS,
        })
    },
    onDropData: (keys) => dropped.push(...keys),
    onAction: (name, params) => actions.push({ name, params }),
    onDiagnostics: (list) => (diagnostics = list),
    limits: options.limits,
    defer: () => {},
  })
  return {
    runtime,
    store,
    ui,
    actions,
    needs,
    dropped,
    get diagnostics() {
      return diagnostics
    },
    /** Feed source text in the given pieces, drawing after each. */
    stream(pieces: string[]) {
      const c = new StreamCompiler({ catalog: used })
      for (const piece of pieces) {
        runtime.apply(c.push(piece))
        runtime.flush()
      }
      runtime.apply(c.end())
      runtime.flush()
      runtime.flush()
      return c
    },
    run(source: string) {
      return this.stream([source])
    },
    find(type: string, index = 0) {
      const hits = [...allNodes(store)].filter((n) => n.type === type)
      return hits[index]
    },
    fire(type: string, prop: string, args: unknown[] = [], index = 0) {
      const node = this.find(type, index)
      runtime.event((node.props[prop] as { $h: string }).$h, args)
      runtime.flush()
    },
  }
}

export function* allNodes(store: UiStore, id = 'root'): Generator<any> {
  const n = store.get(id)
  if (!n) return
  yield n
  for (const kid of n.kids) yield* allNodes(store, kid)
}

/** Deterministic pseudo-random numbers, so a failing split can be replayed. */
export function rng(seed: number) {
  return () => {
    seed |= 0
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function pieces(source: string, random: () => number, max = 12): string[] {
  const out: string[] = []
  for (let i = 0; i < source.length; ) {
    const n = 1 + Math.floor(random() * max)
    out.push(source.slice(i, i + n))
    i += n
  }
  return out
}

export type { ProgramOp }
