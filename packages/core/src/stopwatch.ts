/** How much of a pause is free, as a multiple of the limit: a second for 250 ms. */
const FREE = 4

/**
 * Says when a program has had its time. The engine asks every 10,000 steps, which is every few milliseconds. When much
 * more goes by in between, the computer stood still, and that is not the fault of the program. So the longest time between
 * two questions does not count. But steps that are slow by themselves look the same from here, and may hold up a server.
 * So it is only this one, and only up to a second.
 */
export class Stopwatch {
  private limit = Infinity
  private since = 0
  private asked = 0
  private pause = 0

  /** Give what comes next this many milliseconds. */
  start(limit: number) {
    this.limit = limit
    this.since = this.asked = performance.now()
    this.pause = 0
  }

  isOver(): boolean {
    const now = performance.now()
    this.pause = Math.max(this.pause, now - this.asked)
    this.asked = now
    return now - this.since - Math.min(this.pause, FREE * this.limit) > this.limit
  }
}
