import { useEffect, useState } from 'react'
import type { Surface } from './surface.ts'

export interface Freshness {
  /** When the oldest data on screen was read. Unknown before the first round. */
  at?: number
  /** Some of it could not be read again, and is still from back then. */
  stale: boolean
}

/** Reads what is on screen again every so often, for screens that stay on. 0 turns it off. */
export function useRefresh(surface: Surface | null, seconds: number): Freshness {
  const [fresh, setFresh] = useState<Freshness>({ stale: false })
  useEffect(() => {
    setFresh({ stale: false })
    if (!surface || !(seconds > 0)) return
    let reading = false
    const timer = setInterval(async () => {
      if (document.hidden) return // nobody is looking
      // The last round is still under way, for example because the connection is gone. The numbers get old.
      if (reading) return setFresh({ at: surface.readAt, stale: true })
      reading = true
      const { failed } = await surface.refresh()
      reading = false
      setFresh({ at: surface.readAt, stale: failed.length > 0 })
    }, seconds * 1000)
    return () => clearInterval(timer)
  }, [surface, seconds])
  return fresh
}
