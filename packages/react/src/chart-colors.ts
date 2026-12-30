/** Colours as a browser computes them, and what charts mix from them. A canvas knows neither variables nor `color-mix`. */
export type Rgb = readonly [number, number, number]

export const rgb = (color: string): Rgb => (color.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number) as unknown as Rgb
export const css = (c: Rgb) => `rgb(${c.join(', ')})`
export const mixed = (a: Rgb, b: Rgb, part: number) =>
  a.map((v, i) => Math.round(v + (b[i] - v) * part)) as unknown as Rgb

/**
 * A theme has eight colours for groups. A ninth group would get the first one again, and in a pie stand right beside it.
 * So after the eight come their pale ones, and then their deep ones. Of these, nobody takes one for the colour it is made of.
 */
export const paletteOf = (colors: readonly string[], paper: string, ink: string): string[] => [
  ...colors,
  ...[paper, ink].flatMap((to) => colors.map((color) => css(mixed(rgb(color), rgb(to), 0.4)))),
]
