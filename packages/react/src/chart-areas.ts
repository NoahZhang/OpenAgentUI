/** Where things are in a picture, in pixels. Notes and numbers look for their places with these. */

export type Point = readonly [x: number, y: number]

export interface Area {
  left: number
  right: number
  top: number
  bottom: number
}

export const meet = (a: Area, b: Area, gap = 0) =>
  a.left < b.right + gap && b.left < a.right + gap && a.top < b.bottom + gap && b.top < a.bottom + gap

export const larger = (a: Area, by: number): Area => ({
  left: a.left - by,
  right: a.right + by,
  top: a.top - by,
  bottom: a.bottom + by,
})

export const between = (from: number, to: number, at: number) => Math.max(from, Math.min(to, at))

/** The smallest area around two others. */
export const around = (a: Area, b: Area): Area => ({
  left: Math.min(a.left, b.left),
  right: Math.max(a.right, b.right),
  top: Math.min(a.top, b.top),
  bottom: Math.max(a.bottom, b.bottom),
})

/** What lies between two points. */
export const span = ([x, y]: Point, [x2, y2]: Point): Area => ({
  left: Math.min(x, x2),
  right: Math.max(x, x2),
  top: Math.min(y, y2),
  bottom: Math.max(y, y2),
})

/** How much of a straight line is in an area. */
export function within([x, y]: Point, [x2, y2]: Point, { left, right, top, bottom }: Area): number {
  let [from, to] = [0, 1]
  for (const [at, by, low, high] of [
    [x, x2 - x, left, right],
    [y, y2 - y, top, bottom],
  ]) {
    if (!by && (at <= low || at >= high)) return 0
    from = Math.max(from, Math.min((low - at) / by, (high - at) / by))
    to = Math.min(to, Math.max((low - at) / by, (high - at) / by))
  }
  return Math.max(0, to - from) * Math.hypot(x2 - x, y2 - y)
}

/** Whether two straight lines cross. */
export function cross(a: Point, b: Point, c: Point, d: Point): boolean {
  const left = ([x, y]: Point, [x2, y2]: Point, [atX, atY]: Point) => (x2 - x) * (atY - y) > (y2 - y) * (atX - x)
  return left(a, b, c) !== left(a, b, d) && left(c, d, a) !== left(c, d, b)
}

/** The shapes here are the ones of the engine. */
export const seen = (shape: any) => shape.style.visibility !== 'hidden' && shape.getBounds()

export const areaOf = (shape: any): Area => {
  const { min, max } = shape.getBounds()
  return { left: min[0], right: max[0], top: min[1], bottom: max[1] }
}

/** Without the air above and below the letters. */
export function lettersOf(text: any): Area {
  const area = areaOf(text)
  const air = Math.max(0, (area.bottom - area.top - Number(text.attributes.fontSize)) / 2)
  return { ...area, top: area.top + air, bottom: area.bottom - air }
}

/** Labels count from the corner of the plot, and all others from the corner of the picture. */
export function cornerOf(label: any): Point {
  const [x, y] = label.getPosition()
  return [x - label.attributes.x, y - label.attributes.y]
}
