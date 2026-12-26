import { type PropMeta, SVG, type UiNode } from '@openagentui/core'
import {
  type CSSProperties,
  createContext,
  createElement,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  type RefObject,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
} from 'react'
import { useSurface, useWords } from './context.ts'
import { pagesIn } from './parts/origin.tsx'
import type { Surface } from './surface.ts'

/**
 * Draws <svg> and what is in it. What gets here has been through the list in core/svg.ts, so
 * this is only about looks and about pointers: colours that follow the theme, names that stay
 * inside their drawing, and positions in the drawing's own coordinates.
 */

interface Canvas {
  svg: RefObject<SVGSVGElement | null>
  /** Two drawings on a page may both have an #arrow. */
  prefix: string
}
const CanvasContext = createContext<Canvas | null>(null)

export const useInDrawing = () => useContext(CanvasContext) !== null
export const isShape = (type: string) => Object.hasOwn(SVG, type)

/** Colours by meaning, and the plain names of colours, both in the shades of the current theme. */
const COLORS: Record<string, string> = {
  text: 'var(--color-text-primary)',
  black: 'var(--color-text-primary)',
  muted: 'var(--color-text-secondary)',
  gray: 'var(--color-text-secondary)',
  grey: 'var(--color-text-secondary)',
  line: 'var(--color-border-emphasized)',
  panel: 'var(--color-background-card)',
  soft: 'var(--color-background-muted)',
  accent: 'var(--color-text-accent)',
  good: 'var(--color-text-success)',
  warn: 'var(--color-text-warning)',
  bad: 'var(--color-text-error)',
  ...Object.fromEntries(
    ['blue', 'orange', 'teal', 'brown', 'pink', 'green', 'purple', 'red'].flatMap((name, i) => {
      const shade = `var(--color-data-categorical-${name})`
      return [
        [name, shade],
        [`c${i + 1}`, shade],
      ]
    }),
  ),
}
const PAINT = new Set(['fill', 'stroke', 'stopColor', 'floodColor'])

export function Shape({ node, children }: { node: UiNode; children?: ReactNode }) {
  const surface = useSurface()
  const around = useContext(CanvasContext)
  const own = useRef<SVGSVGElement>(null)
  const id = useId()
  const canvas = useMemo<Canvas>(() => around ?? { svg: own, prefix: `d${id.replace(/\W/g, '')}-` }, [around, id])
  const pointer = usePointer(surface, canvas, node.props)

  const { smooth, ...given } = node.props
  const props: Record<string, unknown> = { ...pointer }
  const style: Record<string, unknown> = {}
  for (const [name, value] of Object.entries(given))
    if (name[0] !== '$' && typeof value !== 'object')
      props[name] = typeof value === 'string' ? inside(name, value, canvas.prefix) : value
  if (smooth !== undefined && smooth !== false) {
    props['data-smooth'] = ''
    if (typeof smooth === 'number') style['--oaui-smooth'] = `${smooth}s`
  }
  props.style = style
  // Letters keep a size people can read, also where the drawing has to be small.
  if (Number(props.fontSize)) style.fontSize = `max(${Number(props.fontSize)}px, calc(10px / var(--oaui-scale, 1)))`

  const { width, height, viewBox, ...rest } = props
  const box = String(
    viewBox ?? (Number(width) && Number(height) ? `0 0 ${Number(width)} ${Number(height)}` : ''),
  ).trim()
  const units = Number(box.split(/[\s,]+/)[2]) || undefined
  const outermost = node.type === 'svg' && !around
  useEffect(() => {
    const svg = own.current
    if (!outermost || !svg || !units) return
    const watch = new ResizeObserver(() => svg.style.setProperty('--oaui-scale', String(svg.clientWidth / units || 1)))
    watch.observe(svg)
    return () => watch.disconnect()
  }, [outermost, units])

  if (!outermost) return createElement(node.type, props, children)
  return (
    <CanvasContext.Provider value={canvas}>
      {/* biome-ignore lint/a11y/noSvgWithoutTitle: the drawing brings its own <title>, if it has one */}
      <svg
        {...rest}
        ref={own}
        viewBox={box || undefined}
        className="oaui-drawing"
        style={{ ...style, '--oaui-units': units } as CSSProperties}>
        {children}
      </svg>
    </CanvasContext.Provider>
  )
}

