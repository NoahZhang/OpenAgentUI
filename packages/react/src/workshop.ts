import type { Envelope, FromRuntime, ToRuntime } from './protocol.ts'

/** Someone whose program runs in the worker. */
export interface Tenant {
  /** Milliseconds without an answer after which its program counts as stuck. */
  readonly patience: number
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

/** Something the worker is busy with, and whose it is. */
interface Work {
  id: number
  n?: number
}

/** Milliseconds for the worker to start. */
const STARTING = 3000
/** How often to look whether it goes on. */
const LOOK = 1000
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
  private waiting: Required<Work>[] = []
  /** What the worker has begun by itself. It does one thing at a time, so whatever waits, waits for this. */
  private busy: Work | undefined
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
      if (m.t === 'busy') {
        this.busy = m.on ? { id } : undefined
        return this.watch()
      }
      if (m.t === 'pong') this.waiting = this.waiting.filter((w) => w.id !== id || w.n > m.n)
      this.tenants.get(id)?.receive(m)
    }
    this.worker.onerror = () => {
      if (!this.started) this.end('unavailable')
    }
    this.timer = setTimeout(() => this.started || this.end('unavailable'), STARTING)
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
        // Its pings stay. If it is what the worker is stuck with, closing it changes nothing about that.
        if (!this.tenants.delete(id)) return
        this.worker.postMessage({ id, m: { t: 'close' } } satisfies Envelope<ToRuntime>)
        if (this.tenants.size === 0) this.spare = setTimeout(() => this.end('restart'), SPARE)
      },
    }
  }

  /** Unless it has begun something by itself, the worker is busy with what the oldest ping belongs to. */
  private get work(): Work | undefined {
    return this.busy ?? this.waiting[0]
  }

  /**
   * When the worker is still busy with the same thing one look after the other, it will not come to an end. Looks are
   * counted and not time, so that a computer that was asleep in between gets the chance to catch up.
   */
  private watch(seen?: Work, looks = 0) {
    if (this.timer !== undefined || !this.started || !this.work) return
    this.timer = setTimeout(() => {
      this.timer = undefined
      const { work } = this
      const now = work === seen ? looks + 1 : 1
      const patience = this.tenants.get(work?.id ?? 0)?.patience ?? 0
      if (work && now >= Math.max(3, patience / LOOK)) return this.end('stuck', work.id)
      this.watch(work, now)
    }, LOOK)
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
