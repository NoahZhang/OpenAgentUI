/**
 * What somebody has switched off in the legend stays off when the data change, the size or the colours. The library begins
 * every drawing with a new chart, and so with everything in it.
 */

/** What is switched off in the legend of one chart, from one drawing to the next. */
export interface Off {
  /** Some of them may not be in the data at the moment. */
  names: Set<string>
  /** Whether the last press has left nothing. */
  all?: boolean
}

/** Whether some of these are switched off. Then the legend has to stay, or nobody could switch them on again. */
export const someOff = (names: Iterable<string>, off: Off) => [...names].some((name) => off.names.has(name))

/** What the library says after a press on the legend. Where nobody has pressed, there is no event of the browser. */
interface Switched {
  nativeEvent?: unknown
  data?: { values: readonly string[] }
}

interface Chart {
  on(event: string, heard: (e: Switched) => void): unknown
}

/** Draws a chart without what is switched off, and listens to what is pressed next. */
export function keepOff(chart: Chart, options: any, off: Off) {
  const parts: any[] = [options, ...(options.children ?? [])]
  const legends = parts.filter((part) => part.legend?.color)
  const mark = parts.find((part) => typeof part.encode?.color === 'string' && Array.isArray(part.data))
  if (!legends.length || !mark) return
  const names = [...new Set<string>(mark.data.map((d: Record<string, unknown>) => d[mark.encode.color]))]
  const on = names.filter((name) => !off.names.has(name))
  // Who switches off a line, and then asks for nothing but this line, wants to see it.
  if (on.length < names.length && (on.length || off.all)) {
    for (const part of legends) part.legend = { ...part.legend, color: { ...part.legend.color, defaultSelect: on } }
    // The library draws all of them first, and then once more without these. A movement would still end where the first one
    // has put things.
    for (const part of parts) if (part.animate) part.animate = false
  }
  const heard = ({ nativeEvent, data }: Switched) => {
    if (!nativeEvent) return
    const left = data?.values ?? names
    off.all = !left.length
    for (const name of names) {
      if (left.includes(name)) off.names.delete(name)
      else off.names.add(name)
    }
  }
  chart.on('legend:filter', heard)
  chart.on('legend:reset', heard)
}
