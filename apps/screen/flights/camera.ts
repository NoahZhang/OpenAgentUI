import { clamp } from './sphere.ts'

/** What faces us, and how large the ball is next to its usual size. */
export interface View {
  lng: number
  lat: number
  zoom: number
}

/** Where to look when nothing in particular is asked for. Most of the land is north of the equator. */
const HOME = { lat: 24, zoom: 1 }
/** Degrees a second. The ground goes from west to east, as it does, and round once in three minutes and a half. */
const SPIN = -1.7
/** Seconds after somebody turned it before it goes on by itself. */
const REST = 5

/**
 * What the earth is looked at from. It turns slowly by itself, flies to where it is told to, and
 * belongs to whoever takes hold of it, until there is something new to fly to.
 */
export class Camera {
  view: View
  private speed: View = { lng: 0, lat: 0, zoom: 0 }
  private goal: View | null = null
  /** What somebody made of it. It lasts until there is another goal. */
  private own: { lat: number; zoom: number } | null = null
  private held = false
  private rest = 0

  constructor(lng: number) {
    this.view = { lng, ...HOME }
  }

  /** Null lets it turn, seen as usual. */
  aim(goal: View | null, instant: boolean) {
    const same = (['lng', 'lat', 'zoom'] as const).every((k) => goal?.[k] === this.goal?.[k])
    if (same && !instant) return
    if (!same) {
      this.own = null
      this.rest = 0
    }
    this.goal = goal
    if (!instant || this.own) return
    this.view = goal ? { ...goal } : { lng: this.view.lng, ...HOME }
    this.speed = { lng: 0, lat: 0, zoom: 0 }
  }

  hold() {
    this.held = true
    this.own = { lat: this.view.lat, zoom: this.view.zoom }
    this.speed = { lng: 0, lat: 0, zoom: 0 }
  }
  /** By degrees, and how fast that was, so that it can swing out. */
  turn(lng: number, lat: number, seconds: number) {
    const to = clamp(this.view.lat + lat, -75, 75)
    const smooth = (now: number, then: number) => now + (then - now) * 0.4
    this.speed.lng = smooth(this.speed.lng, lng / Math.max(seconds, 0.008))
    this.speed.lat = smooth(this.speed.lat, (to - this.view.lat) / Math.max(seconds, 0.008))
    this.view.lng = wrap(this.view.lng + lng)
    this.view.lat = to
    this.rest = REST
    this.own = { lat: to, zoom: this.view.zoom }
  }
  zoom(by: number) {
    const zoom = clamp((this.own?.zoom ?? this.view.zoom) * by, 0.8, 4)
    this.own = { lat: this.own?.lat ?? this.view.lat, zoom }
    this.rest = REST
  }
  release() {
    this.held = false
  }

  /** `still` while it should not turn by itself, because somebody looks closely. */
  step(seconds: number, still: boolean) {
    const { view, speed } = this
    if (this.held) {
      // A finger that rests before it lets go does not throw.
      const slower = Math.exp(-seconds / 0.08)
      speed.lng *= slower
      speed.lat *= slower
      return
    }
    this.rest = Math.max(0, this.rest - seconds)
    const zoom = this.own?.zoom ?? this.goal?.zoom ?? HOME.zoom
    ;[view.zoom, speed.zoom] = spring(view.zoom, speed.zoom, zoom, this.own ? 9 : 3, seconds)
    if (this.goal && !this.own) {
      const { lng, lat } = this.goal
      const near = view.lng + wrap(lng - view.lng) // the short way round
      ;[view.lng, speed.lng] = spring(view.lng, speed.lng, near, 3, seconds)
      ;[view.lat, speed.lat] = spring(view.lat, speed.lat, lat, 3, seconds)
    } else {
      const spin = this.goal || still || this.rest > 0 ? 0 : SPIN
      const soon = 1 - Math.exp(-seconds / 0.7)
      speed.lng += (spin - speed.lng) * soon
      view.lng += speed.lng * seconds
      if (this.own) {
        speed.lat += (0 - speed.lat) * soon
        view.lat = clamp(view.lat + speed.lat * seconds, -75, 75)
      } else [view.lat, speed.lat] = spring(view.lat, speed.lat, HOME.lat, 3, seconds)
    }
    view.lng = wrap(view.lng)
  }

  /** Whether nothing moves any more, so that nothing has to be drawn. */
  get rests(): boolean {
    return !this.held && Object.values(this.speed).every((v) => Math.abs(v) < 0.02)
  }
}

/**
 * A ball that is larger than the room for it hangs lower, so that its upper edge stays in view: by
 * how much of its radius. `room` is half of the height there is.
 */
export const sink = (radius: number, room: number) => clamp(1 - room / radius, 0, 0.32)

/** Longitudes begin again after 180. */
export const wrap = (lng: number) => ((((lng + 180) % 360) + 360) % 360) - 180

/** Goes to where it should be without ever swinging over, however long a step takes. */
export function spring(at: number, speed: number, to: number, pull: number, seconds: number): [number, number] {
  const off = at - to
  const fade = Math.exp(-pull * seconds)
  const push = (speed + pull * off) * seconds
  return [to + (off + push) * fade, (speed - pull * push) * fade]
}
