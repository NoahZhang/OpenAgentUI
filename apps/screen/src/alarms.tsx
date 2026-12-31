import type { CatalogInput, Json } from '@openagentui/core'
import { beyond, formatIn, Surface } from '@openagentui/react'
import { createContext, useEffect, useRef, useState } from 'react'
import { ICONS } from '../../../examples/city/src/common/icons.tsx'
import type { AlarmWords } from './alarm-words.ts'
import { LEVELS, type Mark, marksIn } from './marks.ts'
import { type Alarm, Watch, type Watched } from './watch.ts'
import './alarms.css'

/** The panel in which something has happened, for as long as that is said. */
export const Alarmed = createContext<Pick<Mark, 'in' | 'level'> | null>(null)

const NUMBERS = { formatIn, beyond }

/** How many are said by themselves, the worst ones. When everything breaks down at once, nobody wants to hear all of it. */
const MOST = 5

interface Queue {
  list: readonly Alarm[]
  /** How many were said by themselves, one right after the other. */
  said: number
}
const NOTHING: Queue = { list: [], said: 0 }

/**
 * Says what has got worse, one after the other. `round` is another one each time the data on the screen has been read, as
 * then it is time to look at everything else as well.
 */
export function useAlarms({
  documents,
  catalog,
  language,
  query,
  round,
  seconds,
}: {
  documents: readonly Watched[]
  /** Undefined until it is known what the data is about. */
  catalog: (() => CatalogInput) | undefined
  language: string
  query: (source: string, params: Json) => Promise<unknown>
  round: object
  /** For how long each of them is said. */
  seconds: number
}): { alarm: Alarm | null; more: number; next(): void } {
  const [queue, setQueue] = useState(NOTHING)
  const watch = useRef<Watch>(undefined)
  const now = useRef({ documents, query, catalog })
  now.current = { documents, query, catalog }
  const ready = catalog !== undefined
  useEffect(() => {
    if (!ready) return
    const catalog = now.current.catalog!()
    const here = new Watch({
      open: (query) => new Surface({ catalog, query }),
      query: (source, params) => now.current.query(source, params),
      marks: (store) => marksIn(store, language, NUMBERS),
    })
    void here.follow(now.current.documents)
    watch.current = here
    return () => {
      here.close()
      watch.current = undefined
    }
  }, [ready, language])
  // biome-ignore lint/correctness/useExhaustiveDependencies: `documents` says when they are other ones
  useEffect(() => void watch.current?.follow(now.current.documents), [documents])
  // biome-ignore lint/correctness/useExhaustiveDependencies: `round` says when
  useEffect(() => {
    const here = watch.current
    void here?.look().then((news) => {
      if (here !== watch.current) return
      setQueue(({ list, said }) => {
        const [first, ...rest] = list.filter((alarm) => here.isSo(alarm))
        // Whoever reads the first one may finish that. The others come by how bad they are.
        const all = [...rest, ...news].sort((a, b) => LEVELS[b.level] - LEVELS[a.level])
        if (first) all.unshift(first)
        return all.length ? { list: all, said } : NOTHING
      })
    })
  }, [round])
  const alarm = queue.list[0] ?? null
  useEffect(() => {
    if (!alarm) return
    const over = () =>
      setQueue(({ list, said }) => (said + 1 < MOST ? { list: list.slice(1), said: said + 1 } : NOTHING))
    const timer = setTimeout(over, seconds * 1000)
    return () => clearTimeout(timer)
  }, [alarm, seconds])
  return {
    alarm,
    more: Math.max(0, queue.list.length - 1),
    next: () => setQueue(({ list }) => ({ list: list.slice(1), said: 0 })),
  }
}

/** Where it can be seen in the document that is drawn. What people have picked in it decides what is there. */
export function useMarkOf(alarm: Alarm | null, surface: Surface | null, language: string): Mark | null {
  const [mark, setMark] = useState<Mark | null>(null)
  useEffect(() => {
    if (!alarm || !surface) return
    const look = () => {
      const marks = marksIn(surface.store, language, NUMBERS)
      const found = marks.find(({ key }) => key === alarm.key) ?? marks.find(({ title }) => title === alarm.title)
      setMark((before) => (isSame(before, found) ? before : (found ?? null)))
    }
    look()
    const leave = surface.store.watch(look)
    return () => {
      leave()
      setMark(null)
    }
  }, [alarm, surface, language])
  return mark
}
const isSame = (a: Mark | null, b: Mark | undefined) =>
  a?.key === b?.key && a?.level === b?.level && a?.in?.side === b?.in?.side && a?.in?.at === b?.in?.at

/** What has happened, in large letters. Whoever is there can go and look. */
export function AlarmCard({
  alarm,
  from,
  more,
  words,
  onGo,
  onClose,
}: {
  alarm: Alarm
  /** The kept picture that says so, where the same name means something else in each of them. */
  from?: string
  more: number
  words: AlarmWords
  /** Undefined where there is nothing else to see, or it is there already. */
  onGo?: () => void
  /** Undefined while nobody is there. */
  onClose?: () => void
}) {
  return (
    <div className="alarm" role="alert" data-level={alarm.level}>
      <svg viewBox="0 0 24 24" aria-hidden="true" className="icon">
        <path d="M12 4.2 21 19.5H3zM12 10v4.4M12 17.1v.01" />
      </svg>
      <div>
        <span className="sr">{words.levels[alarm.level]}</span>
        <strong>{from ? `${from} · ${alarm.title}` : alarm.title}</strong>
        {alarm.note ? <span>{alarm.note}</span> : null}
      </div>
      {more ? <small>{words.more(more)}</small> : null}
      {onGo ? (
        <button type="button" onClick={onGo}>
          {words.go}
        </button>
      ) : null}
      {onClose ? (
        <button type="button" className="alarm-close" onClick={onClose} aria-label={words.close} title={words.close}>
          {ICONS.close}
        </button>
      ) : null}
    </div>
  )
}
