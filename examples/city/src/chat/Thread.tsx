import { useChat, useFollowEnd } from '@openagentui/react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { cityCatalog } from '../../shared/catalog.ts'
import { ICONS } from '../common/icons.tsx'
import { habit, type Kept } from '../common/keep.ts'
import type { Language } from '../common/language.tsx'
import { type Info, STANDALONE } from '../common/port.ts'
import { Settings } from '../common/Settings.tsx'
import { Composer } from './Composer.tsx'
import { Message } from './Message.tsx'
import type { Threads } from './threads.ts'
import { CHAT_WORDS } from './words.ts'

export interface ThreadProps {
  language: Language
  threads: Threads
  id: string
  /** What was typed here before and not sent. */
  draft: string
  onDraft: (text: string) => void
  /** What it is about, as soon as that is known. */
  onInfo: (info: Info) => void
  /** There is something new in it. */
  onChange: () => void
  onKeep: (kept: Pick<Kept, 'steps'>) => void
  /** Settings are open, and why. */
  setup: { why?: string } | null
  onSetup: (setup: { why?: string } | null) => void
}

/** One chat: its messages, and the place to go on. */
export function Thread({
  language,
  threads,
  id,
  draft: first,
  onDraft,
  onInfo,
  onChange,
  onKeep,
  setup,
  onSetup,
}: ThreadProps) {
  const words = CHAT_WORDS[language]
  const [port] = useState(() => threads.open(id))
  const [online, setOnline] = useState(() => habit('online') !== 'off')
  const [draft, setDraft] = useState(first)
  const [said, setSaid] = useState<string | null>(null)
  const chat = useChat(port, {
    catalog: (app: Info) => cityCatalog(app.ontology, language),
    onAction: (name, params, talk) => {
      if (name === 'ask') talk.ask((params as { text: string }).text, { search: online })
    },
  })
  const info = chat.app as Info | undefined
  const catalog = useMemo(() => (info ? cityCatalog(info.ontology, language) : null), [info, language])
  const { messages, unanswered } = chat
  // While a finished answer is being repaired, people can go on.
  const busy = messages.some((m) => m.live)

  const tell = useRef({ onInfo, onChange, onDraft, onKeep })
  tell.current = { onInfo, onChange, onDraft, onKeep }
  useEffect(() => {
    if (info) tell.current.onInfo(info)
  }, [info])
  useEffect(() => tell.current.onDraft(draft), [draft])
  useEffect(() => {
    tell.current.onKeep({ steps: chat.steps })
    if (chat.steps.length) tell.current.onChange()
  }, [chat.steps])
  // A question that was stopped before anything came of it goes back to where it was typed.
  useEffect(() => {
    if (unanswered) setDraft((d) => d || unanswered)
  }, [unanswered])
  // The newer message counts: a lost connection must not hide behind "Connected to …".
  useEffect(() => {
    if (chat.notice) setSaid(null)
  }, [chat.notice])

  const { box, content, away, toEnd, stay } = useFollowEnd()
  const ask = (text: string) => {
    if (!text.trim() || busy) return
    setSaid(null)
    // Nobody there to answer. Keep the question, it is asked once there is.
    if (!chat.open && info?.settings && !chat.hints.some((h) => h.ask === text.trim()))
      return onSetup({ why: words.needsModel })
    setDraft('')
    toEnd()
    chat.ask(text, { search: online })
  }

  return (
    <>
      <div className="scroll" ref={box}>
        <div className="thread" ref={content} data-empty={messages.length === 0 || undefined}>
          {messages.length === 0 && info ? (
            <div className="welcome">
              <h1>{words.welcome(info.ontology.name)}</h1>
              <p>{words.about}</p>
              <ul>
                {chat.hints.map((h) => (
                  <li key={h.ask}>
                    <button type="button" onClick={() => ask(h.ask)}>
                      {h.ask}
                    </button>
                  </li>
                ))}
              </ul>
              {info.sample ? <p className="note">{words.sample}</p> : null}
            </div>
          ) : null}
          {messages.map((m, i) => (
            <Message
              // An answer that is written again is another one.
              key={`${m.number} ${m.ask}`}
              language={language}
              message={m}
              catalog={catalog}
              last={i === messages.length - 1}
              busy={busy}
              doing={m.live ? chat.doing : null}
              begun={m.live && chat.phase === 'writing'}
              onRetry={() => (m.failed ? chat.ask(m.ask, { search: online }) : chat.retry({ search: online }))}
              onEdit={(text) => chat.edit(m.number, text, { search: online })}
              onRead={stay}
            />
          ))}
        </div>
      </div>

      <footer className="foot">
        {away ? (
          <button type="button" className="round latest" aria-label={words.latest} onClick={toEnd}>
            {ICONS.down}
          </button>
        ) : null}
        <p className="notice" role="status">
          {said ??
            (chat.phase === 'connecting'
              ? words.connecting
              : messages.at(-1)?.failed === chat.notice
                ? ''
                : chat.notice)}
        </p>
        {messages.length && !busy && chat.hints.length ? (
          <div className="next">
            {chat.hints.slice(0, 3).map((h) => (
              <button key={h.ask} type="button" onClick={() => ask(h.ask)}>
                {h.ask}
              </button>
            ))}
          </div>
        ) : null}
        <Composer
          language={language}
          draft={draft}
          onDraft={setDraft}
          onSend={ask}
          onStop={chat.stop}
          busy={busy}
          fresh={messages.length === 0}
          online={info?.search ? online : undefined}
          onOnline={() => setOnline(habit('online', online ? 'off' : 'on') !== 'off')}
        />
      </footer>

      {STANDALONE || info?.settings ? (
        <Settings
          language={language}
          open={setup !== null}
          why={setup?.why}
          now={info?.model}
          onClose={() => onSetup(null)}
          onSaved={(message) => {
            onSetup(null)
            if (!draft.trim()) return setSaid(message)
            // Go on with what was being asked. An answer says more than a message.
            setDraft('')
            toEnd()
            chat.ask(draft, { search: online })
          }}
        />
      ) : null}
    </>
  )
}
