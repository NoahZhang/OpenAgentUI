import assert from 'node:assert/strict'
import { type TestContext, test } from 'node:test'
import { compile, defineCatalog, type Limits } from '@openagentui/core'
import { hostRuntime } from '../src/host.ts'
import type { Envelope, FromRuntime, ToRuntime } from '../src/protocol.ts'
import { Surface } from '../src/surface.ts'

const CATALOG = {
  components: {
    Stat: { desc: 'one number', props: 'label: string; value: number', children: 'none' as const },
    Button: { desc: 'a button', props: 'onClick: () => void', children: 'inline' as const },
  },
}
const ops = (source: string) => compile(source, defineCatalog(CATALOG)).ops

/** Says what the test wants it to, instead of running anything. The interfaces in it count from one. */
class Scripted {
  static all: Scripted[] = []
  onmessage: ((e: { data: Envelope<FromRuntime> }) => void) | undefined
  ended = false
  readonly got: Envelope<ToRuntime>[] = []
  constructor() {
    Scripted.all.push(this)
  }
  postMessage(e: Envelope<ToRuntime>) {
    this.got.push(e)
  }
  terminate() {
    this.ended = true
  }
  say(id: number, m: FromRuntime) {
    this.onmessage?.({ data: { id, m } })
  }
  /** Comes as far as this in what it was told: everything about these interfaces is done. */
  answer(...ids: number[]) {
    for (const { id, m } of this.got.splice(0)) {
      if (!ids.includes(id)) continue
      if (m.t === 'init') this.say(id, { t: 'ready' })
      if (m.t === 'ping') this.say(id, { t: 'pong', n: m.n })
    }
  }
  /** The names in the programs it was given. */
  programs(): string[] {
    return this.got
      .flatMap(({ m }) => (m.t === 'program' ? [/label="(\w+)"|"label","v":"(\w+)"/.exec(JSON.stringify(m.ops))] : []))
      .map((x) => x?.[1] ?? x?.[2] ?? '?')
  }
}

/** A page with a worker, where time only passes when the test says so. */
function page(t: TestContext) {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  Scripted.all = []
  ;(globalThis as { Worker?: unknown }).Worker = Scripted
  const open: Surface[] = []
  t.after(() => {
    // One that never says a word would mean that there are no workers here at all.
    for (const w of Scripted.all) if (!w.ended) w.say(0, { t: 'busy', on: false })
    for (const s of open) s.close()
    t.mock.timers.tick(20_000) // an empty worker is kept for a while
    delete (globalThis as { Worker?: unknown }).Worker
  })
  const crashed: string[] = []
  return {
    crashed,
    /** An interface that shows this name. */
    show(name: string, limits?: Partial<Limits>): Surface {
      const surface = new Surface({ catalog: CATALOG, limits, onCrash: () => crashed.push(name) })
      open.push(surface)
      surface.program(ops(`<Stat label="${name}" value={1 + 1} />`), true)
      return surface
    },
    seconds: (n: number) => {
      for (let i = 0; i < n; i++) t.mock.timers.tick(1000)
    },
  }
}
const program = (name: string) => ops(`<Stat label="${name}" value={2 + 2} />`)

test('a program that gets stuck by itself is shut down, and only that one', (t) => {
  const { show, seconds, crashed } = page(t)
  const a = show('a')
  const b = show('b')
  const [worker] = Scripted.all
  worker.answer(1, 2) // both were taken in, and nobody waits for an answer
  worker.say(1, { t: 'busy', on: true })
  seconds(2)
  assert.equal(worker.ended, false, 'it may still come to an end')
  seconds(1)
  assert.equal(worker.ended, true)
  assert.deepEqual([a.mode, b.mode], ['crashed', 'starting'])
  assert.deepEqual(crashed, ['a'])
  assert.deepEqual(Scripted.all[1].programs(), ['b'], 'the other one starts again')
})

test('what takes long and comes to an end is left alone, however often', (t) => {
  const { show, seconds, crashed } = page(t)
  show('a')
  const [worker] = Scripted.all
  worker.answer(1)
  for (let i = 0; i < 5; i++) {
    worker.say(1, { t: 'busy', on: true })
    seconds(2)
    worker.say(1, { t: 'busy', on: false })
  }
  seconds(10)
  assert.equal(worker.ended, false)
  assert.deepEqual(crashed, [])
})

test('whoever allows longer calculations also waits longer for them', (t) => {
  const { show, seconds, crashed } = page(t)
  show('a', { time: 2000 })
  const [worker] = Scripted.all
  worker.answer(1)
  worker.say(1, { t: 'busy', on: true })
  seconds(7)
  assert.equal(worker.ended, false)
  seconds(1)
  assert.equal(worker.ended, true)
  assert.deepEqual(crashed, ['a'])
})

