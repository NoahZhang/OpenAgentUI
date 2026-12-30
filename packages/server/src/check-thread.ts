import { parentPort, workerData } from 'node:worker_threads'
import { checkDocument } from '@openagentui/core'
import type { FromThread, Job, ToThread } from './check.ts'

// The other end of check.ts, which starts this for one document and ends it.
const say = (m: FromThread) => parentPort!.postMessage(m)
const asked: ((m: Extract<ToThread, { t: 'data' }>) => void)[] = []
parentPort!.on('message', (m: ToThread) => {
  if (m.t === 'ping') say({ t: 'pong' })
  else asked[m.n](m)
})

say({ t: 'ready' })
const { source, options } = workerData as Job
const { problems } = await checkDocument(source, {
  ...options,
  read: (name, params) =>
    new Promise((done, fail) => {
      const n = asked.push(({ result }) => {
        if ('error' in result) fail(new Error(result.error))
        else done(JSON.parse(result.json))
      })
      say({ t: 'read', n: n - 1, source: name, params })
    }),
})
say({ t: 'done', problems })
