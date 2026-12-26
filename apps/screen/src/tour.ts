import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { lastSign } from './presence.ts'

/** Something a scene can show by itself, in the form in which the document hears of what was clicked. */
export interface Stop {
  kind: string
  name: string | null
}
/** Where a tour of a scene goes: to each of the stops, and back to all of it in between. */
export interface Route {
  whole: Stop
  stops: Stop[]
}
/** What people read while it goes round: the whole first, then the stops, and which of them is in view. */
export interface Sign {
  names: (string | null)[]
  at: number
}

/** `on` while nobody is there. Whoever draws the scene goes round then, and says where it is. */
export const Tour = createContext<{ on: boolean; say: (sign: Sign | null) => void }>({ on: false, say: () => {} })

const SECONDS = { whole: 8, stop: 10 }
let picked = 0
/**
 * Whether what a document asks for now was asked for by the tour and not by somebody. A document
 * may have a click ask the model something, and that must not go on all night.
 */
export const byItself = () => picked > lastSign()

/**
 * Goes round while nobody is there: all of it, a stop, all of it, the next stop. The document
 * hears of every stop as if somebody had clicked there, so what its panels show follows, and when
 * somebody comes, they find the screen as they saw it. Gives back where to look, if on a tour.
 */
export function useTour(route: Route, pick: ((stop: Stop) => void) | undefined): Stop | null {
  const { on, say } = useContext(Tour)
  const [now, setNow] = useState<Stop | null>(null)
  const latest = useRef({ route, pick, next: 0 })
  latest.current.route = route
  latest.current.pick = pick
  useEffect(() => {
    if (!on) return
    const here = latest.current
    let timer: ReturnType<typeof setTimeout>
    const go = (at: number, seconds: number, then: () => void) => {
      const all = [here.route.whole, ...here.route.stops]
      setNow(all[at])
      say({ names: all.map((stop) => stop.name), at })
      picked = performance.now()
      here.pick?.(all[at])
      timer = setTimeout(then, seconds * 1000)
    }
    // What a document shows may depend on what is picked. So the stops are worked out from what
    // there is while all of it is in view, right before the next one.
    const whole = () => {
      if (here.route.stops.length < 2) timer = setTimeout(whole, 2000)
      else go(0, SECONDS.whole, stop)
    }
    const stop = () => {
      const { length } = here.route.stops
      if (length < 2) whole()
      else go(1 + (here.next++ % length), SECONDS.stop, whole)
    }
    whole()
    return () => {
      clearTimeout(timer)
      setNow(null)
      say(null)
    }
  }, [on, say])
  return now
}
