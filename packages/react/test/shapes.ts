/** Shapes the way the engine of the charts keeps them, so that its steps can be tested without a browser. */
import type { Area, Point } from '../src/chart-areas.ts'

export const area = (left: number, top: number, width: number, height: number): Area => ({
  left,
  right: left + width,
  top,
  bottom: top + height,
})

/** Where the plot begins. A label counts from there, and its box from the corner of the picture. */
export const CORNER = [30, 20] as const

export function shape(box: Area, more: Record<string, unknown> = {}, markType?: string) {
  const [left, top] = CORNER
  const attributes: any = { x: box.left - left, y: box.top - top, fontSize: 12, ...more }
  const { x, y } = attributes
  let d: unknown
  const getBounds = () => {
    const [dx, dy] = [attributes.x - x, attributes.y - y]
    return { min: [box.left + dx, box.top + dy], max: [box.right + dx, box.bottom + dy] }
  }
  const part = { attributes, getBounds, getAttribute: () => d, setAttribute: (_: string, to: unknown) => (d = to) }
  return {
    ...part,
    markType,
    style: attributes,
    attr: (to: object | string, value?: unknown) =>
      Object.assign(attributes, typeof to === 'string' ? { [to]: value } : to),
    getPosition: () => [attributes.x + left, attributes.y + top, 0],
    getElementById: () => part,
  }
}
export type Shape = ReturnType<typeof shape> & { __data__?: unknown }

/** A line in a chart. Its points count from the corner of the plot. */
export const lineOf = (points: readonly Point[], more: object = {}): Shape => ({
  ...shape(area(...CORNER, 0, 0), {}, 'line'),
  __data__: { points, ...more },
})

/** What a step gets from the engine. */
export const contextOf = (size: readonly [number, number], shapes: Record<string, Shape[]> = {}) => ({
  canvas: { document: { getElementsByClassName: (name: string) => shapes[name] ?? [] } },
  coordinate: { getSize: () => size },
})
