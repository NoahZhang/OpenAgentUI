import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { compile, defineCatalog } from '@openagentui/core'
import { hostRuntime } from '../src/host.ts'
import type { Envelope, FromRuntime, ToRuntime } from '../src/protocol.ts'
import { Surface } from '../src/surface.ts'

/** A worker that only goes on when it is told to, so that input piles up as it does over a heavy interface. */
class HeldWorker {
  static made: HeldWorker
  onmessage?: (e: { data: Envelope<FromRuntime> }) => void
  private readonly hosts = new Map<number, (m: ToRuntime) => void>()
  private readonly todo: Envelope<ToRuntime>[] = []
  constructor() {
    HeldWorker.made = this
  }
  postMessage(e: Envelope<ToRuntime>) {
    this.todo.push(e)
  }
  terminate() {}
  /** Everything up to the next answer. False when there was nothing to do. */
  step(): boolean {
    while (this.todo.length) {
      const { id, m } = this.todo.shift()!
      let host = this.hosts.get(id)
      if (!host) this.hosts.set(id, (host = hostRuntime((said) => this.onmessage?.({ data: { id, m: said } }))))
      host(m)
      if (m.t === 'ping') return true
    }
    return false
  }
  finish() {
    while (this.step());
  }
  /** Events that were sent and not worked on yet. */
  get events() {
    return this.todo.filter((e) => e.m.t === 'event').length
  }
}
;(globalThis as { Worker?: unknown }).Worker = HeldWorker
// Tells the page that there are no workers here after all, which ends everything that watches over this one.
after(() => HeldWorker.made.onmessage?.({ data: { id: 0, m: { t: 'broken', why: 'over' } } }))

const CATALOG = {
  components: {
    Dial: {
      desc: 'a control',
      props: 'value: number; onChange: (v: number) => void',
      children: 'none' as const,
    },
    Press: { desc: 'a button', props: 'onClick: () => void', children: 'none' as const },
    Show: { desc: 'a number', props: 'value: number', children: 'none' as const },
  },
  actions: { say: { desc: 'what the program got', params: 'who: string; v: number' } },
}
const STATE = `<script>
const [a, setA] = useState(0)
const [b, setB] = useState(0)
</script>
`
const DOC = `${STATE}
<Dial value={a} onChange={v => { setA(v); dispatch('say', { who: 'a', v }) }} />

<Dial value={b} onChange={v => { setB(v); dispatch('say', { who: 'b', v }) }} />

<Press onClick={() => dispatch('say', { who: 'sum', v: a + b })} />
`
const ops = (source: string) => compile(source, defineCatalog(CATALOG)).ops

/** An interface that is drawn, with its two dials, its button, and everything it says. */
async function open() {
  const said: string[] = []
  const surface = new Surface({
    catalog: CATALOG,
    onAction: (_, params) => {
      const { who, v } = params as { who: string; v: number }
      said.push(`${who} ${v}`)
    },
  })
  surface.program(ops(DOC), true)
  const worker = HeldWorker.made
  const kids = () => surface.store.get('root')!.kids.map((id) => surface.store.get(id)!)
  // One answer at a time, as a real worker lets its timers go off in between.
  const until = async (check: () => unknown) => {
    const end = Date.now() + 3000
    while (worker.step() || !check()) {
      if (Date.now() > end) throw new Error('Waited too long')
      await new Promise((r) => setTimeout(r, 2))
    }
  }
  await until(() => kids()[2]?.props.onClick)
  const on = (i: number, name: string) => surface.handler((kids()[i].props[name] as { $h: string }).$h)
  return { surface, worker, said, kids, until, a: on(0, 'onChange'), b: on(1, 'onChange'), press: on(2, 'onClick') }
}

test('while the program is busy, only the newest value of a control waits', async () => {
  const { surface, worker, said, kids, a } = await open()
  const caughtUp: boolean[] = []
  const deaf = surface.onAnswer(() => caughtUp.push(!a.behind()))
  assert.equal(a.behind(), false)
  for (let v = 1; v <= 50; v++) a.latest(v)
  assert.equal(worker.events, 1)
  assert.equal(a.behind(), true)

  worker.step()
  // The program has said what it makes of the first one. Whoever shows that would go back from 50 to 1.
  assert.equal(kids()[0].props.value, 1)
  assert.equal(a.behind(), true)
  assert.equal(worker.events, 1)

  worker.step()
  assert.equal(kids()[0].props.value, 50)
  assert.equal(a.behind(), false)
  assert.equal(worker.step(), false)
  assert.deepEqual(said, ['a 1', 'a 50'])
  assert.deepEqual(caughtUp, [false, true])
  deaf()
  surface.close()
})

test('everything arrives in the order in which people did it', async () => {
  const { surface, worker, said, a, b, press } = await open()
  a.latest(1)
  a.latest(2)
  press() // a button after a slider or a text sees the last value
  worker.finish()
  assert.deepEqual(said, ['a 1', 'a 2', 'sum 2'])

  said.length = 0
  a.latest(3)
  a.latest(4)
  b.latest(5) // does not push the 4 aside, and does not overtake it
  worker.finish()
  assert.deepEqual(said, ['a 3', 'a 4', 'b 5'])

  // Two at once, as with two fingers: each has its own newest value, and the one entered first goes first.
  said.length = 0
  a.latest(6)
  b.latest(60)
  b.latest(70)
  a.latest(7)
  worker.finish()
  assert.deepEqual(said, ['a 6', 'b 60', 'b 70', 'a 7'])
  said.length = 0
  a.latest(8)
  b.latest(80)
  a.latest(9)
  b.latest(90)
  a.latest(10)
  worker.finish()
  assert.deepEqual(said, ['a 8', 'b 80', 'b 90', 'a 10'])

  // Without `latest`, every call counts.
  said.length = 0
  for (const v of [1, 2, 3]) a(v)
  worker.finish()
  assert.deepEqual(said, ['a 1', 'a 2', 'a 3'])
  surface.close()
})

test('moves over several shapes replace each other, but not what is dragged', async () => {
  const { surface, worker, said, kids } = await open()
  const [a, b] = kids().map((k) => (k.props.onChange as { $h: string } | undefined)?.$h)
  const asked: number[] = []
  const at = (v: number) => () => (asked.push(v), [v])
  surface.latest(a!, at(1), 'pointer')
  surface.latest(b!, at(2), 'pointer')
  surface.latest(a!, at(3), 'pointer')
  surface.latest(b!, at(4)) // dragged
  surface.latest(a!, at(5), 'pointer')
  worker.finish()
  assert.deepEqual(said, ['a 1', 'a 3', 'b 4', 'a 5'])
  assert.deepEqual(asked, [1, 3, 4, 5]) // where the pointer is counts when it is sent, and only then
  surface.close()
})

test('a new version of the interface starts from the last value, also when that one was waiting', async () => {
  const { surface, kids, until, a } = await open()
  a.latest(1)
  a.latest(2)
  surface.program(ops(`${STATE}\n<Show value={a} />\n`), true)
  await until(() => kids().length === 1)
  assert.equal(kids()[0].props.value, 2)
  surface.close()
})

test('nothing that waits gets into the next interface', async () => {
  const { surface, said, kids, until, a } = await open()
  a.latest(1)
  a.latest(2)
  surface.reset()
  assert.equal(a.behind(), false)
  surface.program(ops(DOC), true) // its handlers have the same names again
  await until(() => kids()[2]?.props.onClick)
  assert.deepEqual(said, [])
  assert.equal(kids()[0].props.value, 0)
  surface.close()
})
