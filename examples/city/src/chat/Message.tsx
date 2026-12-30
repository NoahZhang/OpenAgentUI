import type { CatalogInput } from '@openagentui/core'
import { type ChatMessage, LiveSurface } from '@openagentui/react'
import { type ComponentProps, type KeyboardEvent, lazy, Suspense, useEffect, useRef, useState } from 'react'
import type { CityMap } from '../common/CityMap.tsx'
import { ICONS } from '../common/icons.tsx'
import type { Language } from '../common/language.tsx'
import { useSeconds } from '../common/use-seconds.ts'
import { useSettled } from '../common/use-settled.ts'
import { CHAT_WORDS } from './words.ts'

/** The map is larger than everything else together, and most answers have none. */
const LazyMap = lazy(() => import('../common/CityMap.tsx').then((m) => ({ default: m.CityMap })))
const PARTS = {
  CityMap: (props: ComponentProps<typeof CityMap>) => (
    <Suspense fallback={<div className="oaui-part message-map" />}>
      <LazyMap {...props} />
    </Suspense>
  ),
}
const Code = lazy(() => import('./Code.tsx').then((m) => ({ default: m.Code })))

/** Enter sends. Not while a Chinese or Japanese word is still being put together. */
export const isSend = (e: KeyboardEvent) =>
  e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && e.keyCode !== 229

export interface MessageProps {
  language: Language
  message: ChatMessage
  catalog: CatalogInput | null
  /** The last one can be answered again. */
  last: boolean
  /** Something is being written, here or further down. */
  busy: boolean
  /** What is being looked up right now. */
  doing: string | null
  /** The answer has begun, even if there is nothing to see of it yet. */
  begun: boolean
  onRetry: () => void
  onEdit: (text: string) => void
}

/** A question and its answer. */
export function Message({ language, message: m, catalog, last, busy, doing, begun, onRetry, onEdit }: MessageProps) {
  const words = CHAT_WORDS[language]
  const [draft, setDraft] = useState<string | null>(null)
  const [showCode, setShowCode] = useState(false)
  const [copied, setCopied] = useState(false)
  const answer = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), 1500)
    return () => clearTimeout(timer)
  }, [copied])

  const send = () => {
    if (!draft?.trim()) return
    setDraft(null)
    onEdit(draft)
  }
  return (
    <article className="message" data-last={last || undefined}>
      {draft === null ? (
        <div className="question">
          <h2 className="sr">{words.you}</h2>
          {!busy && !m.failed ? (
            <button
              type="button"
              className="quiet"
              aria-label={words.edit}
              title={words.edit}
              onClick={() => setDraft(m.ask)}>
              {ICONS.edit}
            </button>
          ) : null}
          <p>{m.ask}</p>
        </div>
      ) : (
        <form
          className="question-edit"
          onSubmit={(e) => {
            e.preventDefault()
            send()
          }}>
          <textarea
            aria-label={words.editing}
            value={draft}
            rows={Math.min(8, draft.split('\n').length + 1)}
            // biome-ignore lint/a11y/noAutofocus: it opens because somebody pressed "Edit"
            autoFocus
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setDraft(null)
              if (!isSend(e)) return
              e.preventDefault()
              send()
            }}
          />
          <div>
            <p>{words.replaces}</p>
            <button type="button" onClick={() => setDraft(null)}>
              {words.cancel}
            </button>
            <button type="submit" className="main" disabled={!draft.trim()}>
              {words.send}
            </button>
          </div>
        </form>
      )}

      <div className="answer" ref={answer}>
        <h2 className="sr">{words.answer}</h2>
        {m.live ? <Lookups done={doing ? m.lookups.slice(0, -1) : m.lookups} doing={doing} /> : null}
        <LiveSurface surface={m.surface} parts={PARTS} />
        {m.live ? <Writing language={language} message={m} quiet={doing !== null} begun={begun} /> : null}
        {m.failed ? <p className="sorry">{m.failed}</p> : null}
      </div>

      {m.pages.length && !m.live ? (
        <section className="sources">
          <h3>{words.pages}</h3>
          <ol>
            {m.pages.map((p) => (
              <li key={p.n} value={p.n}>
                <a href={p.url} target="_blank" rel="noopener noreferrer">
                  {p.title}
                </a>{' '}
                <span>{[p.site, p.date].filter(Boolean).join(language === 'en' ? ', ' : '，')}</span>
              </li>
            ))}
          </ol>
        </section>
      ) : null}

      {m.live ? null : (
        <div className="message-tools">
          {m.source !== undefined && navigator.clipboard ? (
            <button
              type="button"
              className="quiet"
              onClick={() =>
                navigator.clipboard.writeText(readable(answer.current!)).then(
                  () => setCopied(true),
                  () => {},
                )
              }>
              {copied ? ICONS.done : ICONS.copy}
              <span role="status">{copied ? words.copied : words.copy}</span>
            </button>
          ) : null}
          {last && !busy ? (
            <button type="button" className="quiet" onClick={onRetry}>
              {ICONS.retry}
              <span>{words.retry}</span>
            </button>
          ) : null}
          {m.source !== undefined ? (
            <button type="button" className="quiet" aria-expanded={showCode} onClick={() => setShowCode((v) => !v)}>
              {ICONS.code}
              <span>{words.code}</span>
            </button>
          ) : null}
        </div>
      )}
      {showCode && m.source !== undefined && catalog ? (
        <Suspense fallback={null}>
          <Code language={language} source={m.source} catalog={catalog} />
        </Suspense>
      ) : null}
    </article>
  )
}

/** The answer as people see it, without what is only there for screen readers. */
function readable(answer: HTMLElement): string {
  const skip = answer.querySelector('h2.sr')?.textContent ?? ''
  // biome-ignore lint/performance/useDomNodeTextContent: textContent has no line breaks, and what is hidden
  const text = answer.innerText.trim()
  return (skip && text.startsWith(skip) ? text.slice(skip.length) : text).trim()
}

function Lookups({ done, doing }: { done: readonly string[]; doing: string | null }) {
  if (!done.length && !doing) return null
  return (
    <ul className="lookups">
      {done.map((what, i) => (
        <li key={`${i} ${what}`}>
          {ICONS.done}
          {what}
        </li>
      ))}
      {doing ? (
        <li key="now" role="status">
          <i className="pulse" />
          {doing} …
        </li>
      ) : null}
    </ul>
  )
}

/** Something moves for as long as more is to come. Until there is something to see, it also says what is going on. */
function Writing({
  language,
  message: { surface, reads },
  quiet,
  begun,
}: {
  language: Language
  message: ChatMessage
  quiet: boolean
  begun: boolean
}) {
  const words = CHAT_WORDS[language]
  const [since] = useState(() => performance.now())
  const seconds = useSeconds(since)
  const label = useSettled(begun ? words.preparing(reads) : words.thinking(seconds))
  const [empty, setEmpty] = useState(surface.store.size === 0)
  useEffect(() => surface.store.watch(() => setEmpty(surface.store.size === 0)), [surface])
  if (quiet) return null
  return (
    <p className="writing">
      <i className="pulse" />
      {empty ? <span role="status">{label}</span> : null}
    </p>
  )
}
