import type { Json } from '@openagentui/core'
import {
  type Answer,
  type Freshness,
  LiveSurface,
  type Parts,
  type Surface,
  useConversation,
  useRefresh,
} from '@openagentui/react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { cityCatalog, type Kind } from '../../../examples/city/shared/catalog.ts'
import { habit, type Kept, keep } from '../../../examples/city/src/common/keep.ts'
import { LANGUAGES, type Language } from '../../../examples/city/src/common/language.tsx'
import { type Info, localPort, remotePort, STANDALONE } from '../../../examples/city/src/common/port.ts'
import { Settings } from '../../../examples/city/src/common/Settings.tsx'
import { useSeconds } from '../../../examples/city/src/common/use-seconds.ts'
import { useSettled } from '../../../examples/city/src/common/use-settled.ts'
import { useVoice } from '../../../examples/city/src/common/voice.ts'
import { Arrange, ArrangeBar } from './Arrange.tsx'
import { InHand, useArranging } from './arranging.tsx'
import { ARRANGING_WORDS } from './arranging-words.ts'
import { Dock } from './Dock.tsx'
import { Frame, Over, PLACE_PARTS } from './frame.tsx'
import { Making } from './Making.tsx'
import { useAway } from './presence.ts'
import { steady } from './steady.ts'
import { Thought } from './Thought.tsx'
import { byItself, type Sign, Tour } from './tour.ts'
import { SCREEN_WORDS, type ScreenWords } from './words.ts'

export interface ScreenProps {
  /** What the screen is about, by its name in subjects.ts: what a model is told, and the components that draw it. */
  about: string
  kind: Kind
  parts: Parts
  language: Language
  onLanguage: (language: Language) => void
  /** From the version of this page that was open before. */
  kept: Kept
}

const asked = new URLSearchParams(location.search)
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
/** Seconds without anybody before the screen goes round by itself. ?tour=30 is sooner, and ?tour=0 is never. */
const TOUR = asked.has('tour') ? Number(asked.get('tour')) || 0 : calm ? 0 : 60
/** The same before the controls go out of the way. */
const DOCK = 15

