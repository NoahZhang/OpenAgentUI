import type { Layout, LayoutKind } from '@openagentui/core/layout'
import { layout, MOST_NODES } from '@openagentui/core/layout'
import {
  type PointerEvent,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type WheelEvent,
} from 'react'
import { colorsFor, SERIES, type Worn } from '../chart-colors.ts'
import { type PartExtras, useFormat, useWords } from '../context.ts'

/** What belongs together, arranged by itself. The boxes are HTML, so text wraps and themes apply; the lines are SVG. */
export interface GraphNode {
  id: string
  label?: string
  /** A second, smaller line. */
  note?: string
  value?: string | number
  unit?: string
  /** What kind of thing it is. Every kind gets a colour and an entry in the legend. */
  group?: string
  tone?: 'neutral' | 'accent' | 'good' | 'warn' | 'bad'
  [more: string]: unknown
}
export interface GraphLink {
  source: string
  target: string
  label?: string
  tone?: 'neutral' | 'accent' | 'good' | 'warn' | 'bad'
}
export interface GraphProps extends PartExtras {
  nodes?: GraphNode[]
  links?: GraphLink[]
  kind?: LayoutKind
  direction?: 'down' | 'right'
  title?: string
  height?: 'sm' | 'md' | 'lg'
  picked?: string
  onPick?: (node: GraphNode) => void
}

/** Text smaller than this cannot be read. Rather a part of the picture than all of it too small. */
const LEAST_TEXT = 10.5
const MOST_ZOOM = 2.5
/** Around everything, so that no border is cut off at the edge. */
const EDGE = 2

interface View {
  scale: number
  x: number
  y: number
}

