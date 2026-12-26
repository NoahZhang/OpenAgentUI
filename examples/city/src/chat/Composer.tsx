import { useLayoutEffect, useRef } from 'react'
import { ICONS } from '../common/icons.tsx'
import type { Language } from '../common/language.tsx'
import { useVoice } from '../common/voice.ts'
import { isSend } from './Message.tsx'
import { CHAT_WORDS } from './words.ts'

export interface ComposerProps {
  language: Language
  draft: string
  onDraft: (text: string) => void
  onSend: (text: string) => void
  onStop: () => void
  busy: boolean
  /** Nothing has been asked yet. */
  fresh: boolean
  /** Whether the web may be searched. Left out where there is no search. */
  online?: boolean
  onOnline: () => void
}

/** Where questions are typed or spoken. It grows with what is in it. */
export function Composer({ language, draft, onDraft, onSend, onStop, busy, fresh, online, onOnline }: ComposerProps) {
  const words = CHAT_WORDS[language]
  const field = useRef<HTMLTextAreaElement>(null)
  // biome-ignore lint/correctness/useExhaustiveDependencies: the text decides the height
  useLayoutEffect(() => {
    const el = field.current!
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }, [draft])
  const voice = useVoice(language, (heard, final) => {
    onDraft(heard)
    if (final) onSend(heard)
  })
  return (
    <form
      className="composer"
      onSubmit={(e) => {
        e.preventDefault()
        onSend(draft)
      }}>
      <label htmlFor="ask" className="sr">
        {words.ask}
      </label>
      <textarea
        id="ask"
        ref={field}
        rows={1}
        value={draft}
        placeholder={fresh ? words.first : words.more}
        onChange={(e) => onDraft(e.target.value)}
        onKeyDown={(e) => {
          if (!isSend(e)) return
          e.preventDefault()
          if (!busy) onSend(draft)
        }}
      />
      <div className="composer-tools">
        {online === undefined ? null : (
          <button
            type="button"
            className="pill"
            aria-pressed={online}
            aria-label={words.onlineLabel}
            title={online ? words.onlineOn : words.onlineOff}
            onClick={onOnline}>
            {ICONS.globe}
            {words.online}
          </button>
        )}
        {voice ? (
          <button
            type="button"
            className="round mic"
            aria-pressed={voice.on}
            aria-label={voice.on ? words.stopSpeaking : words.speak}
            onClick={voice.toggle}>
            {ICONS.mic}
          </button>
        ) : null}
        {busy ? (
          <button type="button" className="round main" aria-label={words.stop} onClick={onStop}>
            {ICONS.stop}
          </button>
        ) : (
          <button type="submit" className="round main" aria-label={words.send} disabled={!draft.trim()}>
            {ICONS.send}
          </button>
        )}
      </div>
    </form>
  )
}
