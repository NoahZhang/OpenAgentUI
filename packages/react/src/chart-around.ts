/** Lines around a radar whose group has no number for some of the corners, or for all but one. */
type Row = Record<string, unknown>
type Point = readonly number[]

const ring = ([x, y]: Point, r: number) => `M${x - r},${y}a${r},${r} 0 1 0 ${2 * r},0a${r},${r} 0 1 0 ${-2 * r},0Z`

/** A dot that consists of nothing but a line, like all there is around a radar: a small ring within a larger one. */
const dot = (at: Point, width: number) => ring(at, 0.9 * width) + ring(at, 0.2 * width)

/**
 * The way of a line that is open where there is a corner that its group lacks. Straight on to the next one, it would cross
 * the axis between them near the middle, as if the number there were a low one. A corner without a neighbour is a dot, or
 * nobody would see it.
 */
export function wayAround(points: readonly Point[], has: readonly boolean[], width: number): string {
  const all = has.length
  const gap = has.indexOf(false)
  if (gap < 0) return all > 1 ? `M${points.slice(0, all).join('L')}Z` : dot(points[0], width)
  let way = ''
  let line: Point[] = []
  // From the first gap once around, so that no line is cut where the corners begin.
  for (let i = 1; i <= all; i++) {
    const at = (gap + i) % all
    if (has[at]) line.push(points[at])
    else {
      if (line.length) way += line.length > 1 ? `M${line.join('L')}` : dot(line[0], width)
      line = []
    }
  }
  return way
}

/** The engine draws no line that lacks a number. So it has one for every corner, and `data` knows which of them are real. */
export function openAround(options: any, data: readonly Row[]): void {
  const [mark] = options.children
  /** A line that is the only one has no name. */
  const corner = (group: unknown, name: unknown) => JSON.stringify([group ?? '', name])
  const real = new Set(data.map((d) => corner(d.group, d.name)))
  mark.style = {
    ...mark.style,
    has: ({ group }: Row) => mark.encode.position.map((name: string) => real.has(corner(group, name))),
    shape:
      ({ has, shape: _, ...style }: any, { document }: any) =>
      (points: readonly Point[], { color }: Row) =>
        document.createElement('path', {
          style: { ...style, stroke: color, d: wayAround(points, has, style.lineWidth) },
        }),
  }
}