for (const how of ['by itself', 'after a click'] as const)
  test(`whoever waits behind a program that got stuck ${how} is not to blame, also when that one was closed`, (t) => {
    const { show, seconds, crashed } = page(t)
    const a = show('a')
    const [worker] = Scripted.all
    worker.answer(1)
    if (how === 'by itself') worker.say(1, { t: 'busy', on: true })
    else a.handler('u1:onClick')()
    a.close()
    const b = show('b') // in the same worker, which does not get to it
    assert.equal(Scripted.all.length, 1)
    seconds(3)
    assert.equal(worker.ended, true)
    assert.equal(b.mode, 'starting')
    assert.deepEqual(crashed, [])
    assert.deepEqual(Scripted.all[1].programs(), ['b'])
  })

test('after a program was shut down, the next one starts in a new worker, with what people had set', (t) => {
  const { show, seconds, crashed } = page(t)
  const a = show('a')
  const [worker] = Scripted.all
  worker.answer(1)
  worker.say(1, { t: 'state', state: { rate: 7 }, set: ['rate'] })
  worker.say(1, { t: 'busy', on: true })
  seconds(3)
  a.program(program('more'), false) // the rest of what was shut down
  assert.equal(Scripted.all.length, 1)
  a.program(program('repaired'), true)
  const again = Scripted.all[1]
  assert.deepEqual(again.programs(), ['repaired'])
  const init = again.got.find(({ m }) => m.t === 'init')!.m
  assert.deepEqual(init.t === 'init' && init.state, { rate: 7 })
  assert.equal(a.mode, 'starting')
  assert.deepEqual(crashed, ['a'])

  // The same for whoever hands over the text itself.
  again.answer(1)
  again.say(1, { t: 'busy', on: true })
  seconds(3)
  assert.equal(a.mode, 'crashed')
  a.write('<Stat label="written" value={3} />')
  assert.ok(Scripted.all[2].got.some(({ m }) => m.t === 'source' && /written/.test(m.text)))
})

test('a new program gets its turn when the worker is stuck with the one before, but only once', (t) => {
  const { show, seconds, crashed } = page(t)
  const a = show('a')
  const [worker] = Scripted.all
  worker.answer(1)
  worker.say(1, { t: 'busy', on: true })
  a.program(program('next'), true)
  seconds(3)
  assert.equal(worker.ended, true)
  assert.deepEqual(crashed, [])
  const second = Scripted.all[1]
  assert.deepEqual(second.programs(), ['next'])
  // This one does not even get as far as saying that it has begun.
  second.say(1, { t: 'ready' })
  seconds(3)
  assert.equal(second.ended, true)
  assert.equal(Scripted.all.length, 2, 'it is not tried forever')
  assert.deepEqual(crashed, ['a'])
})

// --- The other end ----------------------------------------------------------------------

/** What a worker says, one word for each message. */
function other() {
  const said: string[] = []
  const send = hostRuntime((m) =>
    said.push(m.t === 'busy' ? (m.on ? 'busy' : 'done') : m.t === 'pong' ? `pong ${m.n}` : m.t),
  )
  let n = 0
  const work = (m: ToRuntime) => (send(m), send({ t: 'ping', n: ++n }))
  send({ t: 'init', catalog: CATALOG })
  return { said, work, send }
}
async function until(check: () => unknown) {
  const end = Date.now() + 4000
  while (!check()) {
    if (Date.now() > end) throw new Error('Waited too long')
    await new Promise((r) => setTimeout(r, 2))
  }
}

test('whatever is worked out without a ping is said beforehand', async () => {
  const { said, work, send } = other()
  const source = '<script>\nconst n = useTick(0.05)\n</script>\n\n<Stat label="a" value={n} />\n'
  work({ t: 'program', ops: ops(source), fresh: true })
  assert.deepEqual(said, ['ready', 'pong 1'], 'the answer comes at once, and the picture later')
  await until(() => said.filter((s) => s === 'ui').length > 3) // the engine arrives, and the timer goes off again and again
  send({ t: 'close' })
  let on = false
  for (const s of said.slice(2)) {
    if (s === 'busy') on = true
    else if (s === 'done') on = false
    else assert.ok(on, `${s} came as a surprise: ${said.join(', ')}`)
  }
  assert.equal(on, false)
})

test('an answer to a click needs no word of its own', async () => {
  const { said, work, send } = other()
  const source = `<script>\nconst [n, setN] = useState(0)\n</script>\n\n<Button onClick={() => setN(n + 1)}>{n}</Button>\n`
  work({ t: 'program', ops: ops(source), fresh: true })
  await until(() => said.includes('state')) // it has run
  said.length = 0
  work({ t: 'event', h: 'u1:onClick', args: [] })
  await new Promise((r) => setTimeout(r, 20))
  assert.deepEqual(said, ['ui', 'state', 'pong 2'])
  send({ t: 'close' })
})

test('while a part is still being downloaded, pings are answered: a slow network is not a stuck program', async () => {
  const { said, work, send } = other()
  work({ t: 'source', text: '<Stat label="a" value={1} />\n', fresh: true, end: true })
  assert.deepEqual(said, ['ready', 'pong 1'])
  await until(() => said.includes('ui'))
  send({ t: 'close' })
})
