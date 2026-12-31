import assert from 'node:assert/strict'
import { type TestContext, test } from 'node:test'
import type { Picture } from '../../../examples/city/shared/shelf.ts'
import { FLIGHTS } from '../flights/kind.ts'
import { goesOn, goRound, type Stage } from '../src/rounds.ts'

const pictures = (...ids: string[]): Picture[] => ids.map((id) => ({ id, title: id, ask: id, source: `## ${id}\n` }))

/** A screen on which nobody is, with a clock that only goes on when the test says so. */
function screen(t: TestContext, list: Picture[], seconds = 10) {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const now = { list, seconds }
  /** What happened, a letter for each picture that began, and what went wrong on the way. */
  const log: string[] = []
  const leave = new AbortController()
  const is = { online: true, asKept: true, over: false, broken: '', stays: false }
  const stage: Stage = {
    now: () => now,
    here: ({ id }) => log.push(id),
    isAsKept: () => is.asKept,
    read: async ({ id }) => (is.online && id !== is.broken ? () => log.push(`data for ${id}`) : null),
    leave: () => log.push('leave'),
    async draw({ id }, handOver) {
      log.push(`draw ${id}`)
      handOver()
    },
    stays: () => is.stays,
    over: () => is.over || leave.signal.aborted,
  }
  const pass = async (seconds: number) => {
    for (let i = 0; i < seconds * 10; i++) {
      t.mock.timers.tick(100)
      for (let k = 0; k < 8; k++) await null
    }
    return log.splice(0)
  }
  const go = async (there?: string, first?: string) => {
    void goRound(stage, there, leave.signal, first)
    return pass(0.1)
  }
  /** Only those that were there, in their order. */
  const seen = async (seconds: number) => (await pass(seconds)).filter((entry) => entry.length === 1).join('')
  return { now, is, go, pass, seen, end: () => leave.abort() }
}

test('one picture after the other, each with its data, beginning with the one that is there', async (t) => {
  const s = screen(t, pictures('a', 'b', 'c'))
  assert.deepEqual(await s.go('b'), ['b'])
  assert.deepEqual(await s.pass(9.8), [])
  assert.deepEqual(await s.pass(1), ['leave', 'draw c', 'data for c', 'c'])
  assert.equal(await s.seen(42), 'abca')
  s.end()
  assert.deepEqual(await s.pass(60), [], 'and nothing after somebody has come')
})

test('it begins with the first one when something else is there', async (t) => {
  const s = screen(t, pictures('a', 'b'))
  await s.go()
  assert.deepEqual(await s.pass(1), ['draw a', 'data for a', 'a'])
})

test('what somebody has left in it is taken back before the first turn', async (t) => {
  const s = screen(t, pictures('a', 'b', 'c'))
  s.is.asKept = false
  assert.deepEqual(await s.go('b'), ['leave'])
  assert.deepEqual(await s.pass(1), ['draw b', 'data for b', 'b'])
  assert.equal(await s.seen(11), 'c')
})

test('one in which something has happened comes at once, and stays while that is said', async (t) => {
  const s = screen(t, pictures('a', 'b', 'c', 'd'))
  assert.deepEqual(await s.go('a', 'c'), ['leave'])
  s.is.stays = true
  assert.equal(await s.seen(1), 'c')
  assert.equal(await s.seen(30), '')
  s.is.stays = false
  assert.equal(await s.seen(5), 'd', 'and then they go on from there')
})

for (const [why, first] of [
  ['is there already', 'a'],
  ['is not kept any more', 'gone'],
])
  test(`nothing changes when the one in which something has happened ${why}`, async (t) => {
    const s = screen(t, pictures('a', 'b'))
    assert.deepEqual(await s.go('a', first), ['a'])
    assert.equal(await s.seen(11), 'b')
  })

test('whatever somebody changes meanwhile counts from the next turn on', async (t) => {
  const s = screen(t, pictures('a', 'b', 'c', 'd'))
  await s.go('b')
  s.now.list = pictures('a', 'c', 'd') // the one that is there was deleted
  assert.equal(await s.seen(11), 'c')
  s.now.list = pictures('d', 'c', 'a')
  s.now.seconds = 5
  assert.equal(await s.seen(10), 'a')
  assert.equal(await s.seen(11), 'dc')
  s.now.list = pictures('a') // there are fewer than its place was
  assert.equal(await s.seen(6), 'a')
  s.now.list = []
  assert.deepEqual(await s.pass(20), [], 'with none left it waits, and does not spin')
  s.now.list = pictures('x')
  assert.equal(await s.seen(3), 'x')
})

test('a single one stays, and comes back when somebody has picked something else in it', async (t) => {
  const s = screen(t, pictures('a'))
  await s.go('a')
  assert.deepEqual(await s.pass(25), ['a', 'a'])
  s.is.asKept = false
  assert.deepEqual(await s.pass(6), ['leave', 'draw a', 'data for a', 'a'])
})

test('without a connection the last picture stays until the data of the next one can be read', async (t) => {
  const s = screen(t, pictures('a', 'b'))
  await s.go('a')
  s.is.online = false
  assert.deepEqual(await s.pass(40), ['a', 'a'])
  s.is.online = true
  assert.equal(await s.seen(16), 'ab', 'its time begins anew after each try')
})

test('one picture that cannot be read does not keep the others waiting', async (t) => {
  const s = screen(t, pictures('a', 'b', 'c'))
  s.is.broken = 'b'
  await s.go('a')
  assert.deepEqual(await s.pass(14), [])
  assert.deepEqual(await s.pass(2), ['leave', 'draw c', 'data for c', 'c'])
  assert.equal(await s.seen(38), 'aca')
  s.is.broken = ''
  assert.equal(await s.seen(24), 'bc')
})

test('it never draws over what the conversation has drawn in the meantime', async (t) => {
  const s = screen(t, pictures('a', 'b'))
  await s.go('a')
  assert.deepEqual(await s.pass(10), ['leave'])
  s.is.over = true
  assert.deepEqual(await s.pass(30), [])
})

test('only a scene that fills the screen stays from one picture to the next', () => {
  const source = (id: string) => FLIGHTS.examples('en').find((e) => e.id === id)!.answer
  assert.equal(goesOn(source('overview'), source('airport')), true)
  assert.equal(goesOn(source('overview'), FLIGHTS.blank!), true)
  assert.equal(goesOn(source('overview'), source('ontime')), false)
  assert.equal(goesOn(source('ontime'), source('ontime')), false, 'one chart does not become another one')
  assert.equal(goesOn(undefined, source('overview')), false)
  assert.equal(goesOn('## Nothing\n', '## Nothing\n'), false)
})