export default function GraphBody(props: GraphProps & { worn: Worn }) {
  const { kind = 'layers', picked, onPick, worn } = props
  const words = useWords()
  const format = useFormat()
  const box = useRef<HTMLDivElement>(null)
  const sheet = useRef<HTMLDivElement>(null)
  const { nodes, links, left } = useMemo(() => tidy(props.nodes, props.links), [props.nodes, props.links])
  const [room, setRoom] = useState<{ width: number; height: number; text: number }>()
  const [plan, setPlan] = useState<{ of: string; at: Layout; view: View; whole: boolean }>()
  const [view, setView] = useState<View>()
  const [over, setOver] = useState<string>()
  const groups = useMemo(() => {
    const names = [...new Set(nodes.map((n) => n.group).filter((g) => g !== undefined))]
    const colors = colorsFor(names, worn, PALETTE)
    return new Map(names.map((name, i) => [name, { background: colors[i] }]))
  }, [nodes, worn])

  useLayoutEffect(() => {
    const el = box.current!
    const around = el.parentElement!
    const fixed = el.closest('.oaui-fill') !== null
    const measure = () => {
      const css = getComputedStyle(el)
      const next = {
        width: el.clientWidth,
        // On a fixed screen there may be more room than it takes by itself.
        height: Math.max(parseFloat(css.getPropertyValue('--oaui-most')) * rem(), fixed ? spare(el, around) : 0),
        text: parseFloat(css.fontSize),
      }
      setRoom((r) => (r && r.width === next.width && r.height === next.height && r.text === next.text ? r : next))
    }
    measure()
    const watch = new ResizeObserver(measure)
    watch.observe(el)
    watch.observe(around)
    return () => watch.disconnect()
  }, [])

  // The boxes are drawn first to see how large they are, and then put where they belong.
  const print = JSON.stringify([nodes, links, kind, props.direction, room])
  // biome-ignore lint/correctness/useExhaustiveDependencies: `print` stands for all of them
  useLayoutEffect(() => {
    if (!room?.width || !sheet.current) return
    const sizes = new Map(
      [...sheet.current.querySelectorAll<HTMLElement>('[data-node]')].map((el) => [
        el.dataset.node!,
        { width: el.offsetWidth, height: el.offsetHeight },
      ]),
    )
    const things = nodes.map((n) => ({ id: n.id, ...(sizes.get(n.id) ?? { width: 80, height: 32 }) }))
    const ties = links.map((l) => ({
      source: l.source,
      target: l.target,
      ...(l.label ? { width: l.label.length * room.text * 0.75, height: room.text * 1.6 } : {}),
    }))
    const arrange = (direction: 'down' | 'right') =>
      layout(things, ties, {
        kind,
        direction,
        aspect: room.width / room.height,
        gap: room.text * (kind === 'force' ? 1.6 : 1.1),
        levelGap: room.text * (kind === 'force' ? 3.2 : 2.8),
        tip: headOf(room.text).room,
      })
    const wide = room.width - 2 * EDGE
    const high = room.height - 2 * EDGE
    const fits = (l: Layout) => Math.min(wide / l.width, high / l.height, 1)
    let at: Layout
    if (props.direction || (kind !== 'layers' && kind !== 'tree')) at = arrange(props.direction ?? 'down')
    else {
      // Whichever way shows more of it at once.
      const [right, down] = [arrange('right'), arrange('down')]
      const more = fits(right) - fits(down)
      at = more > 0 || (more === 0 && right.height < down.height) ? right : down
    }
    const scale = Math.max(fits(at), Math.min(1, LEAST_TEXT / room.text))
    const width = at.width * scale
    const height = at.height * scale
    const whole = width <= wide + 1 && height <= high + 1
    // What does not fit is shown from its beginning: the top of a tree, the first step.
    const start = {
      scale,
      x: Math.max(EDGE, (room.width - width) / 2),
      y: EDGE,
    }
    setPlan({ of: print, at, view: start, whole })
    setView(undefined)
  }, [print])

  const shown = view ?? plan?.view ?? { scale: 1, x: 0, y: 0 }
  const height = plan && room ? Math.min(room.height, plan.at.height * plan.view.scale + 2 * EDGE) : undefined
  const zoom = useCallback(
    (by: number, at?: { x: number; y: number }) =>
      setView((v) => {
        const from = v ?? plan?.view
        if (!from || !room || !height) return v
        const scale = Math.min(MOST_ZOOM, Math.max((plan?.view.scale ?? 1) * 0.6, from.scale * by))
        const { x, y } = at ?? { x: room.width / 2, y: height / 2 }
        const k = scale / from.scale
        return { scale, x: x - (x - from.x) * k, y: y - (y - from.y) * k }
      }),
    [plan, room, height],
  )

  const grab = useRef<{ id: number; x: number; y: number; from: View } | null>(null)
  const pan = {
    onPointerDown: (e: PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0 || (e.target as Element).closest('[data-node], button')) return
      // On a touch screen, a picture that is shown whole must not get in the way of scrolling.
      if (e.pointerType === 'touch' && plan?.whole && !view) return
      grab.current = { id: e.pointerId, x: e.clientX, y: e.clientY, from: shown }
      e.currentTarget.setPointerCapture(e.pointerId)
    },
    onPointerMove: (e: PointerEvent<HTMLDivElement>) => {
      const g = grab.current
      if (g?.id === e.pointerId) setView({ ...g.from, x: g.from.x + e.clientX - g.x, y: g.from.y + e.clientY - g.y })
    },
    onPointerUp: () => (grab.current = null),
    onPointerCancel: () => (grab.current = null),
  }
  // React listens to the wheel passively, where the page cannot be kept from scrolling.
  useEffect(() => {
    const el = box.current!
    const turn = (e: globalThis.WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return // the page scrolls
      e.preventDefault()
      const r = el.getBoundingClientRect()
      zoom(Math.exp(-e.deltaY / 300), { x: e.clientX - r.left, y: e.clientY - r.top })
    }
    el.addEventListener('wheel', turn as unknown as EventListener & ((e: WheelEvent) => void), { passive: false })
    return () => el.removeEventListener('wheel', turn as unknown as EventListener)
  }, [zoom])

  const near = useMemo(() => {
    const at = over ?? picked
    if (at === undefined) return null
    const set = new Set([at])
    for (const l of links) if (l.source === at || l.target === at) set.add(l.source).add(l.target)
    return { at, set }
  }, [over, picked, links])
  const names = new Map(nodes.map((n) => [n.id, n.label ?? n.id]))
  const ready = plan !== undefined && plan.at.nodes.length === nodes.length
  const lit = (l: GraphLink) => near !== null && (l.source === near.at || l.target === near.at)
  const headed = ready && kind === 'layers' ? whoHasHeads(links, plan.at.links, lit) : undefined

  return (
    <>
      <div
        ref={box}
        className="oaui-graph-box"
        role="group"
        aria-label={words.graph(props.title, nodes.length, links.length)}
        style={{ height }}
        data-moved={view ? '' : undefined}
        data-whole={plan?.whole && !view ? '' : undefined}
        {...pan}>
        <div
          ref={sheet}
          className="oaui-graph-sheet"
          data-ready={ready || undefined}
          style={{
            width: plan?.at.width,
            height: plan?.at.height,
            transform: `translate(${shown.x}px, ${shown.y}px) scale(${shown.scale})`,
          }}>
          {ready ? (
            <svg width={plan.at.width} height={plan.at.height} aria-hidden="true">
              {links.map((l, i) => {
                const line = plan.at.links[i]
                if (!line) return null
                const on = lit(l)
                return (
                  <g key={i} data-tone={l.tone} data-on={on || undefined} data-off={(over && !on) || undefined}>
                    <path d={line.path} />
                    {headed?.has(i) ? <Tip path={line.path} text={room?.text ?? 0} /> : null}
                  </g>
                )
              })}
            </svg>
          ) : null}
          {ready
            ? links.map((l, i) => {
                const line = plan.at.links[i]
                if (!line || !l.label) return null
                const off = over && l.source !== over && l.target !== over
                return (
                  <span
                    key={i}
                    className="oaui-graph-label"
                    data-off={off || undefined}
                    style={{ left: line.x, top: line.y }}>
                    {l.label}
                  </span>
                )
              })
            : null}
          {nodes.map((n, i) => {
            const at = ready ? plan.at.nodes[i] : undefined
            const others = links.flatMap((l) => (l.source === n.id ? [l.target] : l.target === n.id ? [l.source] : []))
            const inside = (
              <>
                <span className="oaui-graph-name">
                  {n.group !== undefined ? <i style={groups.get(n.group)} /> : null}
                  {n.label ?? n.id}
                </span>
                {n.value !== undefined ? <b className="oaui-num">{format.unit(n.value, n.unit)}</b> : null}
                {n.note ? <small>{n.note}</small> : null}
              </>
            )
            const look = {
              'data-node': n.id,
              'data-tone': n.tone,
              'data-off': (over && !near?.set.has(n.id)) || undefined,
              'data-picked': picked === n.id || undefined,
              className: 'oaui-graph-node',
              style: at ? { left: at.x, top: at.y } : undefined,
              title: others.length
                ? words.list([...new Set(others)].slice(0, 12).map((o) => names.get(o) ?? o))
                : undefined,
              onPointerEnter: () => setOver(n.id),
              onPointerLeave: () => setOver(undefined),
              onFocus: () => setOver(n.id),
              onBlur: () => setOver(undefined),
            }
            return onPick ? (
              <button key={n.id} type="button" {...look} onClick={() => onPick(n)}>
                {inside}
              </button>
            ) : (
              <div key={n.id} {...look}>
                {inside}
              </div>
            )
          })}
        </div>
        <div className="oaui-graph-tools">
          <button type="button" aria-label={words.zoomOut} title={words.zoomOut} onClick={() => zoom(1 / 1.3)}>
            −
          </button>
          <button type="button" aria-label={words.zoomIn} title={words.zoomIn} onClick={() => zoom(1.3)}>
            +
          </button>
          {view ? (
            <button type="button" onClick={() => setView(undefined)}>
              {words.zoomFit}
            </button>
          ) : null}
        </div>
      </div>
      {groups.size > 1 || left ? (
        <div className="oaui-graph-legend">
          {groups.size > 1
            ? [...groups].map(([name, color]) => (
                <span key={name}>
                  <i style={color} />
                  {name}
                </span>
              ))
            : null}
          {left ? <span>{words.moreNodes(left)}</span> : null}
        </div>
      ) : null}
    </>
  )
}

