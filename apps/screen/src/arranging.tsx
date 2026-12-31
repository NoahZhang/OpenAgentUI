import type { CatalogInput } from '@openagentui/core'
import { Element, type PartExtras, type Screen, standardParts, useSurface } from '@openagentui/react'
import {
  createContext,
  type KeyboardEvent,
  type PointerEvent as Press,
  type ReactNode,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { createPortal } from 'react-dom'
import { ICONS } from '../../../examples/city/src/common/icons.tsx'
import type { Language } from '../../../examples/city/src/common/language.tsx'
import type { Arranger, Drawn, Place } from '../shared/arrange.ts'
import { fit, LOWEST, SIDES, type Side, type Sizes, WIDTHS } from '../shared/sizes.ts'
import { Alarmed } from './alarms.tsx'
import { ARRANGING_WORDS } from './arranging-words.ts'
import './arranging.css'

/**
 * Arranging the columns by hand: drag an edge to resize, drag a panel to move it. What comes of it
 * is written into the document, see shared/arrange.ts. In here is what happens until then.
 */

/** An edge that is being dragged, and has not got into the document yet. */
type Live = Sizes & { side: Side }
/** Where a panel would go if it was let go now, in pixels. */
interface Drop {
  left: number
  top: number
  width: number
}

/** For whoever draws the columns, while somebody arranges them. */
export interface Hand {
  live: Live | null
  /** A column says what it shows. Null when it is gone. */
  column(side: Side, box: HTMLElement | null, count: number): void
  /** It has been drawn anew. Gives back what was dragged there, and from where. */
  drawn(): { el: Element; from: DOMRect } | null
  /** What is in it has another size. If it is more than fits, all of it gets smaller, or the last one would be below the screen. */
  filled(side: Side): void
  /** The lower edge of a panel. */
  pull(e: Press, place: Place): void
  nudge(place: Place, by: number): void
  carry(e: Press, place: Place): void
  move(from: Place, to: Place): void
  remove(place: Place): void
  /** The pointer is on a panel, or on none. */
  point(place: Place | null): void
  /** Whether this one would go along with the panel below the pointer. */
  lit(place: Place): boolean
}
export const InHand = createContext<Hand | null>(null)

/** Which panel is shown as large as it gets, by its element id. */
export const Enlarged = createContext<{ id: string | null; set: (id: string | null) => void }>({
  id: null,
  set: () => {},
})

/** The place of a panel in its column. Null for whatever is in a panel itself. */
export const Standing = createContext<(Place & { id: string }) | null>(null)

const sum = (list: readonly number[]) => list.reduce((all, n) => all + n, 0)
const between = (least: number, n: number, most: number) => Math.max(least, Math.min(n, most))

/** Follows a pointer until it is let go. Escape takes it back. */
export function follow(e: Press, move: (x: number, y: number) => void, end: (kept: boolean) => void) {
  const on = e.currentTarget as HTMLElement
  const [x, y] = [e.clientX, e.clientY]
  const over = new AbortController()
  const stop = (kept: boolean) => {
    over.abort()
    end(kept)
  }
  e.preventDefault()
  on.setPointerCapture(e.pointerId)
  const { signal } = over
  on.addEventListener('pointermove', (e) => move(e.clientX - x, e.clientY - y), { signal })
  on.addEventListener('pointerup', () => stop(true), { signal })
  on.addEventListener('pointercancel', () => stop(false), { signal })
  const key = (e: globalThis.KeyboardEvent) => {
    if (e.key !== 'Escape') return
    e.stopPropagation()
    stop(false)
  }
  addEventListener('keydown', key, { signal, capture: true })
}

export interface Arranging {
  hand: Hand
  drop: Drop | null
  /** Something has been changed that can be taken back. */
  changed: boolean
  /** Some size was set by hand. */
  sized: boolean
  undo(): void
  automatic(): void
  done(): void
  /** The edge between a column and the scene. */
  widen(e: Press, side: Side): void
  width(side: Side, width: number): void
  /** Puts this panel at the end of a column. The next one takes its place, until `adding` is somewhere else. */
  add(side: Side, panel: string): void
  adding: Side | null
  setAdding(side: Side | null): void
}

/** Null while nobody arranges anything. `begin` starts it. */
export function useArranging(
  talk: Screen,
  catalog: () => CatalogInput,
  byHand: string,
): { arranging: Arranging | null; begin(): void } {
  const [tools, setTools] = useState<Arranger | null>(null)
  const [live, setLive] = useState<Live | null>(null)
  const [drop, setDrop] = useState<Drop | null>(null)
  const [adding, setAdding] = useState<Side | null>(null)
  const [pointed, setPointed] = useState<Place | null>(null)
  /** The documents before each change, the oldest first. */
  const [past, setPast] = useState<readonly string[]>([])
  const here = useRef({
    /** The document as it is now, also for what began some renderings ago. */
    source: '',
    /** How many steps there were before. All that is changed in one go becomes the next one. */
    since: 0,
    columns: new Map<Side, { box: HTMLElement; count: number }>(),
    /** What was changed last, until it is heard of again. */
    sent: null as string | null,
    dragged: null as { el: HTMLElement; from: DOMRect } | null,
    /** What a new panel is added to, while somebody chooses what is in it. */
    base: null as { source: string; drawn: Drawn } | null,
    /** What goes together in this document, as it is asked for with every move of the pointer. */
    groups: null as { key: string; of: Record<Side, number[]> } | null,
  }).current
  const source = talk.steps.at(-1)?.source ?? ''
  useLayoutEffect(() => {
    here.source = source
    if (source === here.sent) here.sent = null
  }, [here, source])

  /** The document says it all by itself now. */
  const drawn = () => {
    setLive(null)
    const { dragged } = here
    here.dragged = null
    if (!dragged) return null
    dragged.el.style.translate = ''
    delete dragged.el.dataset.carried
    return dragged
  }
  /** Nothing comes of it, so everything goes back to where it was. */
  const settle = () => {
    const dragged = drawn()
    if (dragged?.el.isConnected) glide(dragged.el, dragged.from)
  }
  const done = () => {
    settle()
    setTools(null)
    setDrop(null)
    setAdding(null)
    setPointed(null)
    setPast([])
    here.sent = here.base = null
  }
  // Somebody asks for another picture, here or on another page, or takes one back. What was arranged is in the last one.
  const { length } = talk.steps
  const over = tools !== null && (talk.phase !== 'idle' || length > here.since + 1 || length < here.since)
  const sized = useMemo(() => tools?.sized(source) ?? false, [tools, source])
  // biome-ignore lint/correctness/useExhaustiveDependencies: `done` only sets what is set here
  useEffect(() => {
    if (over) done()
  }, [over])

  const begin = () =>
    void import('../shared/arrange.ts').then(({ arranger }) => {
      here.since = talk.steps.length
      setTools(arranger(catalog()))
    })

  /** The next version of the document. With `again`, it takes the place of the one before. */
  const change = (next: string | undefined, again = false) => {
    const now = here.sent ?? here.source
    if (next === undefined || next === now) return settle()
    if (!again) setPast((all) => [...all, now])
    send(next)
  }
  const send = (next: string) => {
    here.sent = next
    talk.change(here.since + 1, next, byHand)
    // When the connection is gone, nobody ever hears of it. Then it all goes back to where it was.
    setTimeout(() => {
      if (here.sent !== next) return
      here.sent = null
      settle()
    }, 2000)
  }
  if (!tools || over) return { arranging: null, begin }

  const counts = (): Drawn => ({
    Left: here.columns.get('Left')?.count ?? 0,
    Right: here.columns.get('Right')?.count ?? 0,
  })
  /** Nothing goes on from a picture that is about to change. It takes a few milliseconds. */
  const edit = (next: (source: string, drawn: Drawn) => string | undefined) => {
    if (here.sent !== null) return settle()
    here.base = null
    setAdding(null)
    change(next(here.source, counts()))
  }

  /** How high the things in a column are, in percent of it, and how many pixels that is. */
  const heights = (side: Side) => {
    const { box, count } = here.columns.get(side)!
    const { paddingTop, paddingBottom, rowGap } = getComputedStyle(box)
    const [top, bottom, gap] = [paddingTop, paddingBottom, rowGap].map((v) => Number.parseFloat(v) || 0)
    const room = box.clientHeight - top - bottom - gap * (count - 1)
    const rows = [...box.children].slice(0, count).map((el) => (el.getBoundingClientRect().height / room) * 100)
    return { room, rows }
  }
  /** What the next one gets smaller, this one gets larger. The last one takes what is free, or leaves some. */
  const pulled = (rows: readonly number[], at: number, by: number) => {
    const next = at + 1 < rows.length ? rows[at + 1] - LOWEST : 100 - sum(rows)
    const room = between(LOWEST - rows[at], by, Math.max(next, 0))
    return rows.map((n, i) => (i === at ? n + room : i === at + 1 ? n - room : n))
  }

  const hand: Hand = {
    live,
    column(side, box, count) {
      if (box) here.columns.set(side, { box, count })
      else here.columns.delete(side)
    },
    drawn,
    filled(side) {
      // This belongs to the change that has filled it, and is taken back together with that.
      if (!past.length || here.sent !== null || !here.columns.has(side)) return
      const { rows } = heights(side)
      if (sum(rows) > 101) change(tools.size(here.source, counts(), side, { rows: fit(rows) }), true)
    },
    pull(e, { side, at }) {
      if (e.button || here.sent !== null) return
      const { room, rows } = heights(side)
      let now = rows
      follow(
        e,
        (_, y) => setLive({ side, rows: (now = pulled(rows, at, (y / room) * 100)) }),
        (kept) => (kept && now !== rows ? edit((s, d) => tools.size(s, d, side, { rows: fit(now) })) : settle()),
      )
    },
    nudge({ side, at }, by) {
      const { rows } = heights(side)
      edit((s, d) => tools.size(s, d, side, { rows: fit(pulled(rows, at, by)) }))
    },
    carry(e, from) {
      const el = (e.currentTarget as HTMLElement).closest<HTMLElement>('.oaui-panel')
      const screen = el?.closest('.screen')
      if (e.button || here.sent !== null || !el || !screen) return
      const start = el.getBoundingClientRect()
      const held = e.clientY
      const columns = SIDES.map((side) => {
        const { box, count } = here.columns.get(side) ?? {}
        const area = (box ?? screen.querySelector(`.hand-add[data-side="${side}"]`))!.getBoundingClientRect()
        const others = [...(box?.children ?? [])].slice(0, count).filter((other) => other !== el)
        return { side, area, others: others.map((other) => other.getBoundingClientRect()) }
      })
      let to: Place | null = null
      follow(
        e,
        (x, y) => {
          if (!to && Math.hypot(x, y) < 6) return // a hand is never quite still
          el.dataset.carried = ''
          el.style.translate = `${x}px ${y}px`
          const middle = start.left + start.width / 2 + x
          const far = ({ area }: (typeof columns)[number]) => Math.abs(area.left + area.width / 2 - middle)
          const column = columns.toSorted((a, b) => far(a) - far(b))[0]
          // In its own column, the edge that goes ahead counts, as others make way for it. In the other one, it is the pointer.
          const own = y < 0 ? start.top + y : start.bottom + y
          const { at, mark } = placeIn(column.others, column.area, middle, column.side === from.side ? own : held + y)
          to = { side: column.side, at }
          setDrop(mark)
        },
        (kept) => {
          setDrop(null)
          here.dragged = { el, from: el.getBoundingClientRect() }
          if (!kept || !to) return settle()
          const target = to
          edit((s, d) => tools.move(s, d, from, target))
        },
      )
    },
    move: (from, to) => edit((s, d) => tools.move(s, d, from, to)),
    remove: (place) => edit((s, d) => tools.remove(s, d, place)),
    point: setPointed,
    lit({ side, at }) {
      if (pointed?.side !== side) return false
      const drawn = counts()
      const key = `${drawn.Left} ${drawn.Right} ${source}`
      if (here.groups?.key !== key) here.groups = { key, of: tools.together(source, drawn) }
      const together = here.groups.of[side]
      return together[at] !== undefined && together[at] === together[pointed.at]
    },
  }

  return {
    begin,
    arranging: {
      hand,
      drop,
      done,
      changed: past.length > 0,
      sized,
      undo() {
        const before = past.at(-1)
        if (before === undefined) return
        setPast(past.slice(0, -1))
        setAdding(null)
        here.base = null
        // Without any change left, the step is gone as well.
        if (past.length === 1) talk.undo()
        else send(before)
      },
      automatic: () => edit((s) => tools.unsized(s)),
      width: (side, width) => edit((s, d) => tools.size(s, d, side, { width })),
      widen(e, side) {
        const edge = e.currentTarget as HTMLElement
        const screen = edge.closest('.screen')
        if (e.button || here.sent !== null || !screen) return
        const all = screen.getBoundingClientRect().width
        const usual = Number.parseFloat(getComputedStyle(screen).getPropertyValue('--side'))
        const wide = (side: Side) =>
          (screen.querySelector(`.hand-add[data-side="${side}"]`)!.getBoundingClientRect().width / all) * 100
        const [start, other] = [wide(side), wide(side === 'Left' ? 'Right' : 'Left')]
        let now: number | undefined
        follow(
          e,
          (x) => {
            const to = start + ((side === 'Left' ? x : -x) / all) * 100
            const width = between(WIDTHS.least, to, Math.min(WIDTHS.most, WIDTHS.both - other))
            // Both the same looks best, and so does what the page would do.
            now = [usual, other].find((w) => Math.abs(w - width) < 0.6) ?? width
            setLive({ side, width: now })
          },
          (kept) => {
            const width = now === usual ? undefined : now && Math.round(now * 2) / 2
            if (kept && now !== undefined) edit((s, d) => tools.size(s, d, side, { width }))
            else settle()
          },
        )
      },
      add(side, panel) {
        const again = here.base !== null
        here.base ??= { source: here.source, drawn: counts() }
        change(tools.add(here.base.source, here.base.drawn, side, panel), again)
      },
      adding,
      setAdding(side) {
        here.base = null
        setAdding(side)
      },
    },
  }
}

/** The number a panel gets when it is let go here, and where to show that. */
function placeIn(others: readonly DOMRect[], area: DOMRect, x: number, y: number): { at: number; mark: Drop } {
  const gap = others.length > 1 ? Math.max(8, others[1].top - others[0].bottom) : 16
  // On a very wide screen a column has two of its own. There, it takes the place of whatever is closest.
  const beside = others.some((rect) => rect.left > others[0].left + 8)
  const far = (rect: DOMRect) => Math.hypot(rect.left + rect.width / 2 - x, rect.top + rect.height / 2 - y)
  const at = beside
    ? others.indexOf(others.toSorted((a, b) => far(a) - far(b))[0])
    : others.filter((rect) => rect.top + rect.height / 2 < y).length
  const next = others[at]
  const last = others.at(-1)
  const { left, width } = next ?? last ?? area
  const top = next ? next.top - gap / 2 : last ? last.bottom + gap / 2 : area.top + gap
  return { at, mark: { left, width, top } }
}

const { Panel } = standardParts

/** A panel on the screen, with what can be done to it. */
export function ScreenPanel({ children, ...props }: { title?: string; note?: string } & PartExtras) {
  const place = useContext(Standing)
  const alarmed = useContext(Alarmed)
  const here = place && alarmed?.in?.side === place.side && alarmed.in.at === place.at
  return (
    <Panel {...props}>
      <Standing.Provider value={null}>{children}</Standing.Provider>
      {here ? <i className="alarm-here" data-level={alarmed.level} /> : null}
      {place ? <Tools place={place} title={props.title} /> : null}
    </Panel>
  )
}

function Tools({ place, title }: { place: Place & { id: string }; title?: string }) {
  const words = ARRANGING_WORDS[useSurface().language as Language]
  const hand = useContext(InHand)
  const enlarged = useContext(Enlarged)
  const button = useRef<HTMLButtonElement>(null)
  const name = title ?? words.untitled
  const { side, at } = place
  const share = hand?.live?.side === side ? hand.live.rows?.[at] : undefined

  const keys = (e: KeyboardEvent) => {
    const to: Record<string, Place> = {
      ArrowUp: { side, at: at - 1 },
      ArrowDown: { side, at: at + 1 },
      ArrowLeft: { side: 'Left', at },
      ArrowRight: { side: 'Right', at },
    }
    const next = to[e.key]
    if (!next || next.at < 0 || (next.side === side && next.at === at)) return
    e.preventDefault()
    hand?.move(place, next)
  }
  const pullKeys = (e: KeyboardEvent) => {
    const by = { ArrowUp: -2, ArrowDown: 2 }[e.key]
    if (!by) return
    e.preventDefault()
    hand?.nudge(place, by)
  }
  return (
    <>
      {hand ? (
        <>
          <button
            type="button"
            className="hand-hold"
            data-lit={hand.lit(place) || undefined}
            aria-label={words.move(name)}
            onPointerDown={(e) => hand.carry(e, place)}
            onPointerEnter={() => hand.point(place)}
            onPointerLeave={() => hand.point(null)}
            onKeyDown={keys}
          />
          <div
            className="hand-pull"
            role="separator"
            tabIndex={0}
            aria-orientation="horizontal"
            aria-label={words.height(name)}
            aria-valuenow={share && Math.round(share)}
            data-on={share !== undefined || undefined}
            onPointerDown={(e) => hand.pull(e, place)}
            onKeyDown={pullKeys}>
            {share !== undefined ? <span className="hand-tip">{Math.round(share)}%</span> : null}
          </div>
        </>
      ) : null}
      <div
        className="hand-tools"
        data-hand={hand ? true : undefined}
        onPointerEnter={() => hand?.point(place)}
        onPointerLeave={() => hand?.point(null)}>
        <button
          ref={button}
          type="button"
          aria-label={words.larger(name)}
          title={words.larger(name)}
          onClick={() => enlarged.set(place.id)}>
          {LARGER}
        </button>
        {hand ? (
          <button
            type="button"
            aria-label={words.remove(name)}
            title={words.remove(name)}
            onClick={() => hand.remove(place)}>
            {ICONS.close}
          </button>
        ) : null}
      </div>
      {enlarged.id === place.id ? (
        <Large
          id={place.id}
          name={name}
          back={words.smaller}
          onClose={() => {
            enlarged.set(null)
            button.current?.focus({ preventScroll: true })
          }}
        />
      ) : null}
    </>
  )
}

const icon = (children: ReactNode) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" className="icon">
    {children}
  </svg>
)
const LARGER = icon(<path d="M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7" />)
const SMALLER = icon(<path d="M20 10h-6V4M14 10l7-7M4 14h6v6M10 14l-7 7" />)
export const ARRANGE = icon(<path d="M4 5h6v14H4zM14 5h6v5h-6zM14 14h6v5h-6z" />)

