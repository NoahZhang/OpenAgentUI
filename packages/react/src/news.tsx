import { type CSSProperties, type ReactNode, useEffect, useState } from 'react'
import { placesOf } from './changes.ts'

/** What a value was until news has changed it, and which news that was. */
export interface Before<T> {
  value: T
  at: number
}

/**
 * What this value was before, for a while after news has changed it. Undefined for whatever people do themselves, as
 * they know about that. `news` is $news, see PartExtras. Give it the same list as long as nothing is different in it.
 */
export function useBefore<T>(value: T, news: number | undefined, seconds: number): Before<T> | undefined {
  const [seen, setSeen] = useState<{ value: T; news?: number; before?: Before<T> }>({ value, news })
  let { before } = seen
  const same = Object.is(seen.value, value)
  if (!same || seen.news !== news) {
    if (!same) before = seen.news === news ? undefined : { value: seen.value, at: news ?? 0 }
    setSeen({ value, news, before })
  }
  useEffect(() => {
    if (!before) return
    const over = () => setSeen((now) => (now.before === before ? { ...now, before: undefined } : now))
    const timer = setTimeout(over, seconds * 1000)
    return () => clearTimeout(timer)
  }, [before, seconds])
  return before
}

/** A few signs around digits, and no words. */
const isNumber = (text: string) => text.length <= 24 && /^[^\p{L}]*\d[^\p{L}]*$/u.test(text)
const amount = (text: string) => Number(text.replace(/[^\d.-]/g, ''))

/** Seconds until a number has rolled over. The style sheet needs less. */
const ROLL = 1.2

/** From one number to the next, in those places that are different. After that it is a number like any other. */
function Roll({ was, text }: { was: string; text: string }) {
  const [over, setOver] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setOver(true), ROLL * 1000)
    return () => clearTimeout(timer)
  }, [])
  if (over) return <>{text}</>
  const places = placesOf(was, text)
  const first = places.findIndex((place) => place.was !== place.is)
  return (
    <span className="oaui-roll" data-down={amount(text) < amount(was) || undefined}>
      {places.map(({ was, is }, i) =>
        was === is ? (
          is
        ) : (
          <span key={i} style={{ '--oaui-late': i - first } as CSSProperties}>
            <i aria-hidden="true">{was}</i>
            <b>{is}</b>
          </span>
        ),
      )}
    </span>
  )
}

/** A text that may be another one because of news. A number rolls over then, and words come in softly. */
export function Fresh({
  text,
  news,
  children,
}: {
  text: string
  news: number | undefined
  /** What to show for it, where that is more than the text. */
  children?: ReactNode
}) {
  const before = useBefore(text, news, 4)
  if (!before) return <>{children ?? text}</>
  if (!children && isNumber(before.value) && isNumber(text))
    return <Roll key={before.at} was={before.value} text={text} />
  return (
    <span key={before.at} className="oaui-fresh">
      {children ?? text}
    </span>
  )
}
