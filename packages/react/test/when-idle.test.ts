import assert from 'node:assert/strict'
import { afterEach, mock, test } from 'node:test'
import { cancelIdle, whenIdle } from '../src/when-idle.ts'

const browser = globalThis as { requestIdleCallback?: unknown }
afterEach(() => {
  delete browser.requestIdleCallback
  mock.timers.reset()
})

test('one thing for each idle moment, in order, and only once', () => {
  const idle: (() => void)[] = []
  browser.requestIdleCallback = (f: () => void) => idle.push(f)
  const done: string[] = []
  const [a, b, c] = ['a', 'b', 'c'].map((name) => () => void done.push(name))
  for (const job of [a, b, c, a]) whenIdle(job)
  assert.equal(idle.length, 1)
  assert.equal(cancelIdle(b), true)
  assert.equal(cancelIdle(b), false)

  idle.shift()!()
  assert.deepEqual(done, ['a'])
  idle.shift()!()
  assert.deepEqual(done, ['a', 'c'])
  assert.equal(idle.length, 0)

  // Everything taken back: the moment passes, and the next one is asked for again.
  whenIdle(b)
  cancelIdle(b)
  idle.shift()!()
  whenIdle(a)
  idle.shift()!()
  assert.deepEqual(done, ['a', 'c', 'a'])
})

test('one that fails does not hold up the others, and a browser that never says it is idle gets there too', () => {
  mock.timers.enable({ apis: ['setTimeout'] })
  const done: string[] = []
  whenIdle(() => {
    throw new Error('broken')
  })
  whenIdle(() => done.push('next'))
  assert.throws(() => mock.timers.tick(100), /broken/)
  assert.deepEqual(done, [])
  mock.timers.tick(100)
  assert.deepEqual(done, ['next'])
})