/** The same as `paletteOf` makes for charts, only that here the style sheet can mix them. */
const PALETTE = ['', '--color-background-card', '--color-text-primary'].flatMap((to) =>
  SERIES.map((name) => (to ? `color-mix(in srgb, var(${name}) 60%, var(${to}))` : `var(${name})`)),
)
const rem = () => parseFloat(getComputedStyle(document.documentElement).fontSize)

/** How tall `el` could be without making `around` any taller. With `el` out of the way for a moment, one can see it. */
function spare(el: HTMLElement, around: HTMLElement): number {
  // Whatever scrolls would jump when the page gets shorter, and not come back.
  const scrolled: [Element, number][] = []
  for (let p: Element | null = around; p; p = p.parentElement) if (p.scrollTop > 0) scrolled.push([p, p.scrollTop])
  const { height } = el.style
  el.style.minHeight = el.style.height = '0'
  const taken = around.lastElementChild!.getBoundingClientRect().bottom - around.getBoundingClientRect().top
  const left = around.clientHeight - taken
  el.style.minHeight = ''
  el.style.height = height
  for (const [p, top] of scrolled) if (p.scrollTop !== top) p.scrollTo({ top, behavior: 'instant' })
  return left
}

/** The last four numbers of a path: from where its line comes in, and where it ends. */
const endOf = (path: string) =>
  path
    .match(/-?[\d.]+/g)!
    .slice(-4)
    .map(Number)

