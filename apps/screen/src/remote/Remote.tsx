import { type ComponentType, type FormEvent, useEffect, useRef, useState } from 'react'
import { ICONS } from '../../../../examples/city/src/common/icons.tsx'
import type { Language } from '../../../../examples/city/src/common/language.tsx'
import { useVoice } from '../../../../examples/city/src/common/voice.ts'
import type { SmallProps } from '../../flights/Small.tsx'
import type { Board, Errand } from '../../shared/remote.ts'
import { ControlRow } from './Controls.tsx'
import { useLine } from './line.ts'
import { REMOTE_WORDS, type RemoteWords } from './words.ts'

/** What stands in the place of the scene, by what the screen is about. Without one, there are only the names. */
export type Smalls = Record<string, () => Promise<{ Small: ComponentType<SmallProps> }>>

/** A big screen in somebody's hand: what it shows by name, and everything that can be done with it from afar. */
export function Remote({ smalls }: { smalls: Smalls }) {
  const { state, board, looks, say, onView } = useLine()
  const language: Language = /^zh/i.test(board?.language ?? navigator.language) ? 'zh-CN' : 'en'
  const words = REMOTE_WORDS[language]
  const about = board?.about
  const [Small, setSmall] = useState<ComponentType<SmallProps> | null>(null)
  useEffect(() => {
    setSmall(null)
    if (about && Object.hasOwn(smalls, about)) void smalls[about]().then((m) => setSmall(() => m.Small))
  }, [about, smalls])
  const { look = 'light', title } = board ?? {}
  useEffect(() => {
    document.documentElement.dataset.theme = look
    document.documentElement.lang = language
    if (title) document.title = title
  }, [look, language, title])

  if (!board || state === 'new' || state === 'unknown')
    return (
      <main className="alone">
        {state === 'connecting' ? <i className="spin" aria-hidden="true" /> : PHONE}
        <h1 role="status">{words.states[state === 'here' ? 'connecting' : state]}</h1>
        {state === 'new' || state === 'unknown' ? <p>{words.scan}</p> : null}
      </main>
    )
  const pick = (name: string | null) => {
    navigator.vibrate?.(8)
    say({ do: 'pick', name })
  }
  const { spots, picked, heading, alarm, undo } = board
  return (
    <main data-off={state !== 'here' || undefined}>
      <header>
        <h1>{board.title}</h1>
        <p role="status" data-state={state}>
          {words.states[state]}
        </p>
        {undo ? (
          <button type="button" aria-label={words.undo} title={words.undo} onClick={() => say({ do: 'undo' })}>
            {ICONS.undo}
          </button>
        ) : null}
      </header>
      {alarm ? <Alarm alarm={alarm} words={words} say={say} /> : null}
      <section className="scene" data-bare={Small && spots.length ? undefined : true}>
        {heading ? <h2>{heading}</h2> : null}
        {Small && spots.length ? (
          <Small
            spots={spots}
            picked={picked}
            onPick={pick}
            onLook={(view) => say({ do: 'look', view })}
            onView={onView}
          />
        ) : null}
        {spots.length ? <Places spots={spots} picked={picked} whole={words.whole} onPick={pick} /> : null}
      </section>
      <Pictures board={board} looks={looks} words={words} say={say} />
      {board.controls.length ? (
        <section>
          <h2>{words.controls}</h2>
          <div className="group">
            {board.controls.map((control) => (
              <ControlRow
                key={control.id}
                control={control}
                language={language}
                words={words}
                onSet={(value) => say({ do: 'set', id: control.id, value })}
              />
            ))}
          </div>
        </section>
      ) : null}
      {board.panels.length ? (
        <section>
          <h2>{words.panels}</h2>
          <div className="panels">
            {board.panels.map(({ id, title }) => {
              const on = id === board.large
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={on}
                  aria-label={on ? words.reduce(title) : words.enlarge(title)}
                  onClick={() => say({ do: 'enlarge', id: on ? null : id })}>
                  {on ? SMALLER : LARGER}
                  <span>{title}</span>
                </button>
              )
            })}
          </div>
        </section>
      ) : null}
      <Say board={board} language={language} words={words} say={say} />
    </main>
  )
}

interface Part {
  words: RemoteWords
  say: (errand: Errand) => void
}

function Places({
  spots,
  picked,
  whole,
  onPick,
}: {
  spots: Board['spots']
  picked: string | null
  whole: string
  onPick: (name: string | null) => void
}) {
  const row = useRef<HTMLDivElement>(null)
  // Somebody may have picked it on the globe, or on the screen itself.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `picked` says when
  useEffect(() => {
    const chosen = row.current?.querySelector<HTMLElement>('[aria-pressed="true"]')
    if (!chosen || !row.current) return
    const { offsetLeft, offsetWidth } = chosen
    row.current.scrollTo({ left: offsetLeft + offsetWidth / 2 - row.current.clientWidth / 2, behavior: 'smooth' })
  }, [picked])
  return (
    <div className="chips" ref={row}>
      {[null, ...spots.map(({ name }) => name)].map((name) => (
        <button key={name ?? ''} type="button" aria-pressed={name === picked} onClick={() => onPick(name)}>
          {name ?? whole}
        </button>
      ))}
    </div>
  )
}

