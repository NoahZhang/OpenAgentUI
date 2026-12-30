import { useEffect, useState } from 'react'

/** The same a moment later. A text that is gone again by then would only have flickered. */
export function useSettled(text: string, ms = 200): string {
  const [settled, setSettled] = useState(text)
  useEffect(() => {
    const timer = setTimeout(() => setSettled(text), ms)
    return () => clearTimeout(timer)
  }, [text, ms])
  return settled
}
