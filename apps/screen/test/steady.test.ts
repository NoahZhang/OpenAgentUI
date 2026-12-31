import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { ConversationEvent, ConversationPort, ProgramOp, Step } from '@openagentui/core'
import { steady } from '../src/steady.ts'

/** A conversation that says what the test wants it to say. */
function stage() {
  const heard: ConversationEvent[] = []
  const reported: [string, number][] = []
  let backs = 0
  let say: (e: ConversationEvent) => void = () => {}
  const port = {
    join: (listen: typeof say) => ((say = listen), () => {}),
    problems: (list: string[], version: number) =>
      void reported.push(...list.map((m): [string, number] => [m, version])),
  } as unknown as ConversationPort
  steady(port, () => backs++).join((e) => heard.push(e))
  return {
    say: (...events: ConversationEvent[]) => events.forEach((e) => say(e)),
    /** What came through since the last time. */
    heard: () => heard.splice(0),
    reported: () => reported.splice(0),
    backs: () => backs,
  }
}

const el = (id: string, type: string): ProgramOp => ({ op: 'node', node: { k: 'el', id, type, props: [] } })
const kids = (id: string, ...list: string[]): ProgramOp => ({ op: 'kids', id, kids: list })
const program = (ops: ProgramOp[], fresh = false, version = 1, state?: Step['state']): ConversationEvent => ({
  t: 'program',
  ops,
  fresh,
  version,
  ...(state ? { state } : {}),
})
const END: ProgramOp = { op: 'end' }
const MAP = [el('s', 'Scene'), kids('root', 's'), el('m', 'CityMap'), kids('s', 'm')]

const step = (n: number): Step => ({ ask: `question ${n}`, source: `answer ${n}`, by: 'model' })
const steps = (n: number) => Array.from({ length: n }, (_, i) => step(i + 1))
const hello = (n: number, more = {}): ConversationEvent => ({
  t: 'hello',
  mode: 'screen',
  open: true,
  steps: steps(n),
  hints: [],
  app: { city: 'Seaward' },
  ...more,
})
const finish = (n: number, last: Step | undefined = step(n)): ConversationEvent => ({
  t: 'finish',
  count: n,
  last,
  hints: [],
})
const begin: ConversationEvent = { t: 'begin', number: 1, ask: 'question 1', by: 'model' }

test('the last picture stays until there is something in the new scene', () => {
  const on = stage()
  on.say(hello(0), begin)
  on.heard()
  const first = [el('h', 'h2'), kids('root', 'h')]
  on.say(program(first, true), program([el('s', 'Scene'), kids('root', 'h', 's')]))
  assert.deepEqual(on.heard(), [])

  const map = [el('m', 'CityMap'), kids('s', 'm')]
  on.say(program(map))
  assert.deepEqual(on.heard(), [program([...first, el('s', 'Scene'), kids('root', 'h', 's'), ...map], true)])

  const panel = program([el('l', 'Left'), kids('root', 'h', 's', 'l')])
  on.say(panel)
  assert.deepEqual(on.heard(), [panel], 'and from then on everything comes as it is written')
})

test('what is thought on the way to the next picture is heard at once', () => {
  const on = stage()
  const thought: ConversationEvent = { t: 'thought', delta: 'First the globe.' }
  on.say(hello(1), begin, thought)
  assert.deepEqual(on.heard(), [hello(1), begin, thought])
})

test('without a scene it shows once it is whole, and the model hears about it', () => {
  const on = stage()
  on.say(hello(0), begin, program([el('l', 'Left'), kids('root', 'l')], true, 4))
  on.heard()
  on.say(program([END], false, 4))
  assert.deepEqual(on.heard(), [program([el('l', 'Left'), kids('root', 'l'), END], true, 4)])
  const [[message, version]] = on.reported()
  assert.match(message, /no <Scene>/)
  assert.equal(version, 4)
})

test('whatever was written shows when somebody stops it', () => {
  const on = stage()
  on.say(hello(0), begin, program([el('l', 'Left'), kids('root', 'l')], true, 4))
  on.heard()
  on.say(finish(1))
  assert.deepEqual(on.heard(), [program([el('l', 'Left'), kids('root', 'l')], true, 4), finish(1)])
})

test('a lost connection leaves the picture alone, but asks for the data again', () => {
  const on = stage()
  on.say(hello(2), program([...MAP, END], true))
  assert.deepEqual(
    on.heard().map((e) => e.t),
    ['hello', 'program'],
  )
  on.say({ t: 'note', message: 'lost' }, hello(2, { open: false }), program([...MAP, END], true))
  assert.deepEqual(on.heard(), [
    { t: 'note', message: 'lost' },
    { t: 'update', open: false, app: { city: 'Seaward' } },
    finish(2), // which also takes the note away
  ])
  assert.equal(on.backs(), 1)
})

