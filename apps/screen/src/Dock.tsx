import type { Hint } from '@openagentui/core'
import { type FormEvent, type ReactNode, useEffect, useRef } from 'react'
import { ICONS } from '../../../examples/city/src/common/icons.tsx'
import { LANGUAGES, type Language } from '../../../examples/city/src/common/language.tsx'
import { ARRANGE } from './arranging.tsx'
import { PHONE } from './Phones.tsx'
import type { ScreenWords } from './words.ts'

export interface DockProps {
  words: ScreenWords
  /** What is going on, or went wrong. */
  status: ReactNode
  draft: string
  onDraft: (text: string) => void
  onAsk: (text: string) => void
  /** An answer is on its way. */
  busy: boolean
  onStop: () => void
  /** Something has been asked before. */
  goesOn: boolean
  hints: readonly Hint[]
  /** Null where the browser cannot listen. */
  voice: { on: boolean; toggle: () => void } | null
  /** Undefined where there is no web search. */
  online?: boolean
  onOnline: () => void
  onUndo?: () => void
  /** What moving and resizing the panels is called. */
  arrange: string
  onArrange?: () => void
  /** What the pictures are called that are kept, and whether they are open. */
  pictures: string
  shelf: boolean
  onShelf?: () => void
  /** Phones as remotes. Undefined where none can reach the server. `here` is that one is in somebody's hand. */
  phones?: { name: string; here: boolean; on: boolean; toggle: () => void }
  making: boolean
  onMaking: () => void
  /** Undefined where others look after the settings. */
  onSettings?: () => void
  /** There is no model yet, so this is the next thing to do. */
  needsSettings: boolean
  otherLanguage: Language
  onLanguage: (language: Language) => void
}

/** Everything the operator can do with the screen itself. It goes away when nobody uses it. */
export function Dock(p: DockProps) {
  const { words } = p
  const input = useRef<HTMLInputElement>(null)
  // On a screen with a keyboard in front of it, whatever is typed is meant for it.
  useEffect(() => {
    const typed = (e: KeyboardEvent) => {
      if (document.activeElement === document.body && [...e.key].length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey)
        input.current?.focus()
    }
    addEventListener('keydown', typed)
    return () => removeEventListener('keydown', typed)
  }, [])
  return (
    <div className="dock">
      <p className="dock-status" role="status">
        {p.status}
      </p>
      <form
        onSubmit={(e: FormEvent) => {
          e.preventDefault()
          p.onAsk(p.draft)
        }}>
        {p.voice ? (
          <button
            type="button"
            className="dock-mic"
            onClick={p.voice.toggle}
            aria-pressed={p.voice.on}
            aria-label={p.voice.on ? words.stopSpeaking : words.speak}>
            {ICONS.mic}
          </button>
        ) : null}
        <label htmlFor="ask" className="sr">
          {words.ask}
        </label>
        <input
          ref={input}
          id="ask"
          value={p.draft}
          onChange={(e) => p.onDraft(e.target.value)}
          autoComplete="off"
          placeholder={p.goesOn ? words.more : words.first}
        />
        {p.online !== undefined ? (
          <button
            type="button"
            className="dock-online"
            aria-pressed={p.online}
            aria-label={words.onlineLabel}
            title={p.online ? words.onlineOn : words.onlineOff}
            onClick={p.onOnline}>
            {ICONS.globe}
            {words.online}
          </button>
        ) : null}
        {p.busy ? (
          <button type="button" className="dock-go" onClick={p.onStop}>
            {words.stop}
          </button>
        ) : (
          <button type="submit" className="dock-go" disabled={!p.draft.trim()}>
            {words.go}
          </button>
        )}
      </form>
      <div className="dock-row">
        <div className="dock-hints">
          {p.hints.map((h) => (
            <button key={h.ask} type="button" onClick={() => p.onAsk(h.ask)} disabled={p.busy}>
              {h.ask}
            </button>
          ))}
        </div>
        <div className="dock-tools">
          <Tool name={words.undo} icon={ICONS.undo} onClick={p.onUndo} />
          <Tool name={p.arrange} icon={ARRANGE} onClick={p.onArrange} className="dock-arrange" />
          <Tool name={p.pictures} icon={PICTURES} onClick={p.onShelf} on={p.shelf} />
          {p.phones ? (
            <Tool name={p.phones.name} icon={PHONE} onClick={p.phones.toggle} on={p.phones.on} here={p.phones.here} />
          ) : null}
          <Tool name={words.making} icon={ICONS.code} onClick={p.onMaking} on={p.making} />
          {p.onSettings ? (
            <Tool name={words.settings} icon={ICONS.settings} onClick={p.onSettings} call={p.needsSettings} />
          ) : null}
          <button type="button" lang={p.otherLanguage} onClick={() => p.onLanguage(p.otherLanguage)}>
            {LANGUAGES[p.otherLanguage]}
          </button>
          <Tool name={words.fullscreen} icon={ICONS.full} onClick={fullScreen} />
        </div>
      </div>
    </div>
  )
}

function Tool({
  name,
  icon,
  onClick,
  on,
  call,
  here,
  className,
}: {
  name: string
  icon: ReactNode
  onClick?: () => void
  on?: boolean
  call?: boolean
  here?: boolean
  className?: string
}) {
  return (
    <button
      type="button"
      className={className}
      aria-label={name}
      title={name}
      aria-pressed={on}
      data-call={call || undefined}
      data-here={here || undefined}
      disabled={!onClick}
      onClick={onClick}>
      {icon}
    </button>
  )
}

const PICTURES = (
  <svg viewBox="0 0 24 24" aria-hidden="true" className="icon">
    <path d="M7.5 4.5h13v9.5h-13zM3.5 8.5v10.5h13" />
  </svg>
)

const fullScreen = () =>
  void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(
    () => {},
  )
