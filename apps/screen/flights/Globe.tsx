import { type Format, onThemeChange, type PartExtras, useField, useFormat, useSurface } from '@openagentui/react'
import { type PointerEvent, useEffect, useMemo, useRef, useState } from 'react'
import type { Covered } from '../src/frame.tsx'
import { Camera, sink, type View } from './camera.ts'
import { Fleet, type Link, type Place } from './fleet.ts'
import './globe.css'
import { along, type Colour, type Colours, Painter } from './paint.ts'
import { clamp, facing, isBehind, lngLat, middleOf, unit, type Vec } from './sphere.ts'

type Row = Record<string, any>
export interface GlobeProps {
  places?: Row[]
  size?: string
  links?: Row[]
  focus?: string
  onPick?: (hit: Hit) => void
  /** What stands on top of it, in pixels from each edge. From the page around it, never from a model. */
  covered?: Covered
  /** Where something has happened: one ring after the other runs out from there. From the page as well. */
  call?: string
}
/** What was clicked. Without a name it was next to every place: back to where all of it is in view. */
export interface Hit {
  kind: 'Place' | 'Globe'
  name: string | null
}
const BESIDE: Hit = { kind: 'Globe', name: null }
const BARE: Covered = { left: 0, right: 0, top: 0, bottom: 0 }

interface Tip {
  x: number
  y: number
  title: string
  row: Row
  of: 'places' | 'links'
}

/** Where the last one on a whole screen was looked at from. The next one goes on from there. */
let last: View | undefined

