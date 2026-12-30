/** Colours as a browser computes them, and what charts mix from them. A canvas knows neither variables nor `color-mix`. */
export type Rgb = readonly [number, number, number]

export const rgb = (color: string): Rgb => (color.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number) as unknown as Rgb
export const css = (c: Rgb) => `rgb(${c.join(', ')})`
export const mixed = (a: Rgb, b: Rgb, part: number) =>
  a.map((v, i) => Math.round(v + (b[i] - v) * part)) as unknown as Rgb

/** The colours of a theme for groups, in the order in which they are given out. */
export const SERIES = ['blue', 'orange', 'teal', 'brown', 'pink', 'green', 'purple', 'red'].map(
  (name) => `--color-data-categorical-${name}`,
)

/**
 * A theme has eight colours for groups. A ninth group would get the first one again, and in a pie stand right beside it.
 * So after the eight come their pale ones, and then their deep ones. Of these, nobody takes one for the colour it is made of.
 */
export const paletteOf = (colors: readonly string[], paper: string, ink: string): string[] => [
  ...colors,
  ...[paper, ink].flatMap((to) => colors.map((color) => css(mixed(rgb(color), rgb(to), 0.4)))),
]

/** The colour that every name wore last, as its place in the palette. Those that are in the chart now stand at the end. */
export type Worn = Map<string, number>

/** So many names that are gone are remembered. A wall runs for weeks, and there may be a new number in every name. */
const GONE = 100

/**
 * The library gives the first colour to the first name. So two names swap their colours when one overtakes the other, and
 * all of them change when a filter takes the first one away. Here a name keeps its colour, and gets it back when it was
 * away, unless somebody else wears it by then. New names take what is free.
 */
export function colorsFor(names: readonly string[], worn: Worn, palette: readonly string[]): string[] {
  const here = new Set(names)
  const wearers = palette.map(() => 0)
  const most = Math.ceil(here.size / palette.length) // where there are more names than colours, some have to share
  const now: Worn = new Map()
  const wear = (name: string, color: number) => {
    now.set(name, color)
    wearers[color]++
  }
  // Two that were never there together may have worn the same. It belongs to the one who wore it last.
  for (const [name, color] of [...worn].reverse()) if (here.has(name) && wearers[color] < most) wear(name, color)
  for (const name of here) if (!now.has(name)) wear(name, wearers.indexOf(Math.min(...wearers)))
  for (const [name, color] of now) {
    worn.delete(name)
    worn.set(name, color)
  }
  for (const name of worn.keys()) {
    if (worn.size <= here.size + GONE) break
    worn.delete(name)
  }
  return names.map((name) => palette[now.get(name)!])
}

/** What a kind of chart tells apart by colour, where it is not the group. */
const COLORED: Record<string, string[]> = {
  pie: ['category'],
  funnel: ['category'],
  treemap: ['name'],
  sankey: ['source', 'target'],
}

/** Tells the library which name has which colour. The names keep their order, and with it their places in the legend. */
export function colorByName(
  options: any,
  { type, data }: { type: string; data: readonly Record<string, unknown>[] },
  worn: Worn,
  palette: readonly string[],
) {
  const keys = COLORED[type] ?? ['group']
  const names = [...new Set(keys.flatMap((key) => data.map((d) => d[key])))].filter((name) => name !== undefined)
  if (!names.length) return
  const colors = { domain: names, range: colorsFor(names as string[], worn, palette) }
  for (const part of [options, ...(options.children ?? [])])
    if (part.scale?.color?.range) part.scale = { ...part.scale, color: { ...part.scale.color, ...colors } }
}
