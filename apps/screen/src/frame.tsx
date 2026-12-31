import { Element as Drawn, type PartExtras } from '@openagentui/react'
import {
  type CSSProperties,
  createContext,
  type ReactNode,
  type Ref,
  useContext,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { rowsOf, type Side, WIDTHS, widthsOf } from '../shared/sizes.ts'
import { InHand, ScreenPanel, Standing, useGlide } from './arranging.tsx'
import { ScreenStat } from './Limits.tsx'

/** What floats on the scene, in pixels from each edge. A scene shows what matters in the rest. */
export interface Covered {
  left: number
  right: number
  top: number
  bottom: number
}
const NOTHING: Covered = { left: 0, right: 0, top: 0, bottom: 0 }
const SIDES = Object.keys(NOTHING) as (keyof Covered)[]

interface Surrounding {
  covered: Covered
  cover: (el: Element) => () => void
  /** How much of the screen a column takes, in percent. Undefined is as much as usual. */
  widen: (side: Side, width: number | undefined) => void
  steady: boolean
}
const Around = createContext<Surrounding>({ covered: NOTHING, cover: () => () => {}, widen: () => {}, steady: false })
const InScene = createContext<Covered | null>(null)

/**
 * What covers the scene this is in, for things that fill the whole screen and have to know what
 * can be seen of them: a map, or something in 3D. Null anywhere else, such as in a panel.
 */
export const useScene = (): Covered | null => useContext(InScene)

/**
 * The frame of the screen. Where things go is decided here and in screen.css, never by a model.
 * `steady` is for while an answer is written: its panels come one by one, and the scene should
 * not make room for each of them anew.
 */
export function Frame({
  steady,
  children,
  ...rest
}: {
  steady: boolean
  children: ReactNode
  [data: `data-${string}`]: unknown
}) {
  const box = useRef<HTMLElement>(null)
  const [covered, setCovered] = useState(NOTHING)
  const [widths, setWidths] = useState<Partial<Record<Side, number>>>({})
  const keep = useRef(steady)
  const { cover, measure } = useMemo(() => {
    const over = new Set<Element>()
    const measure = () => {
      const all = box.current?.getBoundingClientRect()
      if (!all) return
      const next = { ...NOTHING }
      for (const el of over) {
        const r = el.getBoundingClientRect()
        if (!r.width || !r.height) continue
        const from = {
          left: r.right - all.left,
          right: all.right - r.left,
          top: r.bottom - all.top,
          bottom: all.bottom - r.top,
        }
        const side = getComputedStyle(el).getPropertyValue('--covers').trim() as keyof Covered
        if (side in from) next[side] = Math.max(next[side], Math.round(from[side]))
      }
      setCovered((now) => {
        if (keep.current) {
          for (const side of SIDES) next[side] = Math.max(next[side], now[side])
          // Where one column is, the other one will be in a moment. The scene should not go there and back.
          next.left = next.right = Math.max(next.left, next.right)
        }
        return SIDES.every((side) => now[side] === next[side]) ? now : next
      })
    }
    const watch = new ResizeObserver(measure)
    const cover = (el: Element) => {
      over.add(el)
      watch.observe(el)
      return () => {
        over.delete(el)
        watch.unobserve(el)
        measure()
      }
    }
    return { cover, measure }
  }, [])
  useEffect(() => {
    if (steady) {
      keep.current = true
      return
    }
    // The last panels are drawn a moment after they were written.
    const timer = setTimeout(() => {
      keep.current = false
      measure()
    }, 500)
    return () => clearTimeout(timer)
  }, [steady, measure])
  const around = useMemo(() => {
    const widen = (side: Side, width: number | undefined) =>
      setWidths((now) => (now[side] === width ? now : { ...now, [side]: width }))
    return { covered, cover, widen, steady }
  }, [covered, cover, steady])
  return (
    <Around.Provider value={around}>
      <main ref={box} className="screen" style={styleOf(widths)} {...rest}>
        {children}
      </main>
    </Around.Provider>
  )
}

/** For the style sheet, which knows how wide a column is that nobody has said anything about. */
function styleOf({ Left, Right }: Partial<Record<Side, number>>): CSSProperties {
  const { left, right } = widthsOf(Left, Right)
  const beside = (own?: number, other?: number) =>
    own === undefined ? undefined : other === undefined ? `min(${own}vw, ${WIDTHS.both}vw - var(--side))` : `${own}vw`
  return { '--left': beside(left, right), '--right': beside(right, left) } as CSSProperties
}

/** Something that stands on the scene. At which edge says the style sheet, with --covers. */
export function Over({
  as: Tag = 'div',
  box,
  children,
  ...rest
}: {
  as?: 'div' | 'header' | 'footer' | 'aside' | 'section'
  box?: Ref<HTMLElement>
  className: string
  style?: CSSProperties
  children?: ReactNode
  [data: `data-${string}`]: unknown
}) {
  const own = useRef<HTMLElement>(null)
  const { cover } = useContext(Around)
  useEffect(() => cover(own.current!), [cover])
  useImperativeHandle(box, () => own.current!, [])
  return (
    <Tag ref={own as never} {...rest}>
      {children}
    </Tag>
  )
}

/**
 * A column with panels. How high they are is up to the style sheet, unless the document says so. Then it is
 * in the rules for [data-rows], which know up to eight of them.
 */
function Column({ side, width, rows, $kids = [] }: { side: Side; width?: number; rows?: string } & PartExtras) {
  const { widen, steady } = useContext(Around)
  const hand = useContext(InHand)
  const box = useRef<HTMLElement>(null)
  // What is being dragged counts, until the document says the same.
  const live = hand?.live?.side === side ? hand.live : undefined
  const wide = live && 'width' in live ? live.width : width
  const heights = live?.rows ?? rowsOf(rows, $kids.length)
  // Without anything in it, it is not in the way of the scene. While an answer is written, something will come.
  const there = $kids.length > 0 || steady || hand !== null
  useGlide(box, $kids, hand)
  // biome-ignore lint/correctness/useExhaustiveDependencies: whatever was dragged has got into the document
  useLayoutEffect(() => void hand?.drawn(), [width, rows])
  useLayoutEffect(() => widen(side, there ? wide : 0), [widen, side, there, wide])
  useLayoutEffect(() => () => widen(side, undefined), [widen, side])
  useEffect(() => {
    hand?.column(side, box.current, $kids.length)
    return () => hand?.column(side, null, 0)
  })
  const latest = useRef(hand)
  latest.current = hand
  const names = $kids.join()
  const watched = hand !== null && names !== '' && !rows
  // biome-ignore lint/correctness/useExhaustiveDependencies: `names` says when there are other things to look at
  useEffect(() => {
    if (!watched) return
    // A frame later the document has arrived as well that this comes from.
    const watch = new ResizeObserver(() => requestAnimationFrame(() => latest.current?.filled(side)))
    for (const el of box.current!.children) watch.observe(el)
    return () => watch.disconnect()
  }, [watched, names, side])
  if (!there) return null
  const style = heights && {
    '--rows': $kids.length,
    ...Object.fromEntries(heights.map((n, i) => [`--row-${i + 1}`, n])),
  }
  return (
    <Over
      as="aside"
      box={box}
      className={`screen-side screen-${side.toLowerCase()}`}
      data-rows={heights ? true : undefined}
      style={style as CSSProperties}>
      {$kids.map((id, at) => (
        <Standing.Provider key={id} value={{ side, at, id }}>
          <Drawn id={id} />
        </Standing.Provider>
      ))}
    </Over>
  )
}

/** The scene gets the whole screen. What is not made for that stands in the part that can be seen. */
function Scene({ children }: PartExtras) {
  const { covered } = useContext(Around)
  const { left, right, top, bottom } = covered
  return (
    <div
      className="screen-scene"
      style={
        {
          padding: `${top}px ${right}px ${bottom}px ${left}px`,
          '--covered-top': `${top}px`,
          '--covered-bottom': `${bottom}px`,
        } as CSSProperties
      }>
      <InScene.Provider value={covered}>{children}</InScene.Provider>
    </div>
  )
}

/** The four places, see shared/places.ts. They show whatever is put into them, right or wrong. */
export const PLACE_PARTS = {
  Scene,
  Top: ({ children }: PartExtras) => <Over className="screen-top">{children}</Over>,
  Left: (props: { width?: number; rows?: string } & PartExtras) => <Column side="Left" {...props} />,
  Right: (props: { width?: number; rows?: string } & PartExtras) => <Column side="Right" {...props} />,
  Panel: ScreenPanel,
  Stat: ScreenStat,
}
