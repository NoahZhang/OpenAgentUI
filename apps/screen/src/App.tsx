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
import { cityCatalog } from '../../../examples/city/shared/catalog.ts'
import { EMPTY, inTurn, type Shelf as OnShelf, pictureOf } from '../../../examples/city/shared/shelf.ts'
import { habit, type Kept, keep } from '../../../examples/city/src/common/keep.ts'
import { LANGUAGES, type Language } from '../../../examples/city/src/common/language.tsx'
import { type Info, localPort, remotePort, STANDALONE } from '../../../examples/city/src/common/port.ts'
import { Settings } from '../../../examples/city/src/common/Settings.tsx'
import { useSeconds } from '../../../examples/city/src/common/use-seconds.ts'
import { useSettled } from '../../../examples/city/src/common/use-settled.ts'
import { useVoice } from '../../../examples/city/src/common/voice.ts'
import type { Board, Errand } from '../shared/remote.ts'
import type { Subject } from '../shared/subject.ts'
import { Arrange, ArrangeBar } from './Arrange.tsx'
import { ALARM_WORDS } from './alarm-words.ts'
import { AlarmCard, Alarmed, useAlarms, useMarkOf } from './alarms.tsx'
import { Enlarged, InHand, useArranging } from './arranging.tsx'
import { ARRANGING_WORDS } from './arranging-words.ts'
import { drawnIn, settingOf } from './board.ts'
import { Dock } from './Dock.tsx'
import { Frame, Over, PLACE_PARTS } from './frame.tsx'
import { inPage } from './in-page.ts'
import { onServer } from './keeping.ts'
import { Limiting, useLimiting } from './Limits.tsx'
import { Making } from './Making.tsx'
import { miniature } from './miniature.ts'
import { PhonesPanel } from './Phones.tsx'
import { usePhones } from './phones.ts'
import { PHONES_WORDS } from './phones-words.ts'
import { leave, reach, useAway } from './presence.ts'
import { useRounds } from './rounds.ts'
import { Shelf, Turns } from './Shelf.tsx'
import { SHELF_WORDS } from './shelf-words.ts'
import { steady } from './steady.ts'
import { Thought } from './Thought.tsx'
import { byItself, type InView, type Sign, Tour } from './tour.ts'
import { SCREEN_WORDS, type ScreenWords } from './words.ts'

export interface ScreenProps {
  /** What the screen is about, by its name in subjects.ts: what a model is told, and the components that draw it. */
  about: string
  kind: Subject
  parts: Parts
  language: Language
  onLanguage: (language: Language) => void
  /** From the version of this page that was open before. */
  kept: Kept
  /** Its name in the address. An empty one was made a moment ago, to put something on it. */
  screen: string
  empty: boolean
  onScreen: (name: string, empty?: boolean) => void
}

const asked = new URLSearchParams(location.search)
/** Seconds without anybody before the screen goes on by itself. ?tour=30 is sooner, and ?tour=0 is never. */
const TOUR = asked.has('tour') ? Number(asked.get('tour')) || 0 : 60
/** For whoever does not like things that move, a scene only goes round if the address says so. */
const GOES_ROUND = asked.has('tour') || !matchMedia('(prefers-reduced-motion: reduce)').matches
/** Whether it says when something has got worse. ?alarms=0 is never. */
const ALARMS = asked.get('alarms') !== '0'
/** The same before the controls go out of the way. */
const DOCK = 15

