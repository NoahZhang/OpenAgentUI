/** Numbers in charts the way people write them in one language. The chart library leaves most of them as they are: "1234.5". */
import type { Box } from './chart-room.ts'
import { digitsFor, type Item } from './chart-together.ts'
import { areYears, type Format } from './format.ts'
import type { Words } from './words/index.ts'

type Row = Record<string, unknown>

/** Only a scatter plot can have years that are numbers. To other charts they are names. */
const yearsAlong = (side: string, data: unknown) => Array.isArray(data) && areYears(data.map((r) => r[side]))

/** Goes through the options that the library made for its engine, before that draws them. */
export function localNumbers(options: unknown, words: { series?: string; unit?: string }, format: Format): void {
  if (typeof options !== 'object' || options === null) return
  if (Array.isArray(options)) return options.forEach((o) => localNumbers(o, words, format))
  const o = options as Record<string, any>
  if (Array.isArray(o.tooltip?.items))
    o.tooltip.items = o.tooltip.items.map((item: any) => {
      if (typeof item !== 'function') {
        const say = yearsAlong(item.channel, o.data) ? String : format.number
        return { ...item, valueFormatter: (v: unknown) => say(v) }
      }
      return (d: Row, ...rest: unknown[]) => {
        const r: { name: string; value: unknown } = item(d, ...rest)
        // Between two stages of a funnel there is a rate, and it is written already: "64.7%" of people, not "64.7% people".
        const written = typeof r.value === 'string' && !/^-?[\d.,]+$/.test(r.value)
        // With one series the library repeats the category here. Say what the number is instead.
        return {
          ...r,
          name: words.series && (r.name === d.category || r.name === d.time) ? words.series : r.name,
          value: written ? r.value : format.unit(r.value, words.unit),
          // For `boxInside`, which may have to leave out some lines.
          about: d?.group ?? '',
          height: d?.value,
        }
      }
    })
  for (const side of ['x', 'y']) {
    const axis = o.axis?.[side]
    // Names along an axis are text, and come out as they are.
    if (axis && typeof axis === 'object' && !yearsAlong(side, o.data))
      axis.labelFormatter = (_: unknown, i: number, all: unknown[]) => format.ticks(all)[i]
  }
  const digits = digitsFor(Array.isArray(o.data) ? o.data : [])
  for (const label of Array.isArray(o.labels) ? o.labels : [])
    if (typeof label.formatter === 'function') label.formatter = (v: unknown, d?: Item) => format.compact(v, digits(d))
  if (Array.isArray(o.children)) o.children.forEach((c) => localNumbers(c, words, format))
}

/** Notes in a chart, in the form that the library wants them. By itself it writes "Max Y: 3100", in every language. */
export function notes(
  mark: 'mean' | 'max' | 'min' | 'last' | undefined,
  data: readonly (Partial<Item> & { group?: unknown })[],
  { note }: Pick<Words, 'note'>,
  format: Format,
): { type: string; data?: { group: unknown }; label: string }[] | undefined {
  if (!mark || !data.length) return
  const digits = digitsFor(data)
  const values = data.map((d) => d.value as number)
  if (mark === 'last') {
    // Every series has its own end, and there its name says more than "last".
    const ends = new Map(data.map((d) => [d.group, format.number(d.value, digits(d))]))
    return [...ends].map(([group, value]) =>
      group === undefined
        ? { type: 'last', label: note('last', value) }
        : { type: 'last', data: { group }, label: `${group}: ${value}` },
    )
  }
  const value = {
    max: () => values.reduce((a, b) => Math.max(a, b)),
    min: () => values.reduce((a, b) => Math.min(a, b)),
    mean: () => values.reduce((a, b) => a + b) / values.length,
  }[mark]()
  const said = format.number(value, digits(data.find((d) => d.value === value)))
  return [{ type: { max: 'maxY', min: 'minY', mean: 'mean' }[mark], label: note(mark, said) }]
}

/**
 * A note turns all columns pale that it is not about. The numbers in them keep the letters that suit the full colour, as the
 * library does not know what is behind the chart and shows through now: white on almost white. What can be read next to the
 * columns can be read there too.
 */
export function numbersOnPale(options: any, ink: string): void {
  const choose = () => (numbers: any[]) => {
    for (const number of numbers) {
      const { dependentElement: column, stroke = 'none' } = number.attributes
      // Where they are larger than their column, they have an outline in its full colour, and that can be read anywhere.
      if (column?.attributes.opacity < 1 && stroke === 'none') number.attr('fill', ink)
    }
    return numbers
  }
  for (const part of [options, ...(options.children ?? [])])
    if (part.type === 'interval')
      for (const label of part.labels ?? []) label.transform = [...(label.transform ?? []), { type: choose }]
}

/**
 * Beside the axis, the crosshair writes where the mouse is. The library asks the scale how to, and a scale of numbers has
 * no answer: "2483.85" next to "2,400". A tenth of the way between two ticks is as exact as anybody can point.
 */
export function numbersBeside(scale: any, format: Format): void {
  if (typeof scale?.getTicks !== 'function') return
  scale.getFormatter = () => (v: number) => {
    const ticks: number[] = scale.getTicks()
    const part = Math.abs(ticks[1] - ticks[0]) / 10
    const at = part > 0 ? Math.round(v / part) * part || 0 : v
    const said = format.ticks([...ticks, at]).at(-1)!
    // The library takes a string that looks like a number for one, and writes it its own way again.
    return { toString: () => said }
  }
}

/** How far something has to move to stay clear of both edges. */
const inside = (from: number, to: number, room: number) => Math.max(4 - from, Math.min(0, room - 4 - to))

/**
 * These labels have letters of 11 pixels, however large the ones around them are. The library makes them when the mouse
 * comes for the first time, and after that only changes what they say and where they are. So once is enough.
 */
export function growBeside(crosshairs: Iterable<any>, k: number, room: Box, grown: WeakSet<object>): void {
  for (const line of crosshairs) {
    // Not `line.update`: it would leave the label as it is, and put a second one next to it.
    const label = line.attributes.tagLabelFontSize && line.querySelector('.crosshair-tag')
    if (!label || grown.has(label)) continue
    grown.add(label)
    const { labelFontSize: letters, padding, radius, text } = label.attributes
    const larger = [padding].flat().map((p: number) => p * k)
    label.update({ labelFontSize: letters * k, padding: larger, radius: radius * k })
    line.setText(text) // where it belongs follows from its size
    const { min, max } = label.getBounds()
    label.translate(inside(min[0], max[0], room.width), inside(min[1], max[1], room.height))
  }
}
