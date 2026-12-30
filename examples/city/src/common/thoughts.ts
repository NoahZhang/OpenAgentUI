import { useEffect, useRef, useState } from 'react'

/** What a model thinks is Markdown now and then. It is shown as plain text, where the marks for that only get in the way. */
export const plain = (thoughts: string): string =>
  thoughts.replace(/\*\*(\S|\S.*?\S)\*\*/g, '$1').replace(/^#{1,6}[ \t]+/gm, '')

/** This much is enough to find the last sentence in. */
const TAIL = 1200
const SENTENCE = /[^。！？；!?\n]+?(?:[。！？；!?]+[」』”’)）]*|\.(?=\s)|\n)/g

/**
 * The last sentence that is complete, for a single line about what is being thought. The one that is still being
 * written would change with every word, and code says nothing to whoever only looks at the screen.
 */
export function lastSentence(thoughts: string): string {
  const sentences = plain(thoughts.slice(-TAIL)).match(SENTENCE) ?? []
  if (thoughts.length > TAIL) sentences.shift() // only the end of one
  return (
    sentences
      .map((s) => s.replace(/^\s*(?:[-*•>]|\d+[.)、])\s*/, '').trim())
      .findLast((s) => s.length > 3 && !/[<>{}=`]|\w\(/.test(s)) ?? ''
  )
}

/** The newest of these texts, but each of them for long enough to be read. */
export function useUnhurried(text: string, ms: number): string {
  const [shown, setShown] = useState(text)
  const since = useRef(Number.NEGATIVE_INFINITY)
  useEffect(() => {
    if (text === shown) return
    const show = () => {
      since.current = performance.now()
      setShown(text)
    }
    const timer = setTimeout(show, Math.max(0, since.current + ms - performance.now()))
    return () => clearTimeout(timer)
  }, [text, shown, ms])
  return shown
}