/** Lines that end in the same place share a head, in the colour of the one that stands out most. */
function whoHasHeads(links: GraphLink[], lines: Layout['links'], lit: (l: GraphLink) => boolean): Set<number> {
  const weight = (l: GraphLink) => (lit(l) ? 2 : l.tone && l.tone !== 'neutral' ? 1 : 0)
  const heads = new Map<string, number>()
  links.forEach((l, i) => {
    const line = lines[i]
    if (!line) return
    const end = endOf(line.path).slice(2).join(' ')
    const other = heads.get(end)
    if (other === undefined || weight(l) > weight(links[other])) heads.set(end, i)
  })
  return new Set(heads.values())
}

/** The head of an arrow, as large as goes with the letters around it, and a little air before what it points at. */
function headOf(text: number): { long: number; wide: number; room: number } {
  const long = Math.max(8, text * 0.52)
  return { long, wide: Math.max(3.8, text * 0.25), room: long * 1.3 }
}

/** It begins where the line ends. Markers cannot take the colour of the line they are on everywhere, so it is drawn. */
function Tip({ path, text }: { path: string; text: number }) {
  const [bx, by, x, y] = endOf(path)
  const angle = (Math.atan2(y - by, x - bx) * 180) / Math.PI
  const { long, wide } = headOf(text)
  return (
    <path
      className="oaui-graph-tip"
      d={`M${long} 0L-1 ${-wide}L-1 ${wide}Z`}
      transform={`translate(${x} ${y}) rotate(${angle})`}
    />
  )
}

/** Things by id, each of them once, and nothing that leads nowhere. Names in links are enough to make a thing. */
function tidy(given: GraphNode[] | undefined, ties: GraphLink[] | undefined) {
  const id = (v: unknown) => String(typeof v === 'object' && v !== null ? ((v as GraphNode).id ?? (v as any).name) : v)
  const all = new Map<string, GraphNode>()
  for (const n of Array.isArray(given) ? given : []) {
    if (typeof n !== 'object' || n === null) all.set(String(n), { id: String(n) })
    else all.set(id(n), { ...n, id: id(n), label: String(n.label ?? n.name ?? n.title ?? id(n)) })
  }
  let links = (Array.isArray(ties) ? ties : []).map((l) => ({
    ...l,
    source: id(l.source ?? (l as any).from),
    target: id(l.target ?? (l as any).to),
    label: l.label === undefined || l.label === null ? undefined : String(l.label),
  }))
  if (!links.length)
    links = [...all.values()].flatMap((n) =>
      n.parent === undefined || n.parent === null ? [] : [{ source: id(n.parent), target: n.id, label: undefined }],
    )
  if (all.size === 0) for (const l of links) for (const name of [l.source, l.target]) all.set(name, { id: name })
  let nodes = [...all.values()]
  const left = Math.max(0, nodes.length - MOST_NODES)
  if (left) {
    // The ones with the most connections say the most.
    const count = new Map<string, number>()
    for (const l of links) for (const n of [l.source, l.target]) count.set(n, (count.get(n) ?? 0) + 1)
    const kept = new Set(
      [...nodes].sort((a, b) => (count.get(b.id) ?? 0) - (count.get(a.id) ?? 0)).slice(0, MOST_NODES),
    )
    nodes = nodes.filter((n) => kept.has(n))
  }
  const there = new Set(nodes.map((n) => n.id))
  links = links.filter((l) => there.has(l.source) && there.has(l.target)).slice(0, 900)
  return { nodes, links, left }
}