function Pictures({ board, looks, words, say }: Part & { board: Board; looks: Readonly<Record<string, string>> }) {
  const { pictures, shown, playing } = board
  if (!pictures.length) return null
  return (
    <section>
      <h2>{words.pictures}</h2>
      {pictures.length > 1 ? (
        <button type="button" className="play" aria-pressed={playing} onClick={() => say({ do: 'play', on: !playing })}>
          {playing ? PAUSE : PLAY}
          {playing ? words.pause : words.play}
        </button>
      ) : null}
      <div className="pictures">
        {pictures.map(({ id, title }) => (
          <button key={id} type="button" aria-pressed={id === shown} onClick={() => say({ do: 'show', id })}>
            {/^data:image\/jpeg/.test(looks[id] ?? '') ? <img src={looks[id]} alt="" /> : <i />}
            <span>{title}</span>
          </button>
        ))}
      </div>
    </section>
  )
}

function Alarm({ alarm, words, say }: Part & { alarm: NonNullable<Board['alarm']> }) {
  return (
    <div className="alarm" role="alert" data-level={alarm.level}>
      <strong>{alarm.title}</strong>
      <p>
        {alarm.note ?? words.levels[alarm.level]}
        {alarm.more ? ` · ${words.others(alarm.more)}` : ''}
      </p>
      <div>
        {alarm.go ? (
          <button type="button" data-main onClick={() => say({ do: 'alarm', go: true })}>
            {words.go}
          </button>
        ) : null}
        <button type="button" onClick={() => say({ do: 'alarm', go: false })}>
          {words.close}
        </button>
      </div>
    </div>
  )
}

/** Asking for something else. Without a model, only for what is prepared. */
function Say({ board, language, words, say }: Part & { board: Board; language: Language }) {
  const { busy, notice, free, hints } = board
  const [text, setText] = useState('')
  const send = (text: string) => {
    if (!text.trim()) return
    setText('')
    ;(document.activeElement as HTMLElement | null)?.blur()
    say({ do: 'ask', text: text.trim() })
  }
  const voice = useVoice(language, (heard, final) => {
    setText(heard)
    if (final) send(heard)
  })
  if (!free && !hints.length && !busy) return null
  return (
    <footer>
      {busy ? (
        <div className="busy" role="status">
          <i className="spin" aria-hidden="true" />
          <span>{words.busy}</span>
          <button type="button" onClick={() => say({ do: 'stop' })}>
            {words.stop}
          </button>
        </div>
      ) : (
        <>
          {notice ? <p role="status">{notice}</p> : null}
          {hints.length ? (
            <div className="chips" role="group" aria-label={words.first}>
              {hints.map((hint) => (
                <button key={hint} type="button" onClick={() => send(hint)}>
                  {hint}
                </button>
              ))}
            </div>
          ) : null}
          {free ? (
            <form
              onSubmit={(e: FormEvent) => {
                e.preventDefault()
                send(text)
              }}>
              {voice && isSecureContext ? (
                <button
                  type="button"
                  aria-pressed={voice.on}
                  aria-label={voice.on ? words.stopSpeaking : words.speak}
                  onClick={voice.toggle}>
                  {ICONS.mic}
                </button>
              ) : null}
              <input
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder={words.ask}
                aria-label={words.ask}
                autoComplete="off"
                enterKeyHint="send"
              />
              <button type="submit" disabled={!text.trim()} aria-label={words.send}>
                {SEND}
              </button>
            </form>
          ) : null}
        </>
      )}
    </footer>
  )
}

const icon = (path: string, filled = false) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" className="icon">
    <path d={path} {...(filled ? { fill: 'currentColor', stroke: 'none' } : {})} />
  </svg>
)
const PHONE = icon(
  'M8 3h8a1.5 1.5 0 0 1 1.5 1.5v15A1.5 1.5 0 0 1 16 21H8a1.5 1.5 0 0 1-1.5-1.5v-15A1.5 1.5 0 0 1 8 3zM11 18h2',
)
const PLAY = icon('M8 5.5v13l10.5-6.5z', true)
const PAUSE = icon('M7 5.5h3.4v13H7zM13.6 5.5H17v13h-3.4z', true)
const LARGER = icon('M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7')
const SMALLER = icon('M20 10h-6V4M14 10l7-7M4 14h6v6M10 14l-7 7')
const SEND = icon('M12 19V5M5.5 11.5 12 5l6.5 6.5')
