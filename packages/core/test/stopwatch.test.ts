import assert from 'node:assert/strict'
import { type TestContext, test } from 'node:test'
import { Stopwatch } from '../src/stopwatch.ts'

/** When a program with 250 ms is stopped, if so much goes by from one question to the next. The last one repeats. */
function clock(t: TestContext) {
  let now = 0
  t.mock.method(performance, 'now', () => now)
  const watch = new Stopwatch()
  return (...gaps: number[]) => {
    const start = (now += 7000)
    watch.start(250)
    for (let i = 0; ; i++) {
      now += gaps[Math.min(i, gaps.length - 1)]
      if (watch.isOver()) return now - start
    }
  }
}
const steps = (n: number) => Array.from({ length: n }, () => 1)

test('a program has its time, and one step more', (t) => {
  const stopped = clock(t)
  assert.equal(stopped(1), 252)
  assert.equal(stopped(4), 256)
  assert.equal(stopped(...steps(200), 4), 200 + 56)
})

test('a moment in which the computer stands still does not count, whenever it is', (t) => {
  const stopped = clock(t)
  for (const before of [0, 1, 30, 249, 250])
    for (const pause of [50, 300, 1000])
      assert.equal(stopped(...steps(before), pause, 1), pause + 251, `${pause} ms after ${before} ms`)
  // It does not help the next calculation.
  assert.equal(stopped(1), 252)
})

test('only one of them is free, and only for a second, since slow steps look the same', (t) => {
  const stopped = clock(t)
  assert.equal(stopped(200, 100, 1), 200 + 251)
  assert.equal(stopped(100, 200, 1), 200 + 251)
  assert.equal(stopped(900, 300, 1), 900 + 300)
  assert.equal(stopped(300, 900, 1), 900 + 300)
  assert.equal(stopped(300), 600)
  assert.equal(stopped(1100, 1), 1000 + 251)
  assert.equal(stopped(...steps(200), 1100, 1), 200 + 1100)
  assert.equal(stopped(5000), 5000)
  // Nothing goes on after 1.25 seconds, except to the next question.
  for (let gap = 1; gap < 3000; gap += 7)
    assert.ok(stopped(gap) <= Math.max(gap, 2500), `${gap} ms from one question to the next`)
})

test('our own work may take as long as it needs', (t) => {
  let now = 0
  t.mock.method(performance, 'now', () => now)
  const watch = new Stopwatch()
  assert.equal(watch.isOver(), false)
  watch.start(250)
  watch.start(Number.POSITIVE_INFINITY)
  for (const gap of [1, 1000, 1e9]) {
    now += gap
    assert.equal(watch.isOver(), false)
  }
})
