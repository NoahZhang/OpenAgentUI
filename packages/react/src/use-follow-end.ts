import { type RefObject, useCallback, useEffect, useRef, useState } from 'react'

export interface FollowEnd {
  /** For the element that scrolls. */
  box: RefObject<HTMLDivElement | null>
  /** For the one element inside it that grows. */
  content: RefObject<HTMLDivElement | null>
  /** The end is well out of sight: time for a button that leads there. */
  away: boolean
  toEnd: () => void
  /** For when somebody opens something further up. It stays where it is, whatever is below it by then. */
  stay: () => void
}

/**
 * Keeps the end of a chat in sight while an answer grows, until somebody scrolls up to read.
 * Answers with charts and controls also shrink now and then, for example when a placeholder
 * gives way. So it does not take every move upwards for a wish: only what follows a hand.
 */
export function useFollowEnd(): FollowEnd {
  const box = useRef<HTMLDivElement>(null)
  const content = useRef<HTMLDivElement>(null)
  const following = useRef(true)
  const [away, setAway] = useState(false)
  const toEnd = useCallback(() => {
    following.current = true
    const el = box.current
    el?.scrollTo({ top: el.scrollHeight, behavior: 'instant' })
  }, [])
  const stay = useCallback(() => {
    following.current = false
  }, [])

  useEffect(() => {
    const el = box.current!
    let hand = Number.NEGATIVE_INFINITY // when somebody last touched something
    let last = el.scrollTop
    const touched = () => (hand = performance.now())
    const moved = () => {
      const below = el.scrollHeight - el.scrollTop - el.clientHeight
      if (below < 32) following.current = true
      else if (el.scrollTop < last && performance.now() - hand < 1000) following.current = false
      last = el.scrollTop
      setAway(below > el.clientHeight / 2)
    }
    const resized = () => {
      if (following.current) toEnd()
      else moved()
    }
    const watch = new ResizeObserver(resized)
    watch.observe(el)
    watch.observe(content.current!)
    const hands = ['wheel', 'touchmove', 'pointerdown', 'keydown']
    for (const name of hands) el.addEventListener(name, touched, { passive: true })
    el.addEventListener('scroll', moved, { passive: true })
    return () => {
      watch.disconnect()
      for (const name of hands) el.removeEventListener(name, touched)
      el.removeEventListener('scroll', moved)
    }
  }, [toEnd])
  return { box, content, away, toEnd, stay }
}