/** Names in a drawing get its prefix, colours the shade of the theme. */
function inside(name: string, value: string, prefix: string): string {
  if (name === 'id') return prefix + value
  if (name === 'href') return `#${prefix}${value.slice(1)}`
  const link = /^url\(\s*#(.+?)\s*\)$/.exec(value)
  if (link) return `url(#${prefix}${link[1]})`
  return PAINT.has(name) && Object.hasOwn(COLORS, value) ? COLORS[value] : value
}

/** A value in a label. HTML has no place in here, so marks are lines under the text and links. */
export function Label({ text, meta }: { text: string; meta?: PropMeta }) {
  const surface = useSurface()
  const page = surface.page(pagesIn(meta)[0])
  if (page && meta?.origin !== 'estimate')
    return (
      <a href={page.url} target="_blank" rel="noopener noreferrer" className="oaui-from">
        {text}
      </a>
    )
  return meta?.origin === 'estimate' && meta.from?.length ? <tspan className="oaui-estimate">{text}</tspan> : text
}

export function LabelMark({ n, wrong }: { n: number; wrong?: boolean }) {
  const page = useSurface().page(n)
  const words = useWords()
  if (!page) return null
  return (
    <a
      href={page.url}
      target="_blank"
      rel="noopener noreferrer"
      className="oaui-label-mark"
      data-tone={wrong ? 'warn' : undefined}>
      <tspan dx="0.3em" fontSize="0.75em">
        {wrong ? words.notThere : (page.site ?? page.title).slice(0, 12)}
      </tspan>
    </a>
  )
}

// --- Pointers ----------------------------------------------------------------------------------

interface Point {
  x: number
  y: number
}
type Refs = Record<string, unknown>
const reference = (props: Refs, name: string): string | undefined => (props[name] as { $h: string } | undefined)?.$h

/** Handlers of the program, called with where the pointer is: { x, y } as in the viewBox, and { dx, dy } while dragging. */
function usePointer(surface: Surface, canvas: Canvas, props: Refs): Record<string, unknown> {
  /** What is held, with where the program has it. An object for each time, as a move may still wait after letting go. */
  const held = useRef<{ at: Point } | null>(null)
  /** Letting go after dragging is not a click. */
  const dragged = useRef(false)
  const click = reference(props, 'onClick')
  const drag = reference(props, 'onDrag')
  const dragEnd = reference(props, 'onDragEnd')
  const down = reference(props, 'onPointerDown')
  const move = reference(props, 'onPointerMove')
  const up = reference(props, 'onPointerUp')
  const enter = reference(props, 'onPointerEnter')
  const leave = reference(props, 'onPointerLeave')

  return useMemo(() => {
    const box = () => canvas.svg.current?.viewBox.baseVal
    const tell = (p: Point, from?: Point | null) => {
      const b = box()
      return [
        {
          $pointer: {
            ...p,
            dx: round(from ? p.x - from.x : 0),
            dy: round(from ? p.y - from.y : 0),
            left: b?.x ?? 0,
            top: b?.y ?? 0,
            width: b?.width || 100,
            height: b?.height || 100,
          },
        },
      ]
    }
    const send = (h: string | undefined, p: Point) => h && surface.handler(h)(...tell(p))
    /** What is dragged stays in the picture. */
    const kept = (p: Point): Point => {
      const b = box()
      return b?.width
        ? { x: Math.min(Math.max(p.x, b.x), b.x + b.width), y: Math.min(Math.max(p.y, b.y), b.y + b.height) }
        : p
    }
    const at = (e: { clientX: number; clientY: number }): Point => {
      const m = canvas.svg.current?.getScreenCTM()
      if (!m) return { x: 0, y: 0 }
      const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse())
      return { x: round(p.x), y: round(p.y) }
    }
    const dragTo = (p: Point, it: { at: Point }) =>
      surface.latest(drag!, () => {
        const args = tell(p, it.at)
        it.at = p
        return args
      })
    const middle = (el: Element): Point => {
      const r = el.getBoundingClientRect()
      return at({ clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 })
    }

    const out: Record<string, unknown> = {}
    if (click) {
      out.onClick = (e: PointerEvent) => {
        if (!dragged.current) send(click, at(e))
        dragged.current = false
      }
      out.role = 'button'
    }
    if (down || drag)
      out.onPointerDown = (e: PointerEvent<SVGElement>) => {
        if (e.button !== 0) return
        const p = at(e)
        send(down, p)
        if (!drag) return
        e.stopPropagation() // the innermost one is meant
        e.currentTarget.setPointerCapture(e.pointerId)
        held.current = { at: p }
        dragged.current = false
      }
    if (move || drag)
      out.onPointerMove = (e: PointerEvent<SVGElement>) => {
        const p = at(e)
        const it = held.current
        if (drag && it) {
          dragged.current ||= Math.hypot(p.x - it.at.x, p.y - it.at.y) > 0
          dragTo(kept(p), it)
        }
        // The pointer can only be over one shape, so moves over several of them replace each other.
        if (move) surface.latest(move, () => tell(p), 'pointer')
      }
    if (up || drag) {
      out.onPointerUp = (e: PointerEvent<SVGElement>) => {
        const p = at(e)
        if (held.current) send(dragEnd, kept(p))
        held.current = null
        send(up, p)
      }
      if (drag) out.onPointerCancel = () => (held.current = null)
    }
    if (enter) out.onPointerEnter = (e: PointerEvent) => send(enter, at(e))
    if (leave) out.onPointerLeave = (e: PointerEvent) => send(leave, at(e))
    if (click || drag) {
      out.tabIndex = 0
      if (drag) out['data-drag'] = ''
      out.onKeyDown = (e: KeyboardEvent<SVGElement>) => {
        const step = STEPS[e.key]
        if (drag && step) {
          e.preventDefault()
          const from = middle(e.currentTarget)
          const by = (box()?.width || 100) / (e.shiftKey ? 10 : 50)
          dragTo(kept({ x: round(from.x + step[0] * by), y: round(from.y + step[1] * by) }), { at: from })
        } else if (click && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault()
          send(click, middle(e.currentTarget))
        }
      }
    }
    return out
  }, [surface, canvas, click, drag, dragEnd, down, move, up, enter, leave])
}

const STEPS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
}
const round = (n: number) => Math.round(n * 100) / 100
