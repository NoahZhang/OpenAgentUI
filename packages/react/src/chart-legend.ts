/**
 * The legend of a chart. Its names and the arrows to its other pages get their room, also with large letters. And what
 * somebody has switched off in it stays off when the data change, the size or the colours: the library begins every drawing
 * with a new chart, and so with everything in it.
 */
import { APART, type Box, legendRows, PAGER, type RingRoom, ROWS, type Ruler, scaleOf, TO_PLOT } from './chart-room.ts'

interface Letters {
  fontSize: number
  fontFamily: string
}

/**
 * The arrows to the other pages, and the number between them, grow with the letters. No theme gets that far. The library
 * puts them side by side, but above each other when the legend stands beside the picture.
 */
function pagerFor({ fontSize, fontFamily }: Letters, stacked = false) {
  const k = scaleOf(fontSize)
  const { arrow, number, between, away } = PAGER
  return {
    navButtonSize: arrow * k,
    navPageNumFontSize: number * k,
    navPageNumFontFamily: fontFamily,
    navControllerPadding: between * k,
    navControllerSpacing: (stacked ? away : away + arrow / 2) * k, // an arrow comes first, and has its middle there
  }
}

/**
 * A legend above a picture of this width: what the library has to know, how many rows it has at once, and how much of the
 * width it takes. The library makes a legend as wide as the widest of its rows, but forgets the last one. If that is even
 * wider, some names move to another page, though there is room for all. So here it gets the whole width.
 */
export function legendAbove(names: readonly string[], width: number, look: Letters, wide: Ruler) {
  const { rows, names: cut, width: taken, over } = legendRows(names, width, look.fontSize, wide)
  const said = new Map(names.map((name, i) => [name, cut[i]]))
  const k = scaleOf(look.fontSize)
  const color = {
    ...pagerFor(look),
    labelFormatter: (name: string) => said.get(name) ?? name,
    width: width - over,
    // It counts the rows with this one, and there also the last name of a row has a distance behind it.
    length: width + APART * k,
    // With the same distance for all letters, large numbers along the axis would touch the names.
    crossPadding: TO_PLOT * k,
  }
  return { color, rows: Math.min(rows.length, ROWS), width: taken }
}

/**
 * The legend of a ring, below it or beside it. `said` has the share behind each name. The library puts names and arrows in the
 * middle together, but it does not know how much width large arrows take from the names.
 */
export function legendOfRing(
  { position, size, over, away, items, between }: NonNullable<RingRoom['legend']>,
  said: ReadonlyMap<string, string>,
  box: Box,
  look: Letters,
) {
  const beside = position === 'right'
  return {
    ...pagerFor(look, beside),
    position,
    itemMarker: 'square',
    layout: { justifyContent: 'center' },
    labelFormatter: (name: string) => said.get(name) ?? name,
    itemWidth: (_: unknown, i: number) => items[i],
    colPadding: between,
    size,
    crossPadding: away,
    width: (beside ? size : box.width) - over,
    height: beside ? box.height : size, // beside the ring it may be a little higher than that
  }
}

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
