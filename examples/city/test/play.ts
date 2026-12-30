import assert from 'node:assert/strict'
import {
  checkParams,
  type Diagnostic,
  defineCatalog,
  loadEngine,
  loadLayout,
  type ProgramOp,
  Runtime,
  type UiNode,
  UiSession,
  UiStore,
} from '@openagentui/core'
import { timeByWork } from '../../../packages/core/test/clock.ts'
import { cityCatalog, type Kind } from '../shared/catalog.ts'
import { sampleCity } from '../shared/sample/data.ts'

const engine = await loadEngine()
await loadLayout()
timeByWork()

/** Everything that is drawn, from the top. */
export function* walk(store: UiStore, id = 'root'): Generator<UiNode> {
  const n = store.get(id)
  if (!n) return
  yield n
  for (const kid of n.kids) yield* walk(store, kid)
}

/** Draws an answer on the sample data of a sort of page, the way the page does while a model writes it. */
export function play(language: string, source: string, base?: string, kind?: Kind) {
  const { ontology, query } = (kind?.sample ?? sampleCity)(language)
  const catalog = defineCatalog(cityCatalog(ontology, language, kind))
  const store = new UiStore()
  let program: ProgramOp[] = []
  let problems: Diagnostic[] = []
  const runtime = new Runtime({
    catalog,
    engine,
    onUi: (ops) => store.apply(ops),
    onNeedData(key, name, params) {
      assert.equal(checkParams(catalog.sources.get(name)!.params, params), null, `${name} ${JSON.stringify(params)}`)
      runtime.setData(key, { value: query(name, params as never) })
    },
    onDiagnostics: (list) => (problems = list),
    defer: () => {},
  })
  const settle = () => {
    for (let i = 0; i < 4; i++) runtime.flush()
  }
  const run = (text: string, on?: string) => {
    const s = new UiSession({
      catalog,
      base: on,
      onProgram(ops, fresh) {
        program = fresh ? [...ops] : [...program, ...ops]
        if (fresh) runtime.replace(ops)
        else runtime.apply(ops)
      },
    })
    for (let i = 0; i < text.length; i += 5) s.push(text.slice(i, i + 5))
    const r = s.end()
    settle()
    return r
  }
  if (base) run(base)
  const result = run(source, base)
  return { store, runtime, settle, result, program, problems: () => problems }
}

/** Nothing went wrong, nothing is missing, and no number was made up. */
export function drawsWell({ store, result, problems }: ReturnType<typeof play>) {
  assert.deepEqual(result.failed, [])
  assert.deepEqual(result.diagnostics, [])
  assert.deepEqual(problems(), [])
  const nodes = [...walk(store)]
  assert.ok(nodes.length > 4)
  for (const n of nodes) {
    assert.notEqual(n.type, '#hole')
    assert.equal(n.props.$error, undefined, JSON.stringify(n.props))
    assert.equal(n.props.$pending, undefined, JSON.stringify(n.props))
    if (n.type === 'Stat')
      assert.notEqual((n.props.$meta as any)?.value?.origin, 'literal', `${n.props.label} has no source`)
    if (n.text !== undefined) assert.doesNotMatch(n.text, /undefined|NaN|\[object|—/)
  }
}