/** The same panel once more, in the middle and as large as it gets. What is set in one is set in the other. */
function Large({ id, name, back, onClose }: { id: string; name: string; back: string; onClose: () => void }) {
  const close = useRef<HTMLButtonElement>(null)
  const latest = useRef(onClose)
  latest.current = onClose
  useEffect(() => {
    close.current?.focus({ preventScroll: true })
    const key = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      latest.current()
    }
    addEventListener('keydown', key, true)
    return () => removeEventListener('keydown', key, true)
  }, [])
  return createPortal(
    // biome-ignore lint/a11y/noStaticElementInteractions: whoever has no pointer has the button, and Escape
    // biome-ignore lint/a11y/useKeyWithClickEvents: see above
    <div className="large" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="oaui" role="dialog" aria-modal="true" aria-label={name}>
        <Standing.Provider value={null}>
          <InHand.Provider value={null}>
            <Element id={id} />
          </InHand.Provider>
        </Standing.Provider>
        <button ref={close} type="button" className="large-close" aria-label={back} title={back} onClick={onClose}>
          {SMALLER}
        </button>
      </div>
    </div>,
    document.querySelector('.screen')!,
  )
}

/** Slides from where it was to where it is now. Without that, it is new here. */
export function glide(el: HTMLElement, was?: DOMRect) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const now = el.getBoundingClientRect()
  const how = { duration: 260, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' }
  if (!was) return void el.animate([{ opacity: 0, scale: 0.96 }, {}], how)
  const [x, y] = [was.left - now.left, was.top - now.top]
  if (Math.hypot(x, y) > 1) el.animate([{ translate: `${x}px ${y}px` }, { translate: '0 0' }], how)
}

/** Lets what is in a column slide to where it belongs now, instead of being there at once. */
export function useGlide(box: { current: HTMLElement | null }, ids: readonly string[], hand: Hand | null) {
  const were = useRef<{ ids: string; rects: Map<string, DOMRect> }>({ ids: '', rects: new Map() })
  useLayoutEffect(() => {
    if (!hand || !box.current) {
      were.current = { ids: '', rects: new Map() }
      return
    }
    const before = were.current
    const list = [...box.current.children].slice(0, ids.length) as HTMLElement[]
    const names = ids.join(' ')
    const moved = before.ids !== '' && before.ids !== names
    const dragged = moved ? hand.drawn() : null
    const rects = new Map(list.map((el, i) => [ids[i], el.getBoundingClientRect()]))
    were.current = { ids: names, rects }
    if (moved) list.forEach((el, i) => glide(el, el === dragged?.el ? dragged.from : before.rects.get(ids[i])))
  })
}
