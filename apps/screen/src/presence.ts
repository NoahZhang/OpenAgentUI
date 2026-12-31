import { useEffect, useState } from 'react'

/** When somebody last did something here, on the clock of performance.now(). Opening the page counts. */
let last = 0
/** The same from elsewhere, with a phone, and until when that counts. */
let far = 0
let held = 0
export const lastSign = () => Math.max(last, far)
/** Seconds. Whoever has a phone in their hand stands in front of the screen and talks, and does not touch anything meanwhile. */
const HELD = 300

const listeners = new Set<(isFar: boolean) => void>()
/** Somebody has said that they leave, and until when their hand may still move. */
let gone = false
let still = 0
const sign = () => {
  last = performance.now()
  if (last < still) return
  gone = false
  for (const listen of [...listeners]) listen(false)
}
/** Somebody has the screen do something with a phone. */
export function reach() {
  far = performance.now()
  held = far + HELD * 1000
  gone = false
  for (const listen of [...listeners]) listen(true)
}
/** For whoever wants to see at once what the screen does without them. */
export function leave() {
  gone = true
  held = 0
  still = performance.now() + 1500
  for (const listen of [...listeners]) listen(false)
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
 * somebody waits for: nobody is away then, and once it is over the time starts anew. So it does when
 * `what` is something else, for what happens on the screen without anybody touching it here. 0 is never.
 * With `phones`, somebody with a phone is there as well.
 */
export function useAway(seconds: number, busy: boolean, what?: unknown, phones = true): boolean {
  const [away, setAway] = useState(false)
  // biome-ignore lint/correctness/useExhaustiveDependencies: `what` only says when to start anew
  useEffect(() => {
    setAway(false)
    if (busy || !(seconds > 0)) return
    const start = performance.now()
    let timer: ReturnType<typeof setTimeout>
    let now = false
    const look = () => {
      const until = Math.max(Math.max(start, last) + seconds * 1000, phones ? held : 0)
      const left = gone ? 0 : until - performance.now()
      if (left > 0) timer = setTimeout(look, left)
      else setAway((now = true))
    }
    const heard = (isFar: boolean) => {
      if (now === gone || (isFar && !phones)) return
      clearTimeout(timer)
      setAway((now = false))
      look()
    }
    look()
    listeners.add(heard)
    return () => {
      clearTimeout(timer)
      listeners.delete(heard)
      gone = false // whatever comes now is not what they left it to
    }
  }, [seconds, busy, what, phones])
  return away
}
