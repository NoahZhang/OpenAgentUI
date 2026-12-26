import { type Vec, wayBetween } from './sphere.ts'

export interface Place {
  name: string
  at: Vec
  /** From 0 to 1, next to the most important one. */
  weight: number
}
export interface Link {
  source: Place
  target: Place
  /** From 0 to 1: how far its plane is when it is first seen. */
  progress?: number
  row: Record<string, unknown>
}
/** A plane on its way. It flies the same way again and again, in fast motion. */
export interface Plane {
  key: string
  source: string
  target: string
  row: Link['row']
  /** The whole way, in even steps, and how far it is around the earth. */
  path: Vec[]
  angle: number
  /** Of the whole way, how much is behind it. After 1 it has landed, and the last of its trail comes in. */
  gone: number
  /** How long the bright trail behind it is, and how fast it is, both as a share of the way. */
  trail: number
  speed: number
  /** From 0 to 1, while it appears, disappears, or is not what this is about. */
  shown: number
  bright: number
  /** It is not in the data any more. */
  over: boolean
}

export const STEPS = 48
/** Radians a second, and the fewest seconds that even the shortest way takes. */
const PACE = 0.045
const LEAST = 9

/**
 * The planes on the links. They stay where they are while the data around them changes: a link
 * that is still there keeps its plane, others come and go softly.
 */
export class Fleet {
  planes: Plane[] = []

  set(links: readonly Link[]) {
    const known = new Map(this.planes.map((plane) => [plane.key, plane]))
    const pairOf = (link: Link) => `${link.source.name}|${link.target.name}`
    const seen = new Map<string, number>()
    const all = new Map<string, number>()
    for (const link of links) all.set(pairOf(link), (all.get(pairOf(link)) ?? 0) + 1)
    // One after the other on the same way, or the trails of several would be one thick line.
    const trailOf = (angle: number, pair: string) =>
      Math.min(0.42, 0.55 / Math.max(angle, 0.1), 0.8 / (all.get(pair) ?? 1))
    const now = links.map((link, i): Plane => {
      const pair = pairOf(link)
      const n = seen.get(pair) ?? 0
      seen.set(pair, n + 1)
      const key = `${pair}|${n}`
      const old = known.get(key)
      known.delete(key)
      if (old) return Object.assign(old, { row: link.row, over: false, trail: trailOf(old.angle, pair) })
      const way = wayBetween(link.source.at, link.target.at)
      return {
        key,
        source: link.source.name,
        target: link.target.name,
        row: link.row,
        path: Array.from({ length: STEPS + 1 }, (_, step) => way.at(step / STEPS)),
        angle: way.angle,
        // Without a word about it they are spread out, or all of them would start and land at once.
        gone: link.progress ?? (0.31 + i * 0.6180339887) % 1,
        trail: trailOf(way.angle, pair),
        speed: 1 / Math.max(LEAST, way.angle / PACE),
        shown: 0,
        bright: 1,
        over: false,
      }
    })
    this.planes = [...now, ...[...known.values()].map((plane) => Object.assign(plane, { over: true }))]
  }

  /** Moves everything on, and says where somebody has landed. Without `moving` they stay where they are. */
  step(seconds: number, focus: string | undefined, moving: boolean): string[] {
    const landed: string[] = []
    const ease = (now: number, to: number, takes: number) =>
      moving ? now + Math.max(-seconds / takes, Math.min(seconds / takes, to - now)) : to
    for (const plane of this.planes) {
      plane.shown = ease(plane.shown, plane.over ? 0 : 1, 0.45)
      const mine = focus === undefined || plane.source === focus || plane.target === focus
      plane.bright = ease(plane.bright, mine ? 1 : 0, 0.5)
      if (!moving) continue
      const before = plane.gone
      plane.gone += plane.speed * seconds
      if (before < 1 && plane.gone >= 1 && !plane.over) landed.push(plane.target)
      if (plane.gone >= 1 + plane.trail) plane.gone = -0.03
    }
    if (this.planes.some((plane) => plane.over && plane.shown <= 0))
      this.planes = this.planes.filter((plane) => !plane.over || plane.shown > 0)
    return landed
  }
}
