import type { Outline } from '@openagentui/core'
import type { Surface } from '@openagentui/react'
import {
  type CSSProperties,
  type PointerEvent as Press,
  type ReactNode,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type WheelEvent,
} from 'react'
import {
  type Shelf as Kept,
  LONGEST_TITLE,
  type Now,
  type Picture,
  pictureOf,
} from '../../../examples/city/shared/shelf.ts'
import { ICONS } from '../../../examples/city/src/common/icons.tsx'
import { addressOf } from './address.ts'
import { follow, glide } from './arranging.tsx'
import type { Keeping, ScreenEntry } from './keeping.ts'
import type { ShelfWords } from './shelf-words.ts'
import './shelf.css'

export interface ShelfProps {
  words: ShelfWords
  shelf: Kept
  /** The document that is shown right now, and what draws it. */
  source: string | undefined
  surface: Surface
  keeping: Keeping
  /** What is on this page, once it is what the screen shows. */
  now: () => Promise<Now>
  onShow: (id: string) => Promise<unknown>
  /** Seconds without anybody before they begin to take turns. 0 is never. */
  wait: number
  onPlay: () => void
  /** This screen, by its name in the address, and how to get to another one. A new one is empty. */
  screen: string
  onScreen: (name: string, empty?: boolean) => void
  onClose: () => void
}

/** The pictures that are kept on this screen, and the other screens there are. */
export function Shelf(p: ShelfProps) {
  const { words, keeping } = p
  const [tab, setTab] = useState<'pictures' | 'screens'>('pictures')
  const [wrong, setWrong] = useState<string | null>(null)
  const latest = useRef(p.onClose)
  latest.current = p.onClose
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      // A menu, or a name that is being written, comes first.
      if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('.shelf-menu:popover-open'))
        latest.current()
    }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [])
  const run: Run = async (what) => {
    setWrong(null)
    try {
      return await what()
    } catch (err) {
      setWrong(err instanceof Error ? err.message : String(err))
      return undefined
    }
  }
  return (
    <section className="shelf" aria-label={words.pictures}>
      <header>
        {keeping.screens ? (
          <div className="shelf-tabs" role="tablist">
            {(['pictures', 'screens'] as const).map((name) => (
              <button key={name} type="button" role="tab" aria-selected={tab === name} onClick={() => setTab(name)}>
                {words[name]}
              </button>
            ))}
          </div>
        ) : (
          <h2>{words.pictures}</h2>
        )}
        {wrong ? (
          <p role="alert">{wrong}</p>
        ) : tab === 'pictures' && p.shelf.seconds && p.wait ? (
          <p>{words.begins(p.wait)}</p>
        ) : null}
        <button type="button" className="hand-close" onClick={p.onClose} aria-label={words.close}>
          {ICONS.close}
        </button>
      </header>
      {tab === 'pictures' ? <Pictures {...p} run={run} /> : <Screens {...p} screens={keeping.screens!} run={run} />}
    </section>
  )
}

/** Does it, and says what went wrong. */
type Run = <T>(what: () => Promise<T>) => Promise<T | undefined>

const LONG = [15, 30, 60, 300]

