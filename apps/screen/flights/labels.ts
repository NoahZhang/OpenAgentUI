export type Point = readonly [x: number, y: number]
/** A name that wants to be written next to its place, in pixels. */
export interface Spot {
  name: string
  x: number
  y: number
  width: number
  height: number
  /** The more important one keeps its place where two of them meet. */
  weight: number
  /** The ways that begin or end there, as far as a name could reach. Planes on them would cover it. */
  ways?: readonly (readonly Point[])[]
}
/** Left, top, right, bottom. */
export type Box = [number, number, number, number]
export type Side = 'right' | 'left' | 'above' | 'below'
const SIDES: Side[] = ['right', 'left', 'above', 'below']

/** Where a name goes when it stands on this side of its place, `gap` away from the middle of it. */
export function boxAt({ x, y, width, height }: Spot, side: Side, gap: number): Box {
  const left = side === 'right' ? x + gap : side === 'left' ? x - gap - width : x - width / 2
  const top = side === 'above' ? y - gap - height : side === 'below' ? y + gap : y - height / 2
  return [left, top, left + width, top + height]
}
const meet = (a: Box, b: Box) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1]
/** Whether the straight line between two points comes through a box. */
function crosses(a: Point, b: Point, box: Box): boolean {
  let [from, till] = [0, 1]
  for (const i of [0, 1] as const) {
    const ends = [(box[i] - a[i]) / (b[i] - a[i]), (box[i + 2] - a[i]) / (b[i] - a[i])]
    from = Math.max(from, Math.min(...ends))
    till = Math.min(till, Math.max(...ends))
  }
  return from <= till
}
/** How many ways come that close to a name that a plane on them would touch it. */
function waysIn([left, top, right, bottom]: Box, ways: Spot['ways'] = [], wing: number): number {
  const box: Box = [left - wing, top - wing, right + wing, bottom + wing]
  return ways.filter((way) => way.some((point, i) => i > 0 && crosses(way[i - 1], point, box))).length
}

/**
 * Which names can be written, and on which side of their places, so that none covers another one
 * or a place, and as few ways as possible run through it. One that is there already only moves
 * when it has to, or to where nothing runs through it any more: names that jump from side to side
 * are harder to read than names that are missing.
 */
export function arrange(
  spots: readonly Spot[],
  before: ReadonlyMap<string, Side>,
  room: Box,
  gap: number,
): Map<string, Side> {
  const taken = spots.map(({ x, y }): Box => [x - gap * 0.6, y - gap * 0.6, x + gap * 0.6, y + gap * 0.6])
  const sides = new Map<string, Side>()
  const bonus = (spot: Spot) => spot.weight + (before.has(spot.name) ? 0.15 : 0)
  for (const spot of [...spots].sort((a, b) => bonus(b) - bonus(a))) {
    const was = before.get(spot.name)
    const free = SIDES.flatMap((side) => {
      const box = boxAt(spot, side, gap)
      const inside = box[0] >= room[0] && box[1] >= room[1] && box[2] <= room[2] && box[3] <= room[3]
      return inside && !taken.some((other) => meet(box, other))
        ? [{ side, box, ways: waysIn(box, spot.ways, gap * 0.3) }]
        : []
    }).sort((a, b) => a.ways - b.ways)
    const best = free[0]?.ways === 0 ? free[0] : undefined
    const same = free.find(({ side }) => side === was)
    const at = same && (same.ways === 0 || !best) ? same : free[0]
    if (!at) continue
    sides.set(spot.name, at.side)
    taken.push(at.box)
  }
  return sides
}