test('what somebody has picked stays when the connection comes back, and not when the picture is shown anew', () => {
  const on = stage()
  const shown = (state: Step['state']) => program([...MAP, END], true, 1, state)
  const at = (state: Step['state']) => hello(1, { steps: [{ ...step(1), by: 'kept', state }] })
  const london = shown({ picked: 'London', rate: 1 })
  on.say(at({ picked: 'London', rate: 1 }), london)
  assert.deepEqual(on.heard()[1], london)
  // By now it may be Tokyo. A database may have changed the order of what is set.
  const other = { rate: 1, picked: 'London' }
  on.say({ t: 'note', message: 'lost' }, at(other), shown(other))
  assert.equal(
    on.heard().some((e) => e.t === 'program'),
    false,
  )
  on.say(london)
  assert.deepEqual(on.heard(), [london], 'somebody has chosen it once more')

  // In the meantime, somebody else has shown the same with something else set in it.
  const paris = shown({ picked: 'Paris', rate: 1 })
  on.say({ t: 'note', message: 'lost' }, at({ picked: 'Paris', rate: 1 }), paris)
  assert.deepEqual(on.heard().at(-1), paris)
})

test('nothing is drawn anew after a lost connection when nothing has happened, however it was written', () => {
  const on = stage()
  // Written in pieces, with something that was replaced on the way.
  on.say(hello(0), begin, program([el('s', 'Panel')], true), program([...MAP, END]), finish(1))
  on.heard()
  on.say(hello(1), program([...MAP, END], true, 2))
  assert.deepEqual(
    on.heard().map((e) => e.t),
    ['update', 'finish'],
  )
  // Only that one program is known. What comes next is something else.
  on.say(program([el('x', 'h2'), ...MAP, END], true, 3))
  assert.deepEqual(
    on.heard().map((e) => e.t),
    ['program'],
  )
})

test('a picture that is held back does not lose what is set in it', () => {
  const on = stage()
  on.say(hello(1), begin)
  on.heard()
  const state = { picked: 'London' }
  on.say(program([el('s', 'Scene'), kids('root', 's')], true, 1, state))
  assert.deepEqual(on.heard(), [])
  on.say(program([el('m', 'CityMap'), kids('s', 'm')]))
  assert.deepEqual(on.heard(), [program(MAP, true, 1, state)])
})

test('another shelf is no reason to begin anew', () => {
  const on = stage()
  const app = (pictures: number) => ({ ontology: { name: 'Seaward' }, shelf: { pictures } })
  on.say(hello(1, { app: app(1) }), program([...MAP, END], true))
  on.heard()
  on.say(hello(1, { app: app(2) }), program([...MAP, END], true))
  assert.deepEqual(
    on.heard().map((e) => e.t),
    ['update', 'finish'],
  )
  on.say(hello(1, { app: { ontology: { name: 'Elsewhere' } } }))
  assert.equal(on.heard()[0].t, 'hello')
})

test('that also holds after another model was chosen', () => {
  const on = stage()
  const app = { city: 'Seaward', model: 'another' }
  on.say(hello(1), program([...MAP, END], true), { t: 'update', open: true, app })
  on.heard()
  on.say(hello(1, { app }), program([...MAP, END], true))
  assert.deepEqual(on.heard(), [{ t: 'update', open: true, app }, finish(1)])
})

test('what happened in the meantime is made up for', () => {
  const on = stage()
  on.say(hello(1), program([...MAP, END], true))
  on.heard()
  const other = program([...MAP, el('l', 'Left'), kids('root', 's', 'l'), END], true)
  on.say(hello(3), other)
  assert.deepEqual(on.heard(), [
    { t: 'update', open: true, app: { city: 'Seaward' } },
    finish(2, step(2)),
    finish(3, step(3)),
    other,
  ])
  on.say(hello(2), program([...MAP, END], true))
  assert.deepEqual(on.heard().slice(1), [finish(2), program([...MAP, END], true)], 'somebody took a step back')
})

test('in the middle of an answer it goes on from there', () => {
  const on = stage()
  on.say(hello(1), program([...MAP, END], true), finish(1), begin, program(MAP, true))
  on.heard()
  on.say(hello(1), begin, program(MAP, true), program([END]))
  assert.deepEqual(
    on.heard().map((e) => e.t),
    ['update', 'finish', 'begin', 'program', 'program'],
  )
})

test('another app, or nothing on screen, is a new start', () => {
  const on = stage()
  on.say(hello(1), program([...MAP, END], true))
  on.heard()
  on.say(hello(1, { app: { city: 'Elsewhere' } }))
  assert.deepEqual(
    on.heard().map((e) => e.t),
    ['hello'],
  )
  on.say(hello(0, { app: { city: 'Elsewhere' } }))
  assert.deepEqual(
    on.heard().map((e) => e.t),
    ['hello'],
  )
  assert.equal(on.backs(), 0)
})

test('whatever somebody does goes on to the conversation as it is', () => {
  const names = ['ask', 'stop', 'undo', 'retry', 'edit', 'change', 'query', 'problems'] as const
  const done: unknown[] = []
  const port = Object.fromEntries(names.map((name) => [name, (...given: unknown[]) => done.push([name, ...given])]))
  const calm = steady(port as unknown as ConversationPort) as unknown as Record<string, (...given: unknown[]) => void>
  for (const name of names) calm[name](1, 'two', { three: 3 })
  assert.deepEqual(
    done,
    names.map((name) => (name === 'stop' || name === 'undo' ? [name] : [name, 1, 'two', { three: 3 }])),
  )
})