export function App(props: ScreenProps) {
  const { about, kind, parts: own, language, onLanguage, kept, screen, empty, onScreen } = props
  const words = SCREEN_WORDS[language]
  const surface = useRef<Surface>(null)
  // One screen for as long as this is open. Another language is another screen.
  const [{ port, keeping }] = useState(() => {
    const catalog = (app: Info) => cityCatalog(app.ontology, language, kind)
    const back = () => void surface.current?.refresh()
    if (!STANDALONE)
      return {
        port: steady(remotePort('screen', screen, language, about), back),
        keeping: onServer(screen, language, about),
      }
    const talk = localPort(kind, language, kept.steps)
    return { port: steady(talk, back), keeping: inPage(talk, `shelf-${about}-${language}`, catalog) }
  })
  const parts = useMemo(() => ({ ...PLACE_PARTS, ...own }), [own])
  const [online, setOnline] = useState(() => habit('online') !== 'off')
  const talk = useConversation(port, {
    catalog: (app: Info) => cityCatalog(app.ontology, language, kind),
    onAction: (name: string, params: Json) => {
      if (name === 'ask' && !byItself()) void now.current.say((params as { text: string }).text)
    },
    // Open on something real rather than an empty frame. With a server, the server does this.
    opening: STANDALONE ? kind.examples(language)[0].ask : undefined,
  })
  surface.current = talk.surface
  const info = talk.app as (Info & { shelf?: OnShelf }) | undefined
  const shelf = info?.shelf ?? EMPTY
  const title = shelf.title ?? info?.ontology.name
  const fresh = useRefresh(talk.surface, info?.refresh ?? 0)
  const [showMaking, setShowMaking] = useState(false)
  const [draft, setDraft] = useState(kept.draft ?? '')
  const later = useRef<Kept>({})
  later.current = { steps: talk.steps, draft, language, about }
  useEffect(() => void keep(() => later.current), [])
  useEffect(() => {
    if (title) document.title = title
  }, [title])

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
    void say(value)
  }
  const voice = useVoice(language, (heard, final) => {
    setDraft(heard)
    if (final) ask(heard)
  })

  const busy = talk.phase === 'thinking' || talk.phase === 'writing'
  const byHand = ARRANGING_WORDS[language]
  const { arranging, begin } = useArranging(talk, () => cityCatalog(info!.ontology, language, kind), byHand.byHand)
  const [showShelf, setShowShelf] = useState(false)
  const [showPhones, setShowPhones] = useState(false)
  const [large, setLarge] = useState<string | null>(null)
  const enlarged = useMemo(() => ({ id: large, set: setLarge }), [large])
  const last = talk.steps.at(-1)
  const inUse = busy || setup !== null || Boolean(voice?.on) || !last
  // Another picture, also when it comes from another page: somebody is at work on this screen.
  const { program } = talk.raw
  const touring = useAway(TOUR, inUse, program)
  const longAway = useAway(TOUR * 5, inUse, program)
  const idle = useAway(
    DOCK,
    inUse || draft.trim() !== '' || arranging !== null || showShelf || showPhones,
    undefined,
    false, // what somebody does with a phone needs nothing of what is at the bottom of the screen
  )
  // Whoever began to arrange things has left. All of it is in the document already.
  // biome-ignore lint/correctness/useExhaustiveDependencies: it is over once, when the tour begins
  useEffect(() => {
    if (!touring) return
    arranging?.done()
    setShowShelf(false)
    setShowPhones(false)
    setLarge(null)
  }, [touring])
  // While an answer is written, it is still about the picture before.
  const settled = useRef(last)
  if (!busy) settled.current = last
  const { current: shown } = settled
  const watched = useMemo(
    () => (ALARMS && shown ? [shown, ...inTurn(shelf).map((p) => ({ ...p, picture: p.id }))] : []),
    [shelf, shown],
  )
  const { alarm, more, next } = useAlarms({
    documents: watched,
    catalog: info && (() => cityCatalog(info.ontology, language, kind)),
    language,
    query: (source, params) => port.query(source, params),
    round: fresh,
    seconds: touring ? 25 : 60,
  })
  const [stays, setStays] = useState(false)
  const rounds = useRounds({
    talk,
    shelf,
    away: touring,
    longAway,
    tours: GOES_ROUND,
    stays,
    query: (source, params) => port.query(source, params),
    show: keeping.show,
  })
  // Where that can be seen: in the picture that is here, in one that is only kept, or in the one of the screen.
  const mark = useMarkOf(alarm, talk.surface, language)
  const told = alarm?.pictures.includes(rounds.picture?.id) ?? false
  const seen = told || !alarm?.number ? mark : null
  const here = told || seen !== null
  const elsewhere = here ? undefined : alarm?.pictures.find((picture) => picture !== undefined)
  const isSaid = here || elsewhere !== undefined
  useEffect(() => setStays(isSaid), [isSaid])
  // biome-ignore lint/correctness/useExhaustiveDependencies: once for each of them
  useEffect(() => {
    if (touring && elsewhere) rounds.visit(elsewhere)
  }, [alarm, touring, elsewhere])
  const scene = useRef<InView>(null)
  const [sign, setSign] = useState<Sign | null>(null)
  // What was kept with something picked in it is about that. To go round would take it back.
  const still = Object.keys((rounds.picture ?? last)?.state ?? {}).length > 0
  // On the way to the next picture nobody knows yet where there is something to see in it.
  const goesRound = touring && !still && !rounds.turning && GOES_ROUND
  // It goes to where it has happened by itself. Whoever is there decides about that.
  const [goesTo, setGoesTo] = useState<typeof alarm>(null)
  const goes = here && !rounds.turning && (goesTo === alarm || (touring && !still))
  useEffect(() => {
    if (goes) setGoesTo(alarm)
  }, [goes, alarm])
  const to = goes ? alarm?.names : undefined
  const tour = useMemo(() => ({ on: goesRound, away: touring, to, say: setSign, scene }), [goesRound, touring, to])
  const alarmed = useMemo(() => (alarm && seen ? { in: seen.in, level: alarm.level } : null), [alarm, seen])
  const from = alarm?.number ? shelf.pictures.find(({ id }) => id === alarm.pictures[0])?.title : undefined
  const isMore = alarm && goesTo !== alarm && (!seen || scene.current?.route.find?.(alarm.names))
  const go = () => {
    if (elsewhere) void rounds.visit(elsewhere)
    else if (!here) rounds.back()
    setGoesTo(alarm)
  }

  const say = async (text: string) => {
    // What is offered goes on from the picture of the screen. Anything else is about the one that is here.
    if (talk.hints.some((h) => h.ask === text.trim())) rounds.back()
    else await rounds.settle().catch(() => {})
    talk.ask(text, { search: online })
  }
  const now = useRef({ say, begin })
  now.current = { say, begin }
  const limit = useLimiting(talk, () => cityCatalog(info!.ontology, language, kind), rounds.settle, ask)
  // On a new screen, the first thing to do is to put something on it.
  const begun = useRef(!empty)
  useEffect(() => {
    if (begun.current || !last) return
    begun.current = true
    now.current.begin()
  }, [last])

  const show = async (id: string) => {
    await keeping.show(id)
    rounds.end()
  }
  const undo = busy ? undefined : rounds.picture ? rounds.back : talk.steps.length < 2 ? undefined : talk.undo

  /** What somebody with a phone wants done here, as if they had done it at the screen. */
  const act = (errand: Errand) => {
    const { surface, hints } = talk
    const inView = scene.current
    if (errand.do === 'play' && errand.on) {
      setLarge(null)
      if (!shelf.seconds && shelf.pictures.length > 1) void keeping.turns(30).catch(() => {})
      return leave()
    }
    reach()
    switch (errand.do) {
      case 'pick': {
        const { route, focus, pick } = inView ?? {}
        const stop = errand.name === null ? route?.whole : route?.all?.find(({ name }) => name === errand.name)
        // A second click on the same place may take the first one back.
        if (stop && stop.name !== (focus ?? null)) pick?.({ kind: stop.kind, name: stop.name })
        return
      }
      case 'look':
        return inView?.hand?.current?.look(errand.view)
      case 'set': {
        const setting = surface && settingOf(surface.store, errand.id, errand.value)
        return setting ? surface.handler(setting.handler).latest(...setting.args) : undefined
      }
      case 'ask':
        if (busy) return
        return talk.open || hints.some((h) => h.ask === errand.text) ? ask(errand.text) : setSaid(words.needsModel)
      case 'stop':
        return talk.stop()
      case 'undo':
        return undo?.()
      case 'show':
        return void show(errand.id).catch((err) => setSaid(err instanceof Error ? err.message : String(err)))
      case 'enlarge':
        return setLarge(errand.id)
      case 'alarm':
        return errand.go ? go() : next()
    }
  }
  /** What a phone has to know about all this. */
  const describe = (): Board => {
    const { route, focus, pick } = scene.current ?? {}
    const notice = said ?? talk.notice
    const drawn = talk.surface ? drawnIn(talk.surface.store) : { controls: [], panels: [] }
    const shown = busy ? undefined : (rounds.picture ?? pictureOf(shelf, last?.source, talk.surface?.changed as never))
    return {
      language,
      look: kind.look,
      about,
      title: title ?? words.title,
      ...drawn,
      spots: pick && route?.all ? route.all.map(({ name, lng, lat }) => ({ name: name!, lng, lat })) : [],
      picked: typeof focus === 'string' ? focus : null,
      pictures: shelf.pictures.map(({ id, title }) => ({ id, title })),
      ...(shown ? { shown: shown.id } : {}),
      playing: touring,
      ...(large && drawn.panels.some(({ id }) => id === large) ? { large } : {}),
      ...(alarm
        ? {
            alarm: {
              level: alarm.level,
              title: from ? `${from} · ${alarm.title}` : alarm.title,
              ...(alarm.note ? { note: alarm.note } : {}),
              go: Boolean(isMore),
              more,
            },
          }
        : {}),
      hints: talk.hints.map((h) => h.ask),
      free: talk.open,
      busy,
      ...(notice ? { notice } : {}),
      undo: undo !== undefined,
    }
  }
  const phones = usePhones({
    on: !STANDALONE && info?.remote === true,
    language,
    surface: talk.surface,
    describe,
    looks: shelf.pictures,
    view: () => scene.current?.hand?.current?.view(),
    act,
  })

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
    <Frame
      steady={busy}
      data-away={touring || idle || undefined}
      data-arranging={arranging ? true : undefined}
      data-turning={rounds.turning ?? undefined}>
      <Over as="header" className="screen-head">
        <div>
          <h1>{title ?? words.title}</h1>
          {info?.sample ? <p>{words.sample}</p> : null}
        </div>
        <Clock language={language} words={words} fresh={fresh} />
      </Over>

      <Tour.Provider value={tour}>
        <Alarmed.Provider value={alarmed}>
          <Limiting.Provider value={busy || arranging || touring ? null : limit}>
            <Enlarged.Provider value={enlarged}>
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
            </Enlarged.Provider>
          </Limiting.Provider>
        </Alarmed.Provider>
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
          <ArrangeBar
            arranging={arranging}
            words={byHand}
            status={status ?? (last?.source.includes('<Panel') ? byHand.how : byHand.begin)}
          />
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
            onUndo={undo}
            arrange={byHand.arrange}
            onArrange={
              !last || busy
                ? undefined
                : async () => {
                    setShowMaking(false)
                    setShowShelf(false)
                    await rounds.settle().catch(() => {})
                    now.current.begin()
                  }
            }
            pictures={SHELF_WORDS[language].pictures}
            shelf={showShelf}
            onShelf={
              last
                ? () => {
                    setShowPhones(false)
                    setShowShelf((v) => !v)
                  }
                : undefined
            }
            phones={
              phones
                ? {
                    name: PHONES_WORDS[language].title,
                    here: phones.list.some((phone) => phone.here),
                    on: showPhones,
                    toggle: () => {
                      setShowShelf(false)
                      setShowPhones((v) => !v)
                    },
                  }
                : undefined
            }
            making={showMaking}
            onMaking={async () => {
              await rounds.settle().catch(() => {})
              setShowMaking((v) => !v)
            }}
            onSettings={STANDALONE || info?.settings ? () => setSetup({}) : undefined}
            needsSettings={Boolean(info?.settings) && !talk.open}
            otherLanguage={(Object.keys(LANGUAGES) as Language[]).find((l) => l !== language)!}
            onLanguage={onLanguage}
          />
        )}
        {showShelf && !arranging && talk.surface ? (
          <Shelf
            words={SHELF_WORDS[language]}
            shelf={shelf}
            source={(rounds.picture ?? last)?.source}
            surface={talk.surface}
            keeping={keeping}
            now={async () => {
              await rounds.settle()
              return {
                state: surface.current!.changed as never,
                look: miniature(document.querySelector<HTMLElement>('.screen')!),
              }
            }}
            onShow={show}
            wait={TOUR}
            onPlay={() => {
              setShowShelf(false)
              leave()
            }}
            screen={screen}
            onScreen={onScreen}
            onClose={() => setShowShelf(false)}
          />
        ) : null}
        {showPhones && !arranging && phones ? (
          <PhonesPanel words={PHONES_WORDS[language]} phones={phones} onClose={() => setShowPhones(false)} />
        ) : null}
        {alarm ? (
          <AlarmCard
            key={alarm.key}
            alarm={alarm}
            from={from}
            more={more}
            words={ALARM_WORDS[language]}
            onGo={!touring && isMore ? go : undefined}
            onClose={touring ? undefined : next}
          />
        ) : rounds.turn ? (
          <Turns {...rounds.turn} seconds={shelf.seconds ?? 0} />
        ) : sign ? (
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
          void say(draft)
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