/** The earth as a component like any other: rows in, picks out. The model never draws on a canvas. */
export function Globe(props: GlobeProps & PartExtras) {
  const { size, onPick, covered = BARE, call, $pending, $meta } = props
  const whole = props.covered !== undefined
  const focus = props.focus ?? undefined
  const words = WORDS[/^zh/i.test(useSurface().language) ? 'zh-CN' : 'en']
  const canvas = useRef<HTMLCanvasElement>(null)
  const [tip, setTip] = useState<Tip | null>(null)
  /** The place that the keyboard is at. */
  const [at, setAt] = useState<string>()

  const places = useMemo(() => placesFrom(props.places ?? [], size), [props.places, size])
  const links = useMemo(() => linksFrom(props.links ?? [], places), [props.links, places])
  const goal = useMemo(() => goalOf(places, links, at ?? focus, whole), [places, links, at, focus, whole])

  const globe = useRef<ReturnType<typeof start>>(undefined)
  useEffect(() => {
    const here = start(canvas.current!, whole)
    globe.current = here
    return () => here.stop()
  }, [whole])
  useEffect(() => globe.current?.show(places, links, focus, goal), [places, links, focus, goal])
  useEffect(() => globe.current?.look(at), [at])
  useEffect(() => globe.current?.call(call), [call])
  const { left, right, top, bottom } = covered
  useEffect(() => globe.current?.cover({ left, right, top, bottom }), [left, right, top, bottom])

  // A mouse, a finger or two. What moves less than a few pixels was a click.
  const hands = useRef(new Map<number, { x: number; y: number; t: number }>())
  const turning = useRef(false)
  const spot = (e: PointerEvent) => {
    const box = canvas.current!.getBoundingClientRect()
    return { x: e.clientX - box.left, y: e.clientY - box.top, t: e.timeStamp }
  }
  const down = (e: PointerEvent) => {
    if (e.button !== 0) return
    if (hands.current.size === 0) turning.current = false
    hands.current.set(e.pointerId, spot(e))
  }
  const move = (e: PointerEvent) => {
    const here = spot(e)
    const before = hands.current.get(e.pointerId)
    if (!before) return setTip(e.pointerType === 'touch' ? null : (globe.current?.tipAt(here.x, here.y) ?? null))
    const [dx, dy] = [here.x - before.x, here.y - before.y]
    if (!turning.current) {
      if (Math.hypot(dx, dy) < 5) return
      turning.current = true
      e.currentTarget.setPointerCapture(e.pointerId)
      globe.current?.hold()
      setTip(null)
    }
    const other = [...hands.current].find(([id]) => id !== e.pointerId)?.[1]
    hands.current.set(e.pointerId, here)
    if (!other) globe.current?.turn(dx, dy, (here.t - before.t) / 1000)
    else if (whole) {
      const apart = (p: { x: number; y: number }) => Math.max(20, Math.hypot(p.x - other.x, p.y - other.y))
      globe.current?.zoom(apart(here) / apart(before))
    }
  }
  const up = (e: PointerEvent) => {
    const before = hands.current.get(e.pointerId)
    hands.current.delete(e.pointerId)
    if (hands.current.size === 0) globe.current?.release()
    if (!before || turning.current || e.type !== 'pointerup') return
    const { x, y } = spot(e)
    const name = globe.current?.placeAt(x, y)
    if (name) onPick?.({ kind: 'Place', name })
    else if (focus !== undefined) onPick?.(BESIDE)
  }
  // React listens to wheels without being able to stop the page from scrolling.
  useEffect(() => {
    const el = canvas.current!
    if (!whole) return
    const wheel = (e: WheelEvent) => {
      if (document.documentElement.scrollHeight > innerHeight + 1) return
      e.preventDefault()
      globe.current?.zoom(Math.exp(-clamp(e.deltaY, -120, 120) * (e.ctrlKey ? 0.012 : 0.0016)))
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [whole])

  const placeField = useField($meta?.places)
  const linkField = useField($meta?.links)
  const format = useFormat()
  const lines = tip ? linesOf(tip.row, tip.of === 'places' ? placeField : linkField, format, size) : []
  const waiting = $pending?.some((p) => p === 'places' || p === 'links')
  return (
    <div className="oaui-part globe" data-whole={whole || undefined}>
      {/* biome-ignore lint/a11y/noAriaHiddenOnFocusable: no key ever stops here, and the places are buttons below */}
      <canvas
        ref={canvas}
        aria-hidden="true"
        data-over={(tip?.of === 'places' && onPick !== undefined) || undefined}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onPointerLeave={() => setTip(null)}
      />
      <ul className="sr" aria-label={words.globe}>
        {focus !== undefined ? (
          <li>
            <button type="button" onClick={() => onPick?.(BESIDE)}>
              {words.whole}
            </button>
          </li>
        ) : null}
        {places.map(({ name }) => (
          <li key={name}>
            <button
              type="button"
              aria-pressed={name === focus}
              onFocus={() => setAt(name)}
              onBlur={() => setAt(undefined)}
              onClick={() => onPick?.({ kind: 'Place', name })}>
              {name}
            </button>
          </li>
        ))}
      </ul>
      {waiting ? <div className="globe-wait">{words.wait}</div> : null}
      {tip ? (
        <div className="globe-tip" style={{ left: tip.x, top: tip.y }}>
          <strong>{tip.title}</strong>
          {lines.map(([label, value]) => (
            <span key={label}>
              {label} <b>{value}</b>
            </span>
          ))}
        </div>
      ) : null}
    </div>
  )
}

const WORDS = {
  en: { globe: 'Places on the globe', whole: 'The whole earth', wait: 'Reading the data …' },
  'zh-CN': { globe: '地球上的地点', whole: '看全球', wait: '正在取数…' },
}

type RowOfPlace = Place & { row: Row }
function placesFrom(rows: Row[], size: string | undefined): RowOfPlace[] {
  const list = rows.filter((r) => typeof r.name === 'string' && Number.isFinite(r.lng) && Number.isFinite(r.lat))
  const value = (r: Row) => (size === undefined ? Number.NaN : Number(r[size]))
  const most = Math.max(...list.map((r) => value(r) || 0), 0)
  return list.map((row, i) => ({
    name: row.name,
    at: unit(row.lng, row.lat),
    // Without a word about it, the first ones count as the most important ones.
    weight: most > 0 ? clamp((value(row) || 0) / most, 0, 1) : 1 - i / list.length,
    row,
  }))
}
function linksFrom(rows: Row[], places: Place[]): Link[] {
  const known = new Map(places.map((place) => [place.name, place]))
  return rows.flatMap((row) => {
    const [source, target] = [known.get(row.source), known.get(row.target)]
    if (!source || !target || source === target) return []
    const progress = Number.isFinite(row.progress) ? clamp(row.progress / 100, 0, 0.99) : undefined
    return [{ source, target, progress, row }]
  })
}

/**
 * Where to look: at one place, at the middle of a few that are close together, or, with null, all
 * the way round. In a panel the ball stays whole, as its edges would be cut off there.
 */
function goalOf(places: Place[], links: Link[], name: string | undefined, whole: boolean): View | null {
  const linked = new Set(links.flatMap((l) => [l.source, l.target]))
  const shown = linked.size ? places.filter((place) => linked.has(place)) : places
  const middle = shown.length > 1 ? middleOf(shown.map((place) => place.at)) : null
  const one = places.find((place) => place.name === name)
  const zoom = (by: number) => (whole ? clamp(by, 1, 1.5) : 1)
  if (middle && middle.reach < 1 && (!one || shown.includes(one)))
    return { ...lngLat(middle.at), zoom: zoom(0.62 / Math.sin(middle.reach)) }
  if (!one) return null
  // Not quite in the middle, or the north would no longer be up.
  const { lng, lat } = lngLat(one.at)
  return { lng, lat: lat * 0.85, zoom: zoom(1.14) }
}

/** What the page says about a place or a plane: the most telling fields that have a name for people. */
function linesOf(row: Row, field: ReturnType<typeof useField>, format: Format, size: string | undefined) {
  const keys = Object.keys(row).filter((k) => typeof row[k] === 'number' && !['lng', 'lat', 'progress'].includes(k))
  return (size && keys.includes(size) ? [size, ...keys.filter((k) => k !== size)] : keys)
    .slice(0, 4)
    .map((k) => [field(k)?.label ?? k, format.unit(row[k], field(k)?.unit)] as const)
}

/** How much larger the letters of this page are than usual. */
const letters = () => parseFloat(getComputedStyle(document.documentElement).fontSize) / 16

/** A canvas cannot read the variables of the theme, so something else in the page has to. */
function coloursOf(canvas: HTMLCanvasElement): Colours {
  const probe = document.createElement('span')
  probe.hidden = true
  canvas.parentElement!.append(probe)
  const read = (name: string): Colour => {
    probe.style.color = `var(--color-${name})`
    const [r = 0, g = 0, b = 0] = (getComputedStyle(probe).color.match(/[\d.]+/g) ?? []).map(Number)
    return [r, g, b]
  }
  const colours = {
    paper: read('background-card'),
    ink: read('text-primary'),
    land: read('data-categorical-blue'),
    way: read('data-categorical-orange'),
  }
  probe.remove()
  return colours
}

/** Keeps the canvas going, outside of React: it has a new picture for every frame of the screen. */
function start(canvas: HTMLCanvasElement, whole: boolean) {
  const painter = new Painter(canvas, coloursOf(canvas), getComputedStyle(canvas).fontFamily, whole ? 1.34 : 1.14)
  const camera = new Camera(20)
  const fleet = new Fleet()
  const still = matchMedia('(prefers-reduced-motion: reduce)')
  let places: RowOfPlace[] = []
  let focus: string | undefined
  let goal: View | null = null
  let covered = BARE
  let over: string | undefined
  let looked: string | undefined
  let called: string | undefined
  let [width, height] = [0, 0]
  let ball: ReturnType<typeof middle> | undefined
  let [frame, before, visible, fresh] = [0, 0, true, true]
  if (whole && last) camera.view = { ...last }

  /** The middle of what can be seen, half of its height, and how large the ball is without any zoom. */
  function middle() {
    const [w, h] = [width - covered.left - covered.right, height - covered.top - covered.bottom]
    // On a whole screen it reaches down behind what stands below it. In a panel it needs room for its shade.
    const radius = Math.max(20, whole ? Math.min(w * 0.48, h * 0.53) : Math.min(w, h) * 0.43)
    return { x: covered.left + w / 2, y: covered.top + h / 2, room: h / 2, radius }
  }
  /** The ball as it is now. What the camera looks at is in the middle of what can be seen, not of the ball. */
  const shown = () => {
    const { lng, lat, zoom } = camera.view
    const { x, y, room, radius } = ball ?? middle()
    const low = sink(radius * zoom, room)
    const view = { lng, lat: lat - (Math.asin(low) * 180) / Math.PI, zoom }
    return { view, x, y: y + low * radius * zoom, radius }
  }
  const paint = (now: number) => {
    frame = 0
    // Sixty pictures a second are enough, also on a screen that could show twice as many.
    if (before && now - before < 12.5) return wake()
    const seconds = before ? Math.min(0.1, (now - before) / 1000) : 0
    before = now
    const calm = still.matches
    camera.step(seconds, calm || over !== undefined)
    const to = middle()
    if (!ball || calm) ball = to
    else {
      const share = 1 - Math.exp(-seconds * 5)
      for (const k of ['x', 'y', 'room', 'radius'] as const) ball[k] += (to[k] - ball[k]) * share
    }
    for (const name of fleet.step(seconds, focus, !calm)) {
      const place = places.find((p) => p.name === name)
      if (place && name === focus) painter.land(place.at)
    }
    const calls = places.find((p) => p.name === called)
    if (calls && !calm) painter.land(calls.at)
    painter.paint({
      ...shown(),
      places,
      fleet,
      focus,
      over: over ?? looked,
      room: [covered.left, covered.top, width - covered.right, height - covered.bottom],
      scale: letters(),
      seconds,
      calm,
    })
    if (whole) last = { ...camera.view }
    if (!calm || !camera.rests) wake()
  }
  const wake = () => {
    if (!frame && visible && width && height) frame = requestAnimationFrame(paint)
  }
  /** After a pause the clock starts anew. Otherwise everything would jump. */
  const again = () => {
    if (!frame) before = 0
    wake()
  }

  const size = new ResizeObserver(() => {
    const ratio = Math.min(devicePixelRatio || 1, 3)
    ;({ clientWidth: width, clientHeight: height } = canvas)
    if (!width || !height) return
    painter.resize(width, height, ratio)
    ball = undefined
    again()
  })
  size.observe(canvas)
  const sight = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting
    again()
  })
  sight.observe(canvas)
  const forget = onThemeChange(() => {
    painter.wear(coloursOf(canvas), getComputedStyle(canvas).fontFamily)
    again()
  })
  still.addEventListener('change', again)

  const nearest = (x: number, y: number, spots: { at: Vec; found: () => void }[], reach: number) => {
    const ball = shown()
    const turned = facing(ball.view.lng, ball.view.lat)
    const radius = ball.radius * ball.view.zoom
    let best = reach * letters()
    let found: (() => void) | undefined
    for (const spot of spots) {
      const v = turned(spot.at)
      if (isBehind(v)) continue
      const off = Math.hypot(ball.x + v[0] * radius - x, ball.y + v[1] * radius - y)
      if (off < best) [best, found] = [off, spot.found]
    }
    found?.()
  }
  const placeAt = (x: number, y: number) => {
    const ball = shown()
    let name: string | undefined = painter.nameAt(x - ball.x, y - ball.y)
    if (!name)
      nearest(
        x,
        y,
        places.map((place) => ({ at: place.at, found: () => (name = place.name) })),
        16,
      )
    return name
  }

  return {
    show(nextPlaces: RowOfPlace[], links: Link[], nextFocus: string | undefined, nextGoal: View | null) {
      places = nextPlaces
      focus = nextFocus
      goal = nextGoal
      fleet.set(links)
      // The first look is where it should be. After that it flies there.
      camera.aim(goal, still.matches || (fresh && !last && places.length > 0))
      if (places.length) fresh = false
      again()
    },
    cover(next: Covered) {
      covered = next
      again()
    },
    look(name: string | undefined) {
      looked = name
      again()
    },
    call(name: string | undefined) {
      called = name
      again()
    },
    hold() {
      camera.hold()
      again()
    },
    turn(dx: number, dy: number, seconds: number) {
      const degrees = 180 / Math.PI / (shown().radius * camera.view.zoom)
      camera.turn(-dx * degrees, dy * degrees, seconds)
      again()
    },
    zoom(by: number) {
      camera.zoom(by)
      again()
    },
    release: () => camera.release(),
    placeAt,
    tipAt(x: number, y: number): Tip | null {
      const name = placeAt(x, y)
      let tip: Tip | null = null
      const place = places.find((p) => p.name === name)
      if (place) tip = { x, y, title: place.name, row: place.row, of: 'places' }
      else
        nearest(
          x,
          y,
          fleet.planes
            .filter((plane) => plane.bright > 0.5 && plane.gone > 0 && plane.gone < 1)
            .map((plane) => ({
              at: along(plane.path, plane.gone),
              found: () =>
                (tip = { x, y, title: `${plane.source} → ${plane.target}`, row: plane.row as Row, of: 'links' }),
            })),
          14,
        )
      if (over !== name) {
        over = name
        again()
      }
      return tip
    },
    stop() {
      cancelAnimationFrame(frame)
      frame = -1 // nobody can wake it any more
      size.disconnect()
      sight.disconnect()
      still.removeEventListener('change', again)
      forget()
    },
  }
}
