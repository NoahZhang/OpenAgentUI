import { type Catalog, defineCatalog, Runtime } from '@openagentui/core'
import type { StreamCompiler } from '@openagentui/core/compiler'
import type { FromRuntime, ToRuntime } from './protocol.ts'

type Compiler = typeof StreamCompiler
let compiling: Promise<Compiler> | undefined
/** Async, because some bundlers do not reject when a file is missing, but throw. */
const loadCompiler = async (): Promise<Compiler> => (await import('@openagentui/core/compiler')).StreamCompiler

/** Wraps a Runtime behind messages. Used by the worker and by the in-process fallback. */
export function hostRuntime(send: (m: FromRuntime) => void): (m: ToRuntime) => void {
  let runtime: Runtime | null = null
  let catalog: Catalog
  let told = '{}'
  let version: number | undefined
  // Only whoever hands over documents needs the compiler. What comes while it loads has to wait.
  let Compiler: Compiler | undefined
  let compiler: StreamCompiler | null = null
  let queue: ToRuntime[] | null = null

  const tellState = () => {
    const now = JSON.stringify(runtime?.state ?? {})
    if (now === told) return
    told = now
    send({ t: 'state', state: JSON.parse(now) })
  }

  const start = (m: Extract<ToRuntime, { t: 'init' }>) => {
    runtime?.dispose()
    told = '{}'
    compiler = null
    catalog = defineCatalog(m.catalog)
    const mine = new Runtime({
      catalog,
      locale: m.locale,
      limits: m.limits,
      state: m.state,
      defer: (run) =>
        void setTimeout(() => {
          if (!mine.behind) return // an event was faster
          send({ t: 'busy', on: true })
          try {
            run()
          } finally {
            send({ t: 'busy', on: false })
          }
        }, 0),
      onUi(ops) {
        send({ t: 'ui', ops })
        tellState()
      },
      onNeedData: (key, source, params) => send({ t: 'need', key, source, params }),
      onDropData: (keys) => send({ t: 'drop', keys }),
      onAction: (name, params) => send({ t: 'action', name, params }),
      onDiagnostics: (list) => send({ t: 'problems', list, version }),
      onMoving: (on) => send({ t: 'moving', on }),
    })
    runtime = mine
    send({ t: 'ready' })
  }

  const compile = (m: Extract<ToRuntime, { t: 'source' }>) => {
    const fresh = m.fresh || !compiler
    version = undefined
    if (fresh) compiler = new Compiler!({ catalog, onQuery: (source, params) => send({ t: 'ahead', source, params }) })
    const ops = [...compiler!.push(m.text), ...(m.end ? compiler!.end() : [])]
    if (fresh) runtime!.replace(ops)
    else runtime!.apply(ops)
  }

  const receive = (m: ToRuntime) => {
    if (queue && m.t !== 'ping') return void queue.push(m) // a slow network is not a program that got stuck
    if (m.t === 'init') return start(m)
    if (!runtime) return
    if (m.t === 'close') {
      runtime.dispose()
      runtime = null
    } else if (m.t === 'source') {
      if (Compiler) return compile(m)
      queue = [m]
      compiling ??= loadCompiler()
      compiling.then(
        (c) => {
          Compiler = c
          const waited = queue!
          queue = null
          for (const w of waited) receive(w)
        },
        (err) => {
          compiling = undefined
          queue = null
          send({ t: 'broken', why: err instanceof Error ? err.message : String(err) })
        },
      )
    } else if (m.t === 'program') {
      compiler = null
      version = m.version
      if (m.fresh) runtime.replace(m.ops)
      else runtime.apply(m.ops)
    } else if (m.t === 'data') runtime.setData(m.key, m.result)
    else if (m.t === 'pages') runtime.setPages(m.pages)
    else if (m.t === 'event') {
      runtime.event(m.h, m.args)
      runtime.flush() // answer a gesture right away
      tellState()
    } else if (m.t === 'frame') runtime.frame()
    else if (m.t === 'ping') send({ t: 'pong', n: m.n })
  }
  return receive
}
