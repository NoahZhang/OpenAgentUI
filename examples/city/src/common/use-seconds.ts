import { useEffect, useState } from 'react'

/** Seconds since a time from performance.now(). The first words can take a while, and a running clock says that it is still at work. */
export function useSeconds(since: number): number {
  const [now, setNow] = useState(since)
  useEffect(() => {
    const timer = setInterval(() => setNow(performance.now()), 500)
    return () => clearInterval(timer)
  }, [])
  return Math.max(0, Math.floor((now - since) / 1000))
}