function Pictures(p: ShelfProps & { run: Run }) {
  const { words, shelf, source, surface, keeping, now, onShow, wait, onPlay, run } = p
  const { pictures, seconds = 0 } = shelf
  // It changes with whatever is picked in it.
  const current = useSyncExternalStore(surface.onAnswer, () => pictureOf(shelf, source, surface.changed)?.id)
  const [naming, setNaming] = useState<string | null>(null)
  const strip = useRef<HTMLUListElement>(null)
  const { mark, carry, carried } = useOrder(strip, (id, to) => run(() => keeping.change(id, { to })))
  const keep = async () => {
    const id = await run(async () => keeping.keep(await now()))
    if (id) setNaming(id)
  }
  const cards = pictures.map((picture, at) => {
    const { id, title, look, rests } = picture
    const change = (what: Parameters<Keeping['change']>[1]) => run(() => keeping.change(id, what))
    return (
      <Card
        key={id}
        id={id}
        title={title}
        look={look}
        words={words}
        note={rests && seconds ? words.rests : undefined}
        on={id === current}
        naming={naming === id}
        onNaming={(on) => setNaming(on ? id : null)}
        onName={(title) => change({ title })}
        onDrop={() => run(() => keeping.drop(id))}
        choices={[
          [words.replace, async () => change({ now: await now() })],
          ...(seconds ? [choice(rests ? words.takePart : words.rest, () => change({ rests: !rests }))] : []),
          ...(at > 0 ? [choice(words.earlier, () => change({ to: at - 1 }))] : []),
          ...(at < pictures.length - 1 ? [choice(words.later, () => change({ to: at + 1 }))] : []),
        ]}>
        <button
          type="button"
          aria-label={words.show(title)}
          aria-current={id === current || undefined}
          onPointerDown={(e) => carry(e, id)}
          onClick={() => carried() || run(() => onShow(id))}>
          <Look look={look} />
        </button>
      </Card>
    )
  })
  return (
    <>
      <ul
        className="shelf-strip"
        ref={strip}
        style={{ '--mark': mark } as CSSProperties}
        data-mark={mark !== null}
        onWheel={sideways}>
        {cards}
        <li className="shelf-last">
          <button type="button" className="shelf-new" onClick={keep}>
            {ICONS.new}
            {words.keep}
          </button>
        </li>
      </ul>
      {pictures.length ? (
        <footer>
          <label className="shelf-switch">
            <input
              type="checkbox"
              role="switch"
              aria-checked={seconds > 0}
              checked={seconds > 0}
              onChange={(e) => run(() => keeping.turns(e.target.checked ? 30 : 0))}
            />
            {words.turns}
          </label>
          {seconds ? (
            <>
              <div className="shelf-long" role="group" aria-label={words.each}>
                <span>{words.each}</span>
                {[...new Set([...LONG, seconds])]
                  .sort((a, b) => a - b)
                  .map((s) => (
                    <button
                      key={s}
                      type="button"
                      aria-pressed={s === seconds}
                      onClick={() => run(() => keeping.turns(s))}>
                      {words.long(s)}
                    </button>
                  ))}
              </div>
              {wait ? (
                <button type="button" className="shelf-play" onClick={onPlay}>
                  <svg viewBox="0 0 24 24" aria-hidden="true" className="icon">
                    <path d="M8 5.5v13l10.5-6.5z" fill="currentColor" />
                  </svg>
                  {words.play}
                </button>
              ) : null}
            </>
          ) : null}
        </footer>
      ) : (
        <p>{words.nothing}</p>
      )}
    </>
  )
}

