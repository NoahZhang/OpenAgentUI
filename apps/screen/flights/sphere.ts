/** A direction from the middle of the earth: to 0° on the equator, to 90° east, to the north pole. */
export type Vec = readonly [x: number, y: number, z: number]

const RAD = Math.PI / 180
export const clamp = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v))

export const unit = (lng: number, lat: number): Vec => [
  Math.cos(lat * RAD) * Math.cos(lng * RAD),
  Math.cos(lat * RAD) * Math.sin(lng * RAD),
  Math.sin(lat * RAD),
]
export const lngLat = ([x, y, z]: Vec) => ({ lng: Math.atan2(y, x) / RAD, lat: Math.atan2(z, Math.hypot(x, y)) / RAD })

/** Between two places, in radians, as seen from the middle of the earth. */
export const angleBetween = (a: Vec, b: Vec) => Math.acos(clamp(a[0] * b[0] + a[1] * b[1] + a[2] * b[2], -1, 1))

/**
 * Turns the earth until lng, lat faces us. What comes out says where a place is in the picture:
 * to the right, down, and towards us, in radii of the ball.
 */
export function facing(lng: number, lat: number): (v: Vec) => Vec {
  const [ca, sa] = [Math.cos(lng * RAD), Math.sin(lng * RAD)]
  const [cb, sb] = [Math.cos(lat * RAD), Math.sin(lat * RAD)]
  return ([x, y, z]) => {
    const near = x * ca + y * sa
    return [y * ca - x * sa, near * sb - z * cb, near * cb + z * sb]
  }
}
/** Whether the ball is in front of something that was turned like this. */
export const isBehind = ([right, down, near]: Vec) => near < 0 && right * right + down * down < 1

/**
 * The shortest way between two places. It is lifted off the ground, and higher the longer it is.
 * And it keeps a little to the right, so that planes there and back do not meet head-on.
 */
export interface Way {
  angle: number
  at(share: number): Vec
}
export function wayBetween(a: Vec, b: Vec): Way {
  const angle = angleBetween(a, b)
  const lift = 0.05 + (0.2 * angle) / Math.PI
  const aside = 0.045 * Math.min(1, angle)
  // Between a place and itself, or the other end of the earth, no way is the shortest.
  const all = Math.max(Math.sin(angle), 1e-6)
  const right = [a[2] * b[1] - a[1] * b[2], a[0] * b[2] - a[2] * b[0], a[1] * b[0] - a[0] * b[1]]
  return {
    angle,
    at(share) {
      const [from, to] = angle < 1e-6 ? [1, 0] : [Math.sin((1 - share) * angle) / all, Math.sin(share * angle) / all]
      const middle = 4 * share * (1 - share)
      const on = (i: 0 | 1 | 2) => (a[i] * from + b[i] * to + (right[i] / all) * aside * middle) * (1 + lift * middle)
      return [on(0), on(1), on(2)]
    },
  }
}

/** Everything that lies at the same distance from a place, all the way round it. */
export function circleAround([x, y, z]: Vec, angle: number, steps = 60): Vec[] {
  const flat = Math.hypot(x, y) || 1e-9
  const east: Vec = [-y / flat, x / flat, 0]
  const north: Vec = [y * east[2] - z * east[1], z * east[0] - x * east[2], x * east[1] - y * east[0]]
  const [near, far] = [Math.cos(angle), Math.sin(angle)]
  return Array.from({ length: steps }, (_, i) => {
    const turn = (i / steps) * 2 * Math.PI
    const [e, n] = [Math.cos(turn) * far, Math.sin(turn) * far]
    return [x * near + east[0] * e + north[0] * n, y * near + east[1] * e + north[1] * n, z * near + north[2] * n]
  })
}

/** The middle of some places, and how far from it the furthest one is. Null when they lie all around the earth. */
export function middleOf(places: readonly Vec[]): { at: Vec; reach: number } | null {
  const sum = places.reduce<Vec>((s, v) => [s[0] + v[0], s[1] + v[1], s[2] + v[2]], [0, 0, 0])
  const length = Math.hypot(...sum)
  if (length < places.length * 0.2) return null
  const at: Vec = [sum[0] / length, sum[1] / length, sum[2] / length]
  return { at, reach: Math.max(...places.map((v) => angleBetween(at, v))) }
}
