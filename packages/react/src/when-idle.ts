/**
 * For what nobody is looking at: it has to be there in the end, but nobody should wait for it.
 * Done one after the other when the browser has nothing else to do.
 */
const later = new Set<() => void>()
let planned = false

/** Adding what is still to come changes nothing. */
export function whenIdle(job: () => void) {
  later.add(job)
  plan()
}

export const cancelIdle = (job: () => void): boolean => later.delete(job)

function plan() {
  if (planned || later.size === 0) return
  planned = true
  // Not every browser says when it is idle. A pause after each one leaves room for the rest there.
  if (typeof requestIdleCallback === 'function') requestIdleCallback(next)
  else setTimeout(next, 100)
}

function next() {
  planned = false
  const [job] = later
  if (!job) return
  later.delete(job)
  try {
    job()
  } finally {
    plan()
  }
}