function Screens({
  words,
  screens,
  screen,
  onScreen,
  now,
  run,
}: ShelfProps & { screens: NonNullable<Keeping['screens']>; run: Run }) {
  const [list, setList] = useState<ScreenEntry[] | null>(null)
  const [naming, setNaming] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')
  const [said, setSaid] = useState<string | null>(null)
  const look = async () => {
    const all = await run(() => screens.list())
    if (!all) return
    const title = (s: ScreenEntry) => s.title ?? (s.name === 'main' ? words.usual : s.name)
    const first = (s: ScreenEntry) => Number(s.name !== 'main')
    const { lang } = document.documentElement // in Chinese, by how it is said
    setList(all.toSorted((a, b) => first(a) - first(b) || title(a).localeCompare(title(b), lang)))
  }
  // biome-ignore lint/correctness/useExhaustiveDependencies: once, when it opens
  useEffect(() => void look(), [])
  const add = async (copy: boolean) => {
    const title = name.trim()
    if (!title) return
    const made = await run(async () => screens.add(title, copy ? (await now()).state : undefined))
    if (made) onScreen(made, !copy)
  }
  return (
    <>
      <ul className="shelf-strip" onWheel={sideways}>
        {(list ?? []).map((entry) => {
          const { name, ask, open } = entry
          const title = entry.title ?? (name === 'main' ? words.usual : name)
          const here = name === screen
          const address = addressOf(name)
          return (
            <Card
              key={name}
              id={name}
              title={title}
              look={entry.look}
              words={words}
              note={said === name ? words.copied : here ? words.here : open ? words.open : undefined}
              on={here}
              naming={naming === name}
              onNaming={(on) => setNaming(on ? name : null)}
              onName={async (title) => {
                await run(() => screens.rename(name, title))
                await look()
              }}
              // The usual one is always there. One that hangs on a wall somewhere is not deleted either, and the server says so.
              onDrop={
                here || name === 'main'
                  ? undefined
                  : async () => {
                      await run(() => screens.remove(name))
                      await look()
                    }
              }
              choices={
                // Only pages with https, or on this computer, may do that.
                navigator.clipboard
                  ? [
                      choice(words.address, async () => {
                        await run(() => navigator.clipboard.writeText(address))
                        setSaid(name)
                      }),
                    ]
                  : []
              }>
              <a
                href={address}
                title={ask}
                aria-label={words.show(title)}
                aria-current={here || undefined}
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey || e.shiftKey) return // in a window of its own
                  e.preventDefault()
                  if (!here) onScreen(name)
                }}>
                {entry.look ? <Look look={entry.look} /> : <Sketch {...entry.outline} />}
              </a>
            </Card>
          )
        })}
        {list && !adding ? (
          <li className="shelf-last">
            <button type="button" className="shelf-new" onClick={() => setAdding(true)}>
              {ICONS.new}
              {words.add}
            </button>
          </li>
        ) : null}
      </ul>
      {adding ? (
        <form
          className="shelf-add"
          onSubmit={(e) => {
            e.preventDefault()
            void add(false)
          }}>
          <input
            // biome-ignore lint/a11y/noAutofocus: it was opened to write into it
            autoFocus
            value={name}
            maxLength={LONGEST_TITLE}
            onChange={(e) => setName(e.target.value)}
            placeholder={words.addName}
            aria-label={words.addName}
            autoComplete="off"
          />
          <button type="submit" disabled={!name.trim()}>
            {words.blank}
          </button>
          <button type="button" disabled={!name.trim()} onClick={() => add(true)}>
            {words.copy}
          </button>
        </form>
      ) : null}
    </>
  )
}

/** Most wheels only go up and down, and the strip only goes left and right. */
const sideways = (e: WheelEvent<HTMLElement>) => {
  if (!e.deltaX) e.currentTarget.scrollLeft += e.deltaY
}

type Choice = [name: string, run: () => unknown]
const choice = (name: string, run: () => unknown): Choice => [name, run]

/** A picture or a screen: what it looks like, its name, and what else can be done with it. */
function Card({
  id,
  title,
  look,
  words,
  note,
  on,
  naming,
  onNaming,
  onName,
  onDrop,
  choices,
  children,
}: {
  id: string
  title: string
  look?: string
  words: ShelfWords
  note?: string
  on: boolean
  naming: boolean
  onNaming: (on: boolean) => void
  onName: (title: string) => unknown
  onDrop?: () => unknown
  choices: Choice[]
  children: ReactNode
}) {
  const box = useRef<HTMLLIElement>(null)
  // A new one is at the end, and may be out of sight there. So may be the one that is shown when all this opens.
  // biome-ignore lint/correctness/useExhaustiveDependencies: what is shown later was clicked, and is in sight
  useEffect(() => {
    if (naming || on) box.current?.scrollIntoView({ block: 'nearest', inline: 'center' })
  }, [naming])
  return (
    <li ref={box} data-id={id} data-on={on || undefined} data-bare={look ? undefined : true}>
      <div className="shelf-card">
        {children}
        {note ? <small>{note}</small> : null}
      </div>
      {naming ? (
        <Name
          title={title}
          label={words.name(title)}
          onDone={(next) => {
            onNaming(false)
            if (next && next !== title) onName(next)
          }}
        />
      ) : (
        <div className="shelf-name">
          <span title={title}>{title}</span>
          <Menu
            label={words.more(title)}
            words={words}
            onDrop={onDrop}
            choices={[choice(words.rename, () => onNaming(true)), ...choices]}
          />
        </div>
      )}
    </li>
  )
}

