import { createContext, type RefObject, useContext, useEffect, useRef, useState } from 'react'
import type { View } from '../shared/remote.ts'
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
  /** Where that is what somebody talks about, by any of its names. Also for what is on no tour. */
  find?: (names: readonly string[]) => Stop | undefined
  /** Everything in it that can be picked, the most important first, and where on the earth that is. */
  all?: (Stop & { lng?: number; lat?: number })[]
}
/** Takes hold of the camera of a scene from elsewhere. */
export interface Hand {
  view(): View
  look(view: View): void
}
/** What a scene says about itself, as only that knows what is in it. */
export interface InView {
  route: Route
  /** As if somebody had clicked there. Undefined where the document does not listen. */
  pick: ((stop: Stop) => void) | undefined
  /** What the document has in view by now. */
  focus: unknown
  hand?: RefObject<Hand | null>
}
/** What people read while it goes round: the whole first, then the stops, and which of them is in view. */
export interface Sign {
  names: (string | null)[]
  at: number
}

/**
 * `on` while whoever draws the scene is to go round, and to say where it is. With `to`, something has happened: it goes
 * there first, and stays as long as that is said.
 */
export const Tour = createContext<{
  on: boolean
  /** Nobody is there. */
  away: boolean
  /** All that is said about it. One of these may be a place in the scene. */
  to?: readonly string[]
  say: (sign: Sign | null) => void
  /** Whatever is in the scene right now. */
  scene?: RefObject<InView | null>
}>({ on: false, away: false, say: () => {} })

/** Which of the places in the scene is meant: one that is named by itself, or else the first that is mentioned. */
export function oneOf(places: readonly string[], names: readonly string[]): string | undefined {
  const named = names.find((name) => places.includes(name))
  if (named !== undefined) return named
  for (const said of names) {
    const mentioned = places.filter((place) => place && said.includes(place))
    // The longest where they begin at the same letter: New York is not New.
    mentioned.sort((a, b) => said.indexOf(a) - said.indexOf(b) || b.length - a.length)
    if (mentioned.length) return mentioned[0]
  }
}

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
 * somebody comes, they find the screen as they saw it. Gives back where to look, if that is not up to
 * the document, and the place where something has happened.
 */
export function useTour(
  route: Route,
  pick: ((stop: Stop) => void) | undefined,
  focus: unknown,
  hand?: RefObject<Hand | null>,
): { stop: Stop | null; call: Stop | null } {
  const { on, away, to, say, scene } = useContext(Tour)
  const [now, setNow] = useState<Stop | null>(null)
  const [call, setCall] = useState<Stop | null>(null)
  const latest = useRef({ route, pick, focus, hand, away, next: 0 })
  Object.assign(latest.current, { route, pick, focus, hand, away })
  useEffect(() => {
    if (!scene) return
    const own = latest.current
    scene.current = own
    return () => {
      if (scene.current === own) scene.current = null
    }
  }, [scene])
  useEffect(() => {
    if (!to) return
    const here = latest.current
    const go = (stop: Stop) => {
      // A second click on the same place may take the first one back.
      if (stop.name === (here.focus ?? null)) return
      here.focus = stop.name
      picked = performance.now()
      here.pick?.(stop)
    }
    const place = here.route.find?.(to)
    go(place ?? here.route.whole)
    setCall(place ?? null)
    // Whoever is there may pick something else meanwhile.
    if (here.away || !here.pick) setNow(place ?? here.route.whole)
    return () => {
      setCall(null)
      setNow(null)
      // Nobody is there to go back, and there may be no tour that does it.
      if (here.away) go(here.route.whole)
    }
  }, [to])
  useEffect(() => {
    if (!on || to) return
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
  }, [on, to, say])
  return { stop: now, call }
}
