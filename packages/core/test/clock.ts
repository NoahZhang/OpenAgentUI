import { mock } from 'node:test'

/**
 * A program may take 250 ms by the clock. On a slow or very busy computer that is not always enough, and then a test
 * fails that has nothing wrong with it. After this, time goes by with the work instead: the engine looks at the clock
 * every 10,000 steps, and each look is a millisecond. That is about what they take, so what is too slow still fails.
 *
 * For all tests of a file, or with `t.mock` for one of them.
 */
export function timeByWork(tracker = mock) {
  let looks = 0
  tracker.method(performance, 'now', () => ++looks)
}