const Look = ({ look }: { look?: string }) =>
  look ? <img src={look} alt="" draggable={false} /> : <span className="shelf-bare">{BARE}</span>
const BARE = (
  <svg viewBox="0 0 24 24" aria-hidden="true" className="icon">
    <path d="M3 5h18v12H3zM9 20.5h6" />
  </svg>
)

/** For a screen that nobody has kept a picture of: how many things there are above its scene, and on each side. */
function Sketch({ blocks }: Outline) {
  const within = (place: string) => blocks.filter((b) => b.in !== undefined && blocks[b.in].type === place).length
  const column = (x: number, count: number) => {
    const height = (72 - 4 * (count - 1)) / count
    return Array.from({ length: count }, (_, i) => (
      <rect key={i} x={x} y={12 + i * (height + 4)} width="38" height={height} rx="4" />
    ))
  }
  const top = Math.min(within('Top'), 5)
  return (
    <svg className="shelf-sketch" viewBox="0 0 160 90" aria-hidden="true">
      <circle cx="80" cy="53" r="27" />
      {column(6, Math.min(within('Left'), 5))}
      {column(116, Math.min(within('Right'), 5))}
      {Array.from({ length: top }, (_, i) => (
        <rect key={i} data-line x={50 + (60 / top) * (i + 0.5) - 4} y="14" width="8" height="4" rx="2" />
      ))}
    </svg>
  )
}

/** Written over the old one, and taken as soon as somebody goes on with something else. */
function Name({ title, label, onDone }: { title: string; label: string; onDone: (title: string | null) => void }) {
  const [text, setText] = useState(title)
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => input.current?.select(), [])
  return (
    <input
      ref={input}
      className="shelf-naming"
      value={text}
      maxLength={LONGEST_TITLE}
      aria-label={label}
      autoComplete="off"
      onChange={(e) => setText(e.target.value)}
      onBlur={() => onDone(text.trim())}
      onKeyDown={(e) => {
        // The key that ends a word in Chinese ends the word, and not all of it.
        if (e.nativeEvent.isComposing) return
        if (e.key === 'Enter') onDone(text.trim())
        if (e.key === 'Escape') {
          e.preventDefault()
          e.nativeEvent.stopImmediatePropagation()
          onDone(null)
        }
      }}
    />
  )
}

/** What else can be done with it. To delete it takes a second click. */
function Menu({
  label,
  words,
  choices,
  onDrop,
}: {
  label: string
  words: ShelfWords
  choices: Choice[]
  onDrop?: () => unknown
}) {
  const button = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const [sure, setSure] = useState(false)
  const open = () => {
    setSure(false)
    const from = button.current!.getBoundingClientRect()
    const { style } = menu.current!
    menu.current!.showPopover()
    const { width } = menu.current!.getBoundingClientRect()
    style.left = `${Math.max(8, Math.min(from.right - width, innerWidth - width - 8))}px`
    style.bottom = `${innerHeight - from.top + 6}px`
    menu.current!.querySelector('button')?.focus({ preventScroll: true })
  }
  const close = () => menu.current?.hidePopover()
  return (
    <>
      <button ref={button} type="button" className="shelf-more" aria-label={label} aria-haspopup="menu" onClick={open}>
        <svg viewBox="0 0 24 24" aria-hidden="true" className="icon">
          <path d="M6 12h.01M12 12h.01M18 12h.01" />
        </svg>
      </button>
      <div ref={menu} popover="auto" className="shelf-menu" role="menu" aria-label={label}>
        {sure ? (
          <>
            <p>{words.sure}</p>
            <button
              type="button"
              role="menuitem"
              data-bad
              onClick={() => {
                close()
                onDrop?.()
              }}>
              {words.yes}
            </button>
            <button type="button" role="menuitem" onClick={close}>
              {words.no}
            </button>
          </>
        ) : (
          <>
            {choices.map(([name, run]) => (
              <button
                key={name}
                type="button"
                role="menuitem"
                onClick={() => {
                  close()
                  run()
                }}>
                {name}
              </button>
            ))}
            {onDrop ? (
              <button type="button" role="menuitem" data-bad onClick={() => setSure(true)}>
                {words.drop}
              </button>
            ) : null}
          </>
        )}
      </div>
    </>
  )
}

