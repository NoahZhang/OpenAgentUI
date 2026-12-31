/** The two columns, by the names of their places. */
export const SIDES = ['Left', 'Right'] as const
export type Side = (typeof SIDES)[number]

/**
 * How large the two columns are, and what is in them, where somebody has said so: <Left width={28} rows="60:40">.
 * Both are in percent, so that the same document fits every screen. What it does not say is up to the page.
 */
export interface Sizes {
  /** How much of the screen the column takes. */
  width?: number
  /** How much of the column each thing in it takes, from the top. What is missing to 100 stays free at the bottom. */
  rows?: number[]
}

/** Percent of the screen. The scene needs what is left, and the numbers above it do, too. */
export const WIDTHS = { least: 14, most: 40, both: 60 }
/** Percent of the column. Below that, nobody can read what is in a panel. */
export const LOWEST = 10

const sum = (list: readonly number[]) => list.reduce((all, n) => all + n, 0)
const between = (least: number, n: number, most: number) => Math.min(Math.max(n, least), most)

/** Widths that leave room for the scene, whatever a document says. None at all is fine, for a column with nothing in it. */
export function widthsOf(left?: number, right?: number): { left?: number; right?: number } {
  const [l, r] = [left, right].map((w) => (w ? between(WIDTHS.least, w, WIDTHS.most) : w))
  const over = l && r ? Math.max(0, l + r - WIDTHS.both) / 2 : 0
  return { left: l && l - over, right: r && r - over }
}

/** Heights for as many things as there are in the column, or undefined where nobody has said anything about them. */
export function rowsOf(given: unknown, count: number): number[] | undefined {
  const said = String(given ?? '')
    .split(/[^\d.]+/)
    .map(Number)
    .filter((n) => n > 0)
  if (!said.length || !count) return undefined
  // "2:1" says how they compare, and fills the column.
  const scale = said.every((n) => n < LOWEST) ? 100 / sum(said) : 1
  // What came later, and has no height yet, gets as much as the others have.
  const usual = sum(said) / said.length
  return fit(Array.from({ length: count }, (_, i) => (said[i] ?? usual) * scale))
}

/** Whole numbers that are not more than the column together. */
export function fit(rows: readonly number[]): number[] {
  const all = sum(rows)
  const scale = Math.min(1, 100 / all)
  let [seen, given] = [0, 0]
  return rows.map((n) => {
    seen += n * scale
    // Rounded along the way, so that what is lost in one is not lost in all of them.
    const part = Math.round(seen) - given
    given += part
    return part
  })
}

/**
 * Without `count` of them from `at` on. The others share the room, or the column would end in the middle. For a single
 * one there is nothing left that it was compared with, so the page works out its height again.
 */
export function without(rows: readonly number[], at: number, count = 1): number[] {
  const rest = rows.toSpliced(at, count)
  return rest.length > 1 ? fit(rest.map((n) => (n * sum(rows)) / sum(rest))) : []
}

/** With more of them at `at`. Everybody else moves up for them, if there is no room left. */
export const withMore = (rows: readonly number[], at: number, more: readonly number[]): number[] =>
  fit(rows.toSpliced(at, 0, ...more))

/** What stands in the tag of the column. */
export const written = ({ width, rows }: Sizes): string =>
  `${width === undefined ? '' : ` width={${width}}`}${rows?.length ? ` rows="${rows.join(':')}"` : ''}`
