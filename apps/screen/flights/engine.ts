import { onThemeChange } from '@openagentui/react'
import type { Covered } from '../src/frame.tsx'
import { Camera, sink, type View } from './camera.ts'
import { Fleet, type Link, type Place } from './fleet.ts'
import { along, type Colour, type Colours, Painter } from './paint.ts'
import { clamp, facing, isBehind, lngLat, middleOf, unit, type Vec } from './sphere.ts'

/**
 * The earth on a canvas, outside of React: it has a new picture for every frame of the screen. The component in Globe.tsx
 * and the small one on a phone hand over what there is, and what a hand does.
 */

export type Row = Record<string, any>
export const BARE: Covered = { left: 0, right: 0, top: 0, bottom: 0 }
export interface Tip {
  x: number
  y: number
  title: string
  row: Row
  of: 'places' | 'links'
}

/** Where the last one on a whole screen was looked at from. The next one goes on from there. */
let last: View | undefined

export type RowOfPlace = Place & { row: Row }
export function placesFrom(rows: Row[], size: string | undefined): RowOfPlace[] {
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
export function linksFrom(rows: Row[], places: Place[]): Link[] {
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
export function goalOf(places: Place[], links: Link[], name: string | undefined, whole: boolean): View | null {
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

export type Earth = ReturnType<typeof startGlobe>
/** Keeps the canvas going. With `led`, it never turns by itself, as it does what another one does. */
export function startGlobe(canvas: HTMLCanvasElement, whole: boolean, led = false) {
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
    // One that is led has room for the zoom of the other one, too.
    const radius = Math.max(20, whole ? Math.min(w * 0.48, h * 0.53) : Math.min(w, h) * (led ? 0.38 : 0.43))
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
    camera.step(seconds, calm || led || over !== undefined)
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
    /** Where it is looked at from, and to be looked at from there: for whoever turns it from elsewhere. */
    view: (): View => ({ ...camera.view }),
    follow(to: View) {
      camera.follow(to)
      again()
    },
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
