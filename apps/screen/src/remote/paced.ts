import type { Errand } from '../../shared/remote.ts'

/** Milliseconds between two things of the same sort. */
const PACE = 33

/**
 * A finger on a slider or on the globe says more than the line takes. What is newer makes the one before it pointless, so
 * only the newest waits, and it always arrives. Everything else goes at once.
 */
export function paced(send: (errand: Errand) => void): (errand: Errand) => void {
  const waiting = new Map<string, Errand | null>()
  const next = (kind: string) => {
    const errand = waiting.get(kind)
    if (!errand) return void waiting.delete(kind)
    waiting.set(kind, null)
    send(errand)
    setTimeout(next, PACE, kind)
  }
  return (errand) => {
    if (errand.do !== 'set' && errand.do !== 'look') return send(errand)
    const kind = errand.do === 'set' ? `set ${errand.id}` : 'look'
    const isBusy = waiting.has(kind)
    waiting.set(kind, errand)
    if (!isBusy) next(kind)
  }
}
