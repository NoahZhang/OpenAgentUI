import { Worker } from 'node:worker_threads'
import { type CheckOptions, type CheckResult, type Json, stuckAfter } from '@openagentui/core'

/** Milliseconds for all of it. A source that never answers must not keep a thread forever. */
const LONGEST = 60_000
/** So many at the same time. The next one waits, which only delays a repair: people have their answer by then. */
const MOST = 4

/** Without a word about where: whoever could tell does not answer any more. */
const STUCK =
  'This takes too long: the program did not come to an end and was closed. Look for a loop that never ends, or for one that copies long lists or writes them out in every round'

export interface Job {
  source: string
  options: Omit<CheckOptions, 'read'>
}
export type ToThread = { t: 'ping' } | { t: 'data'; n: number; result: { json: string } | { error: string } }
export type FromThread =
  | { t: 'ready' }
  | { t: 'pong' }
  | { t: 'read'; n: number; source: string; params: Json }
  | { t: 'done'; problems: string[] }

let busy = 0
const waiting: (() => void)[] = []

/**
 * Does what checkDocument() does, in a thread of its own. The sandbox stops a program that takes too long, but it only looks
 * at the clock between two steps, and a single step can be slow. Whoever shares a thread with such a program waits for
 * seconds, and on a server that is everybody. This thread is ended from outside. Every check gets a new one, which
 * takes a tenth of a second, so nothing is left of the program before.
 */
export async function checkInThread(
  source: string,
  options: CheckOptions,
  { patience = stuckAfter(options.limits), longest = LONGEST } = {},
): Promise<Pick<CheckResult, 'problems'>> {
  if (busy < MOST) busy++
  else await new Promise<void>((go) => waiting.push(go)) // whoever is done hands over the place
  try {
    return { problems: await run(source, options, patience, longest) }
  } finally {
    const next = waiting.shift()
    if (next) next()
    else busy--
  }
}

async function run(source: string, { read, ...options }: CheckOptions, patience: number, longest: number) {
  const thread = new Worker(new URL('./check-thread.ts', import.meta.url), {
    workerData: { source, options } satisfies Job,
    // The keys are in the environment, and a server may be started with scripts of its own. Neither belongs in there.
    env: {},
    execArgv: [],
  })
  const say = (m: ToThread) => thread.postMessage(m)
  let timer: ReturnType<typeof setInterval> | undefined
  try {
    return await new Promise<string[]>((done, fail) => {
      // Time is counted in steps. If the whole computer stood still, that is one of them, however long it took.
      const step = patience / 3
      let steps = 0
      let silent = -Infinity // starting is not the fault of the program
      timer = setInterval(() => {
        if (++silent >= 3) return done([STUCK])
        if (++steps * step > longest) return fail(new Error('An answer could not be checked: its data did not arrive'))
        say({ t: 'ping' })
      }, step)
      thread.on('message', (m: FromThread) => {
        silent = 0
        if (m.t === 'done') return done(m.problems)
        if (m.t !== 'read') return
        // As text, the way a page gets it: a date is one to the program here if it is one there.
        Promise.resolve()
          .then(() => read(m.source, m.params))
          .then((value) => ({ json: JSON.stringify(value) ?? 'null' }))
          .catch((err) => ({ error: err instanceof Error ? err.message : String(err) }))
          .then((result) => say({ t: 'data', n: m.n, result }))
      })
      thread.on('error', fail)
      thread.on('exit', (code) => fail(new Error(`The thread that checks an answer ended by itself (${code})`)))
    })
  } finally {
    clearInterval(timer)
    await thread.terminate()
  }
}