/** Dragging the cards into another order, with a mouse. A finger moves the whole strip, and has the menu. */
function useOrder(strip: { current: HTMLElement | null }, move: (id: string, to: number) => unknown) {
  /** Where the line is that shows where it would go, in pixels from the start of the strip. */
  const [mark, setMark] = useState<number | null>(null)
  const moved = useRef(false)
  const carry = (e: Press, id: string) => {
    moved.current = false
    if (e.button || e.pointerType !== 'mouse' || !strip.current) return
    // A name that is being written is done. The browser would say so, if this was no more than a click.
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    const box = strip.current
    const own = (e.currentTarget as HTMLElement).closest('li')!
    const all = [...box.querySelectorAll<HTMLElement>('li[data-id]')]
    const others = all.filter((li) => li !== own)
    const from = all.indexOf(own)
    const start = own.getBoundingClientRect()
    const scrolled = box.scrollLeft
    const held = e.clientX
    let to = from
    let frame = 0
    let [x, y] = [0, 0]
    const place = () => {
      own.style.translate = `${x + box.scrollLeft - scrolled}px ${y}px`
      const middle = start.left + start.width / 2 + x
      const rects = others.map((li) => li.getBoundingClientRect())
      to = rects.filter((r) => r.left + r.width / 2 < middle).length
      const edge = rects[to]?.left ?? (rects.at(-1)?.right ?? start.right) + 12
      setMark(edge - 6 - box.getBoundingClientRect().left + box.scrollLeft)
    }
    /** At either end of what can be seen, there may be more. The last card stands in front of it. */
    const roll = () => {
      const { left } = box.getBoundingClientRect()
      const right = box.querySelector('.shelf-last')!.getBoundingClientRect().left
      const by = held + x < left + start.width / 3 ? -1 : held + x > right - start.width / 4 ? 1 : 0
      const before = box.scrollLeft
      box.scrollLeft += by * 10
      if (box.scrollLeft !== before) place()
      frame = requestAnimationFrame(roll)
    }
    follow(
      e,
      (dx, dy) => {
        if (!moved.current && Math.hypot(dx, dy) < 6) return
        if (!moved.current) roll()
        moved.current = true
        own.dataset.carried = ''
        ;[x, y] = [dx, dy]
        place()
      },
      (kept) => {
        cancelAnimationFrame(frame)
        const was = own.getBoundingClientRect()
        own.style.translate = ''
        delete own.dataset.carried
        setMark(null)
        if (moved.current && kept && to !== from) move(id, to)
        else if (moved.current) glide(own, was)
      },
    )
  }
  return {
    mark,
    carry,
    /** Whether the click that comes now only is the end of that. */
    carried: () => moved.current,
  }
}

/** Which of the pictures is there while they take turns, and for how much longer. */
export function Turns({
  list,
  at,
  since,
  seconds,
}: {
  list: readonly Picture[]
  at: number
  since: number
  seconds: number
}) {
  return (
    <div className="turns" aria-hidden="true">
      <span key={list[at].id}>{list[at].title}</span>
      {list.length > 1 ? (
        <ol>
          {list.map((p, i) => (
            <li key={p.id} data-on={i === at || undefined}>
              {i === at ? <i key={since} style={{ animationDuration: `${seconds}s` }} /> : null}
            </li>
          ))}
        </ol>
      ) : null}
    </div>
  )
}
