import { useEffect, useState } from 'react'

/** When somebody last did something here, on the clock of performance.now(). Opening the page counts. */
let last = 0
export const lastSign = () => last

const listeners = new Set<() => void>()
const sign = () => {
  last = performance.now()
  for (const listen of [...listeners]) listen()
}
/** Browsers also say that the mouse moved when something moved below it. */
let at = ''
const moved = (e: PointerEvent) => {
  const now = `${e.screenX},${e.screenY}`
  if (at && at !== now) sign()
  at = now
}
if (typeof addEventListener === 'function') {
  addEventListener('pointermove', moved, { passive: true, capture: true })
  for (const kind of ['pointerdown', 'wheel', 'keydown'] as const)
    addEventListener(kind, sign, { passive: true, capture: true })
}

/**
 * Whether nobody has touched this screen for a while. `busy` says that something is going on that
 * somebody waits for: nobody is away then, and once it is over the time starts anew. 0 is never.
 */
export function useAway(seconds: number, busy: boolean): boolean {
  const [away, setAway] = useState(false)
  useEffect(() => {
    setAway(false)
    if (busy || !(seconds > 0)) return
    const start = performance.now()
    let timer: ReturnType<typeof setTimeout>
    let gone = false
    const look = () => {
      const left = Math.max(start, last) + seconds * 1000 - performance.now()
      if (left > 0) timer = setTimeout(look, left)
      else setAway((gone = true))
    }
    const back = () => {
      if (!gone) return
      setAway((gone = false))
      look()
    }
    look()
    listeners.add(back)
    return () => {
      clearTimeout(timer)
      listeners.delete(back)
    }
  }, [seconds, busy])
  return away
}
