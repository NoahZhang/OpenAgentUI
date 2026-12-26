import type { PartExtras } from '@openagentui/react'
import {
  type CSSProperties,
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'

/** What floats on the scene, in pixels from each edge. A scene shows what matters in the rest. */
export interface Covered {
  left: number
  right: number
  top: number
  bottom: number
}
const NOTHING: Covered = { left: 0, right: 0, top: 0, bottom: 0 }
const SIDES = Object.keys(NOTHING) as (keyof Covered)[]

const Around = createContext<{ covered: Covered; cover: (el: Element) => () => void }>({
  covered: NOTHING,
  cover: () => () => {},
})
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
  const around = useMemo(() => ({ covered, cover }), [covered, cover])
  return (
    <Around.Provider value={around}>
      <main ref={box} className="screen" {...rest}>
        {children}
      </main>
    </Around.Provider>
  )
}

/** Something that stands on the scene. At which edge says the style sheet, with --covers. */
export function Over({
  as: Tag = 'div',
  className,
  children,
}: {
  as?: 'div' | 'header' | 'footer' | 'aside' | 'section'
  className: string
  children?: ReactNode
}) {
  const box = useRef<HTMLElement>(null)
  const { cover } = useContext(Around)
  useEffect(() => cover(box.current!), [cover])
  return (
    <Tag ref={box as never} className={className}>
      {children}
    </Tag>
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
  Left: ({ children }: PartExtras) => (
    <Over as="aside" className="screen-side screen-left">
      {children}
    </Over>
  ),
  Right: ({ children }: PartExtras) => (
    <Over as="aside" className="screen-side screen-right">
      {children}
    </Over>
  ),
}
