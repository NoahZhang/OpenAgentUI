import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { ICONS } from '../common/icons.tsx'
import { type Kept, keep } from '../common/keep.ts'
import { LANGUAGES, type Language } from '../common/language.tsx'
import { type Info, STANDALONE } from '../common/port.ts'
import { Thread } from './Thread.tsx'
import { newId, pageThreads, serverThreads, type ThreadEntry } from './threads.ts'
import { CHAT_WORDS } from './words.ts'

const NARROW = '(max-width: 860px)'
const useNarrow = () =>
  useSyncExternalStore(
    useCallback((changed) => {
      const query = matchMedia(NARROW)
      query.addEventListener('change', changed)
      return () => query.removeEventListener('change', changed)
    }, []),
    () => matchMedia(NARROW).matches,
  )

/** With a server, every chat has an address of its own. */
const inAddress = () => (STANDALONE ? null : new URLSearchParams(location.search).get('chat'))

export interface ChatProps {
  language: Language
  onLanguage: (language: Language) => void
  /** From the version of this page that was open before. */
  kept: Kept
}

export function App({ language, onLanguage, kept }: ChatProps) {
  const words = CHAT_WORDS[language]
  const [id, setId] = useState(() => inAddress() ?? newId())
  const [threads] = useState(() =>
    STANDALONE
      ? pageThreads(language, kept.steps?.length ? { id, steps: kept.steps } : undefined)
      : serverThreads(language),
  )
  const [list, setList] = useState<ThreadEntry[]>([])
  const [info, setInfo] = useState<Info | null>(null)
  const [setup, setSetup] = useState<{ why?: string } | null>(null)
  const [asking, setAsking] = useState<string | null>(null) // which chat is about to be deleted
  const narrow = useNarrow()
  const [open, setOpen] = useState(false)
  const rail = useRef<HTMLElement>(null)
  useEffect(() => {
    if (!narrow || !open) return
    rail.current?.querySelector('button')?.focus()
    const close = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    addEventListener('keydown', close)
    return () => removeEventListener('keydown', close)
  }, [narrow, open])
  const drafts = useRef<Record<string, string>>({ [id]: kept.draft ?? '' })
  const now = useRef<Kept>({})
  now.current = { ...now.current, language, draft: drafts.current[id] }
  useEffect(() => void keep(() => now.current), [])

  const refresh = useCallback(() => {
    threads.list().then(setList, () => {}) // the thread itself says when the server is gone
  }, [threads])
  useEffect(refresh, [refresh])
  useEffect(() => {
    if (info) document.title = `${words.title} · ${info.ontology.name}`
  }, [info, words])

  const go = (next: string) => {
    setOpen(false)
    if (next === id) return
    if (!STANDALONE) {
      const at = new URL(location.href)
      at.searchParams.set('chat', next)
      history.pushState(null, '', at)
    }
    setId(next)
  }
  useEffect(() => {
    if (STANDALONE) return
    const moved = () => setId(inAddress() ?? newId())
    addEventListener('popstate', moved)
    return () => removeEventListener('popstate', moved)
  }, [])
  /** A chat gets its address with the first question. Before that there is nothing to come back to. */
  const settle = () => {
    refresh()
    if (STANDALONE || inAddress() === id) return
    const at = new URL(location.href)
    at.searchParams.set('chat', id)
    history.replaceState(null, '', at)
  }
  const remove = async (which: string) => {
    setAsking(null)
    await threads.remove(which).catch(() => {})
    if (which === id) go(newId())
    refresh()
  }

  const title = useMemo(() => list.find((t) => t.id === id)?.title, [list, id])
  const other = (Object.keys(LANGUAGES) as Language[]).find((l) => l !== language)!
  return (
    <div className="chat" data-open={open || undefined}>
      <aside className="rail" ref={rail} inert={narrow && !open} aria-label={words.chats}>
        <header>
          <strong>{info?.ontology.name}</strong>
          {narrow ? (
            <button type="button" className="round" aria-label={words.hide} onClick={() => setOpen(false)}>
              {ICONS.close}
            </button>
          ) : null}
        </header>
        <button type="button" className="start" onClick={() => go(newId())}>
          {ICONS.new}
          {words.start}
        </button>
        <nav aria-label={words.chats}>
          {list.length === 0 ? <p>{words.nothing}</p> : null}
          <ul>
            {list.map((t) =>
              asking === t.id ? (
                <li key={t.id} className="sure">
                  <span>{words.sure}</span>
                  <button type="button" onClick={() => remove(t.id)}>
                    {words.yes}
                  </button>
                  <button type="button" onClick={() => setAsking(null)}>
                    {words.no}
                  </button>
                </li>
              ) : (
                <li key={t.id}>
                  <button type="button" aria-current={t.id === id || undefined} onClick={() => go(t.id)}>
                    {t.title}
                  </button>
                  <button
                    type="button"
                    className="remove"
                    aria-label={words.remove(t.title)}
                    onClick={() => setAsking(t.id)}>
                    {ICONS.trash}
                  </button>
                </li>
              ),
            )}
          </ul>
        </nav>
        <footer>
          {STANDALONE || info?.settings ? (
            <button
              type="button"
              onClick={() => {
                setOpen(false)
                setSetup({})
              }}>
              {words.settings}
            </button>
          ) : null}
          <button type="button" lang={other} onClick={() => onLanguage(other)}>
            {LANGUAGES[other]}
          </button>
        </footer>
      </aside>
      {narrow && open ? (
        <button type="button" className="shade" aria-label={words.hide} onClick={() => setOpen(false)} />
      ) : null}

      <main className="room" inert={narrow && open}>
        {narrow ? (
          <header className="top">
            <button type="button" className="round" aria-label={words.show} onClick={() => setOpen(true)}>
              {ICONS.list}
            </button>
            <strong>{title ?? info?.ontology.name}</strong>
            <button type="button" className="round" aria-label={words.start} onClick={() => go(newId())}>
              {ICONS.new}
            </button>
          </header>
        ) : null}
        <Thread
          key={id}
          language={language}
          threads={threads}
          id={id}
          draft={drafts.current[id] ?? ''}
          onDraft={(text) => {
            drafts.current[id] = text
            now.current.draft = text
          }}
          onInfo={setInfo}
          onChange={settle}
          onKeep={(part) => Object.assign(now.current, part)}
          setup={setup}
          onSetup={setSetup}
        />
      </main>
    </div>
  )
}
