/** What goes around a radar: names of any kind, and lines whose group has no number for some corners, or for all but one. */
type Row = Record<string, unknown>
type Point = readonly number[]

/**
 * The library makes the names around a radar into the fields of a row, beside its own one, `group`, and those of the lines
 * into the fields of an object. So a corner called "group" was gone, "7" came before all others, "{1 + 1}" was a formula and
 * stood at 2, and with a line called "constructor" there was no picture. With a sign in front, a name is nothing but a name.
 */
export const asFields = (points: readonly Row[]): Row[] =>
  points.map((d) => ({ ...d, name: `#${d.name}`, group: `#${d.group ?? ''}` }))

/** Gives the lines their names back, for the legend and all that looks for them. A line that is the only one has none. */
export function nameLines(options: any): void {
  const [mark] = options.children
  mark.data = mark.data.map((line: Row) => ({ ...line, group: String(line.group).slice(1) }))
}

/** The names of the corners. In the mark, they stay fields. */
export const cornersIn = (mark: any): string[] => mark.encode.position.map((field: string) => field.slice(1))

/** Tells the corners of all lines apart. */
export const cornerOf = ({ group, name }: { group?: unknown; name?: unknown }) => JSON.stringify([group ?? '', name])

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
  const corners = cornersIn(mark)
  const real = new Set(data.map(cornerOf))
  mark.style = {
    ...mark.style,
    has: ({ group }: Row) => corners.map((name) => real.has(cornerOf({ group, name }))),
    shape:
      ({ has, shape: _, ...style }: any, { document }: any) =>
      (points: readonly Point[], { color }: Row) =>
        document.createElement('path', {
          style: { ...style, stroke: color, d: wayAround(points, has, style.lineWidth) },
        }),
  }
}
