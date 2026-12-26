import type { Envelope, FromRuntime, ToRuntime } from './protocol.ts'

/** Someone whose program runs in the worker. */
export interface Tenant {
  receive(m: FromRuntime): void
  /**
   * The worker is gone.
   * unavailable - there are no workers here, or this one did not get all of its parts
   * stuck       - this tenant's program did not stop, so it was stopped from outside
   * restart     - it was stopped because of somebody else: connect again
   */
  lost(why: 'unavailable' | 'stuck' | 'restart'): void
}

export interface Line {
  post(m: ToRuntime): void
  close(): void
}

const PATIENCE = 3000
/** How long an empty worker is kept for whoever comes next. */
const SPARE = 20_000

/**
 * One worker for all interfaces of a page. A chat may have fifty of them, and a worker for each
 * would be a waste. The sandbox stops programs that take too long by itself. This one watches for
 * what the sandbox cannot stop, ends the worker, and has everyone else start again in a new one.
 */
class Workshop {
  private readonly worker: Worker
  private readonly tenants = new Map<number, Tenant>()
  /** Pings that were not answered yet, the oldest first. */
  private waiting: { id: number; n: number }[] = []
  private started = false
  private timer: ReturnType<typeof setTimeout> | undefined
  private spare: ReturnType<typeof setTimeout> | undefined
  private count = 0

  constructor() {
    this.worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
    this.worker.onmessage = ({ data: { id, m } }: MessageEvent<Envelope<FromRuntime>>) => {
      if (!this.started) {
        this.started = true
        clearTimeout(this.timer)
        this.timer = undefined
        this.watch()
      }
      if (m.t === 'broken') return this.end('unavailable')
      if (m.t === 'pong') this.waiting = this.waiting.filter((w) => w.id !== id || w.n > m.n)
      this.tenants.get(id)?.receive(m)
    }
    this.worker.onerror = () => {
      if (!this.started) this.end('unavailable')
    }
    this.timer = setTimeout(() => this.started || this.end('unavailable'), PATIENCE)
  }

  connect(tenant: Tenant): Line {
    clearTimeout(this.spare)
    const id = ++this.count
    this.tenants.set(id, tenant)
    return {
      post: (m) => {
        if (!this.tenants.has(id)) return
        this.worker.postMessage({ id, m } satisfies Envelope<ToRuntime>)
        if (m.t !== 'ping') return
        this.waiting.push({ id, n: m.n })
        this.watch()
      },
      close: () => {
        if (!this.tenants.delete(id)) return
        this.waiting = this.waiting.filter((w) => w.id !== id)
        this.worker.postMessage({ id, m: { t: 'close' } } satisfies Envelope<ToRuntime>)
        if (this.tenants.size === 0) this.spare = setTimeout(() => this.end('restart'), SPARE)
      },
    }
  }

  /**
   * The oldest ping belongs to what the worker is busy with. When it is still the oldest the
   * next time, and the time after that, it will not be answered. A computer that was asleep
   * in between gets the chance to catch up.
   */
  private watch(seen?: { id: number; n: number }, strikes = 0) {
    if (this.timer !== undefined || !this.started || this.waiting.length === 0) return
    this.timer = setTimeout(() => {
      this.timer = undefined
      const [oldest] = this.waiting
      if (oldest && oldest === seen && strikes > 0) return this.end('stuck', oldest.id)
      this.watch(oldest, oldest === seen ? strikes + 1 : 0)
    }, PATIENCE / 3)
  }

  private end(why: 'unavailable' | 'stuck' | 'restart', culprit?: number) {
    clearTimeout(this.timer)
    clearTimeout(this.spare)
    this.worker.terminate()
    if (shared === this) shared = undefined
    if (why === 'unavailable') unavailable = true
    const everyone = [...this.tenants]
    this.tenants.clear()
    for (const [id, tenant] of everyone) tenant.lost(why === 'stuck' && id !== culprit ? 'restart' : why)
  }
}

let shared: Workshop | undefined
let unavailable = false

/** Null where there are no workers. The program then runs in the page, in the same sandbox. */
export function connect(tenant: Tenant): Line | null {
  if (unavailable || typeof Worker === 'undefined') return null
  try {
    shared ??= new Workshop()
  } catch {
    unavailable = true
    return null
  }
  return shared.connect(tenant)
}
