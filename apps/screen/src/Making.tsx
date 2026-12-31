import { toJavaScript } from '@openagentui/core'
import type { Screen } from '@openagentui/react'
import { useEffect, useRef, useState } from 'react'
import { ICONS } from '../../../examples/city/src/common/icons.tsx'
import type { Language } from '../../../examples/city/src/common/language.tsx'
import { paint } from '../../../examples/city/src/common/paint.tsx'
import type { Info } from '../../../examples/city/src/common/port.ts'
import { plain } from '../../../examples/city/src/common/thoughts.ts'
import { MAKING_WORDS } from './making-words.ts'
import './making.css'

/** How the picture came about: what the model wrote, and what became of it. */
export function Making({ language, talk, onClose }: { language: Language; talk: Screen; onClose: () => void }) {
  const words = MAKING_WORDS[language]
  const [shown, setShown] = useState('')
  const [compiled, setCompiled] = useState(false)
  const scroll = useRef<HTMLPreElement>(null)
  const follow = useRef(true)
  const seen = useRef(0)
  const { raw, phase, steps } = talk
  const busy = phase === 'thinking' || phase === 'writing'
  // Whoever moved a panel by hand has written nothing, and neither has who brought back a picture. There is the document.
  const last = steps.at(-1)
  const unwritten = !busy && (last?.by === 'hand' || last?.by === 'kept') ? last : undefined
  // The last answer has nothing to do with a picture that was brought back.
  const answer = unwritten?.by === 'kept' ? null : talk.answer
  const model = (talk.app as Info | undefined)?.model

  // `answer` and `steps` say when there is something else to read.
  // biome-ignore lint/correctness/useExhaustiveDependencies: what is read from `raw` changes without telling
  useEffect(() => {
    let frame = 0
    const tick = () => {
      setShown(compiled ? toJavaScript(raw.program) : (unwritten?.source ?? raw.text))
      const el = scroll.current
      if (el && follow.current) el.scrollTop = el.scrollHeight
      if (busy) frame = requestAnimationFrame(tick)
    }
    tick()
    return () => cancelAnimationFrame(frame)
  }, [busy, raw, compiled, answer?.startedAt, steps])

  const seconds = (at?: number) => (at && answer ? words.seconds(((at - answer.startedAt) / 1000).toFixed(1)) : '—')
  const facts = [
    [words.firstWord, seconds(answer?.firstAt)],
    [words.firstDrawn, seconds(answer?.drawnAt)],
    [words.allWritten, busy ? '…' : seconds(answer?.endedAt)],
    [words.length, words.characters((unwritten?.source ?? raw.text).length.toLocaleString(language))],
    [words.elements, words.elementsOf(talk.surface?.store.size ?? 0)],
    [words.updates, words.updatesOf(raw.updates)],
  ]
  return (
    <aside className="making" aria-label={words.title}>
      <header>
        <h2 className="sr">{words.title}</h2>
        <div className="making-views" role="group" aria-label={words.show}>
          <button type="button" aria-pressed={!compiled} onClick={() => setCompiled(false)}>
            {words.written}
          </button>
          <button type="button" aria-pressed={compiled} onClick={() => setCompiled(true)}>
            {words.compiled}
          </button>
        </div>
        <span>
          {unwritten
            ? words[unwritten.by === 'kept' ? 'kept' : 'byHand']
            : !answer
              ? ''
              : answer.by === 'prepared'
                ? words.prepared
                : model
                  ? words.by(model)
                  : words.live}
        </span>
        <button type="button" className="making-close" onClick={onClose} aria-label={words.close}>
          {ICONS.close}
        </button>
      </header>
      {answer?.lookups.length ? (
        <ol className="looked">
          {answer.lookups.map((what, i) => (
            <li key={`${i} ${what}`}>{what}</li>
          ))}
        </ol>
      ) : null}
      <pre
        ref={scroll}
        onScroll={(e) => {
          const el = e.currentTarget
          if (el.scrollHeight - el.scrollTop - el.clientHeight < 40) follow.current = true
          else if (el.scrollTop < seen.current) follow.current = false // somebody is reading further up
          seen.current = el.scrollTop
        }}>
        {answer?.thoughts && !compiled ? (
          <span className="making-thoughts">
            {plain(answer.thoughts).trim()}
            {phase === 'thinking' ? <i className="caret" /> : null}
          </span>
        ) : null}
        {paint(shown)}
        {phase === 'writing' ? <i className="caret" /> : null}
      </pre>
      {talk.pages.length && !busy ? (
        <section className="pages">
          <h3>{words.pages}</h3>
          <ul>
            {talk.pages.map((p) => (
              <li key={p.n}>
                <a href={p.url} target="_blank" rel="noopener noreferrer">
                  {p.title}
                </a>
                <span>{[p.site, p.date].filter(Boolean).join(language === 'en' ? ', ' : '，')}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <dl>
        {facts.map(([what, value]) => (
          <div key={what}>
            <dt>{what}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <p>{words.sandbox(talk.surface?.mode !== 'inline')}</p>
    </aside>
  )
}