export function App({ about, kind, parts: own, language, onLanguage, kept }: ScreenProps) {
  const words = SCREEN_WORDS[language]
  const surface = useRef<Surface>(null)
  // One screen for as long as this is open. Another language is another screen.
  const [port] = useState(() =>
    steady(
      STANDALONE
        ? localPort(kind, language, kept.steps)
        : remotePort('screen', asked.get('screen') ?? 'main', language, about),
      () => void surface.current?.refresh(),
    ),
  )
  const parts = useMemo(() => ({ ...PLACE_PARTS, ...own }), [own])
  const [online, setOnline] = useState(() => habit('online') !== 'off')
  const talk = useConversation(port, {
    catalog: (app: Info) => cityCatalog(app.ontology, language, kind),
    onAction: (name: string, params: Json, talk) => {
      if (name === 'ask' && !byItself()) talk.ask((params as { text: string }).text, { search: online })
    },
    // Open on something real rather than an empty frame. With a server, the server does this.
    opening: STANDALONE ? kind.examples(language)[0].ask : undefined,
  })
  surface.current = talk.surface
  const info = talk.app as Info | undefined
  const fresh = useRefresh(talk.surface, info?.refresh ?? 0)
  const [showMaking, setShowMaking] = useState(false)
  const [draft, setDraft] = useState(kept.draft ?? '')
  const now = useRef<Kept>({})
  now.current = { steps: talk.steps, draft, language, about }
  useEffect(() => void keep(() => now.current), [])
  useEffect(() => {
    if (info) document.title = info.ontology.name
  }, [info])

  // Setting up a model: open, and why. `said` is what came of it.
  const [setup, setSetup] = useState<{ why?: string } | null>(null)
  const [said, setSaid] = useState<string | null>(null)
  useEffect(() => {
    // The newer message counts: a lost connection must not hide behind "Connected to …".
    if (talk.notice) setSaid(null)
  }, [talk.notice])

  const ask = (value: string) => {
    if (!value.trim()) return
    setSaid(null)
    // Nobody there to answer. Keep the sentence, it is asked once there is.
    if (!talk.open && info?.settings && !talk.hints.some((h) => h.ask === value.trim()))
      return setSetup({ why: words.needsModel })
    setDraft('')
    talk.ask(value, { search: online })
  }
  const voice = useVoice(language, (heard, final) => {
    setDraft(heard)
    if (final) ask(heard)
  })

  const busy = talk.phase === 'thinking' || talk.phase === 'writing'
  const byHand = ARRANGING_WORDS[language]
  const { arranging, begin } = useArranging(talk, () => cityCatalog(info!.ontology, language, kind), byHand.byHand)
  const inUse = busy || setup !== null || Boolean(voice?.on)
  const touring = useAway(TOUR, inUse || talk.steps.length === 0)
  const idle = useAway(DOCK, inUse || talk.steps.length === 0 || draft.trim() !== '' || arranging !== null)
  // Whoever began to arrange things has left. All of it is in the document already.
  // biome-ignore lint/correctness/useExhaustiveDependencies: it is over once, when the tour begins
  useEffect(() => {
    if (touring) arranging?.done()
  }, [touring])
  const [sign, setSign] = useState<Sign | null>(null)
  const tour = useMemo(() => ({ on: touring, say: setSign }), [touring])

  const status =
    said ??
    (talk.doing ? (
      `${talk.doing} …`
    ) : talk.notice ? (
      talk.notice
    ) : talk.phase === 'connecting' ? (
      words.connecting
    ) : busy ? (
      <Progress words={words} thinking={talk.phase === 'thinking'} answer={talk.answer!} />
    ) : null)

  return (
    <Frame steady={busy} data-away={touring || idle || undefined} data-arranging={arranging ? true : undefined}>
      <Over as="header" className="screen-head">
        <div>
          <h1>{info?.ontology.name ?? words.title}</h1>
          {info?.sample ? <p>{words.sample}</p> : null}
        </div>
        <Clock language={language} words={words} fresh={fresh} />
      </Over>

      <Tour.Provider value={tour}>
        <InHand.Provider value={arranging?.hand ?? null}>
          {talk.surface ? (
            <LiveSurface
              surface={talk.surface}
              parts={parts}
              fill
              empty={busy || talk.steps.length ? null : <p className="screen-empty">{words.empty}</p>}
            />
          ) : null}
        </InHand.Provider>
      </Tour.Provider>

      {showMaking ? <Making language={language} talk={talk} onClose={() => setShowMaking(false)} /> : null}
      {arranging && info ? (
        <Arrange
          arranging={arranging}
          words={byHand}
          types={info.ontology.types}
          read={(type) => port.query(type, { limit: 500 })}
          onSay={ask}
        />
      ) : null}

      <Over as="footer" className="screen-foot">
        {arranging ? (
          <ArrangeBar arranging={arranging} words={byHand} status={status} />
        ) : (
          <Dock
            words={words}
            status={status}
            draft={draft}
            onDraft={setDraft}
            onAsk={ask}
            busy={busy}
            onStop={talk.stop}
            goesOn={talk.steps.length > 0}
            hints={talk.hints}
            voice={voice}
            online={info?.search ? online : undefined}
            onOnline={() => setOnline(habit('online', online ? 'off' : 'on') !== 'off')}
            onUndo={talk.steps.length < 2 || busy ? undefined : talk.undo}
            arrange={byHand.arrange}
            onArrange={
              talk.steps.length === 0 || busy
                ? undefined
                : () => {
                    setShowMaking(false)
                    begin()
                  }
            }
            making={showMaking}
            onMaking={() => setShowMaking((v) => !v)}
            onSettings={STANDALONE || info?.settings ? () => setSetup({}) : undefined}
            needsSettings={Boolean(info?.settings) && !talk.open}
            otherLanguage={(Object.keys(LANGUAGES) as Language[]).find((l) => l !== language)!}
            onLanguage={onLanguage}
          />
        )}
        {sign ? (
          <ol className="tour" aria-hidden="true">
            {sign.names.map((name, i) => (
              <li key={name} data-on={i === sign.at || undefined}>
                {name ?? words.whole}
              </li>
            ))}
          </ol>
        ) : null}
      </Over>

      <Settings
        language={language}
        open={setup !== null}
        why={setup?.why}
        now={info?.model}
        onClose={() => setSetup(null)}
        onSaved={(message) => {
          setSetup(null)
          if (!draft.trim()) return setSaid(message)
          // Go on with what was being asked. An answer says more than a message.
          setDraft('')
          talk.ask(draft, { search: online })
        }}
      />
    </Frame>
  )
}

/** What is going on, for as long as an answer is not finished. */
function Progress({ words, thinking, answer }: { words: ScreenWords; thinking: boolean; answer: Answer }) {
  const seconds = useSeconds(answer.startedAt)
  const writing = answer.drawnAt ? words.writing : words.preparing(answer.reads)
  return (
    <>
      <span>{useSettled(thinking ? words.thinking(seconds) : writing)}</span>
      {thinking ? <Thought thoughts={answer.thoughts} /> : null}
    </>
  )
}

/** The time and the day, and how old the numbers are. */
function Clock({ language, words, fresh }: { language: Language; words: ScreenWords; fresh: Freshness }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])
  const { time, day } = useMemo(() => {
    const time = new Intl.DateTimeFormat(language, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    const day = new Intl.DateTimeFormat(language, { month: 'long', day: 'numeric', weekday: 'long' })
    return { time: (at: number) => time.format(at), day: (at: number) => day.format(at) }
  }, [language])
  return (
    <div>
      <p className="screen-time">{time(now)}</p>
      <p>
        {day(now)}
        {fresh.at ? (
          <span data-stale={fresh.stale || undefined}>
            {fresh.stale ? words.stale(time(fresh.at)) : words.updated(time(fresh.at))}
          </span>
        ) : null}
      </p>
    </div>
  )
}
