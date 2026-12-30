/**
 * Which row of its data a press on a chart means. The engine says what was hit, and often that is no shape with
 * a row of its own: letters lie on top of the shapes, names stand along an axis, and a line is one shape for all
 * of its rows, with the dots of the box at the mouse on top of it.
 */
import type { Box } from './chart-room.ts'

/** Pictures are trees of these. This is as much of them as is needed here. */
export interface Drawn {
  className?: string
  markType?: unknown
  parentNode?: Drawn | null
  /** Letters know their row, and the shape that they are about. A total is about several rows, and `whole` says so. */
  attributes?: {
    datum?: unknown
    pointerEvents?: unknown
    visibility?: unknown
    dependentElement?: Drawn
    whole?: unknown
  }
  __data__?: any
  /** Where its own coordinates begin. */
  getPosition?(): ArrayLike<number>
  getBounds?(): { min: ArrayLike<number>; max: ArrayLike<number> } | null
  getElementById?(id: string): Drawn | null
}

export interface Press {
  target?: Drawn | null
  offsetX: number
  offsetY: number
}

export interface Picture {
  /** What was drawn. Every item knows the number of its row as `$row`. */
  data: Record<string, any>[]
  /** All of its shapes. */
  shapes: readonly Drawn[]
  /** All letters on top of them. */
  letters?: readonly Drawn[]
  /** The names around a radar, in the order of its corners. */
  corners?: readonly string[]
  /** Whether areas are layers of one stack. Otherwise they lie on each other. */
  stacked?: boolean
}

/** A treemap keeps the row inside of a node of its tree. Flows lose it, but they are still counted in the same order. */
const rowOf = (datum: any): number | undefined =>
  datum?.$row ?? datum?.data?.$row ?? (datum?.source && datum.target ? datum.index : undefined)

const within = (thing: Drawn | null | undefined, kind: string) => {
  for (let at = thing; at; at = at.parentNode) if (at.className === kind) return at
}

/** Whether a place is on a word. The line from a note to its point belongs to the note, but not to its paper. */
const covers = (word: Drawn, x: number, y: number) => {
  const box = (word.getElementById?.('background') ?? word).getBounds?.()
  return !!box && x >= box.min[0] && x <= box.max[0] && y >= box.min[1] && y <= box.max[1]
}

/** With the box at the mouse come dots on the lines, which reach this far. They let the mouse through. */
const DOT = 5

/** Undefined where nothing with a row was hit, such as a legend, the numbers of an axis or empty space. */
export function pressedRow({ target, offsetX, offsetY }: Press, picture: Picture) {
  const { data, shapes, letters = [], corners = [], stacked } = picture
  // Some words let the mouse through, and then the engine does not say that they were hit. The last one lies on top.
  // The note of a mean has no row. There, whatever is below it counts. What was left out for want of room is still in the list.
  const through = ({ attributes: a }: Drawn) =>
    a?.pointerEvents === 'none' && a.visibility !== 'hidden' && rowOf(a.datum) !== undefined
  const word = letters.findLast((l) => through(l) && covers(l, offsetX, offsetY)) ?? within(target, 'label')
  if (word) return word.attributes?.whole ? undefined : rowOf(word.attributes?.datum)

  const shape = within(target, 'element')
  const own = shape?.__data__
  const row = own?.seriesIndex?.length > 1 ? undefined : rowOf(own?.data)
  if (row !== undefined) return row

  /** The scale of an axis or a legend. */
  const scale = String(within(target, 'component')?.__data__?.scales?.[0]?.name ?? '')
  if (scale === 'x') {
    const name = target?.parentNode?.__data__?.label
    const rows = new Set(data.filter((d) => name && (d.category ?? d.time) === name).flatMap((d) => rowOf(d) ?? []))
    // Several series may share a name. Then nobody can tell which row was meant.
    return rows.size === 1 ? [...rows][0] : undefined
  }

  // Names around a radar belong to it. Beside a chart with lines there is nothing to hit. A line that lets the mouse through
  // is only there for the box, see `boxOnLines`.
  const lines = shapes.filter(
    (s) => (s.markType === 'line' || s.markType === 'area') && s.attributes?.pointerEvents !== 'none',
  )
  if (!lines.length || !(within(target, 'plot') || scale.startsWith('position'))) return
  const plot = within(lines[0], 'plot')!
  const [left, top] = Array.from(plot.getPosition!())
  const x = offsetX - left
  const y = offsetY - top
  type Point = { along: number; across: number; row: number | undefined }
  /** Every point of a line: how far away it is along the axis and across. Around a radar, the axis runs in a circle. */
  const points = ({ __data__: line }: Drawn): Point[] => {
    if (line.seriesIndex)
      return line.seriesIndex.map((at: number, i: number) => ({
        along: Math.abs(line.points[i][0] - x),
        across: Math.abs(line.points[i][1] - y),
        row: rowOf(data[at]),
      }))
    const [midX, midY] = within(plot, 'view')!.__data__.coordinate.getCenter()
    const turn = (Math.atan2(x - midX, midY - y) / (2 * Math.PI) + 1) % 1
    // It ends at the corner where it began.
    return line.points.map(([px, py]: number[], i: number) => ({
      along: Math.abs(i - turn * corners.length),
      across: Math.abs(Math.hypot(px - midX, py - midY) - Math.hypot(x - midX, y - midY)),
      row: rowOf(data.find((d) => d.name === corners[i % corners.length] && (d.group || '') === line.data.group)),
    }))
  }
  /** First along the axis: that is how the tooltip finds it. */
  const nearest = (some: readonly Drawn[]): Point | undefined =>
    some
      .flatMap(points)
      .filter((p) => p.row !== undefined) // a layer of a stack goes on where it has no row
      .sort((a, b) => a.along - b.along || a.across - b.across)[0]
  const near = nearest(lines)
  if (!shape || !lines.includes(shape)) return near?.row
  // An area lights up under the mouse. Of another one that lies below it, only the dots are still to be seen.
  const onDot = near && Math.hypot(near.along, near.across) <= DOT
  if (shape.markType === 'area' && !stacked && onDot) return near.row
  // Whoever hits a line or an area means that one, with all of its parts: a layer has some above zero and some below.
  const groupOf = ({ __data__: line }: Drawn) => line.data?.group
  return nearest(lines.filter((line) => groupOf(line) === groupOf(shape)))?.row
}

/**
 * The library looks for a place for the box at the mouse before it writes into it for the first time. The next step of the
 * mouse puts that right, but a finger that rests makes none: near the edge, half of the box was cut off.
 */
export function boxInPlace(box: any, placed: WeakSet<object>): void {
  if (!box || placed.has(box)) return
  placed.add(box)
  box.timestamp = -1 // otherwise it waits, as it has just moved
  box.closeTransition(() => box.updatePosition())
}

/**
 * In columns, the box at the mouse is about the one that the mouse is over, wherever it is along them. Two things keep the
 * engine from that. In a stack it goes from the shape right under the mouse up to a column, and from a number there is no
 * way to one: so give it one. And a note is a shape to the engine. With one in the picture it only finds a column right
 * under the mouse, as if it were no chart of columns. Some kinds of shapes do not count there, so notes pass for one of those.
 */
export function boxOnColumns(options: any): void {
  const parts: any[] = [options, ...(options.children ?? [])]
  const toColumns = () => (numbers: Drawn[]) => {
    // What lies under a number may be another part of the stack. This name is an old one, and only read on that way.
    for (const number of numbers)
      Object.defineProperty(number, 'parent', { value: number.attributes?.dependentElement, configurable: true })
    return numbers
  }
  for (const part of parts)
    if (part.transform?.some((t: any) => t.type === 'stackY'))
      for (const numbers of part.labels ?? []) numbers.transform = [...(numbers.transform ?? []), { type: toColumns }]
  // The library makes its notes from functions. After every painting their shapes are here, and those of the columns.
  if (!parts.some((part) => typeof part.type === 'function')) return
  const asNotes = () => (words: Drawn[]) => {
    for (const { attributes } of words) {
      const shape = attributes?.dependentElement
      if (typeof shape?.markType === 'function') shape.markType = 'connector'
    }
    return words
  }
  options.labelTransform = [...(options.labelTransform ?? []), { type: asNotes }]
}

/**
 * The engine looks for the nearest point of every line, and puts a dot there, but it passes over a line once the mouse is
 * beyond its ends, and over one without places. So when all is drawn, every line that the box is about comes back to where it
 * began: such a line is asked everywhere, also where it has stopped before the others. If there are lines for the box alone,
 * the others lose their places. By then, they are drawn.
 */
const askLines = () => (view: { container: { getElementsByClassName(name: string): Drawn[] } }) => {
  const lines = view.container.getElementsByClassName('element').filter((shape) => shape.__data__.seriesX)
  const unseen = lines.filter((line) => line.attributes?.pointerEvents === 'none')
  for (const shape of lines) {
    const line = shape.__data__
    if (unseen.length && !unseen.includes(shape)) delete line.seriesX
    // `seriesIndex` says what the shape goes through. Letters and presses need it as it is.
    else
      for (const [key, all] of Object.entries(line))
        if (key.startsWith('series') && key !== 'seriesIndex' && Array.isArray(all)) line[key] = [...all, all[0]]
  }
  return () => {}
}
/** Then the engine calls it every time that it has drawn, also after a press on the legend. */
askLines.props = { reapplyWhenUpdate: true }

/**
 * In charts of lines and areas, the box at the mouse has one number of every line. A curve that runs back has several there.
 * And a layer of a stack can have several parts, with points that are made up. Then the box is about other lines, which nobody
 * sees: `levels` from chart-parts.ts. What is seen stays as it is drawn.
 */
export function boxOnLines(options: any, levels?: readonly Record<string, unknown>[]): void {
  const { interaction } = options
  // The crosshair is always right under the mouse, and would keep it from what is below: that lights up, and a press means it.
  const tooltip = { ...interaction?.tooltip, crosshairsPointerEvents: 'none' }
  options.interaction = { ...interaction, tooltip, askLines: { type: askLines } }
  if (!levels) return
  const marks: any[] = options.children
  const line = marks.find((mark) => mark.type === 'line')
  const { encode, scale, transform, style } = line
  const [number, ...others] = line.tooltip.items
  const placed = (d: { time: unknown; group?: unknown; place: number }, ...rest: unknown[]) => {
    const said = number(d, ...rest)
    // A number without a name gets that of its place, which stands above all of them already.
    return { ...said, name: !d.group && said.name === d.time ? ' ' : said.name, place: d.place }
  }
  const unseen = {
    type: 'line',
    data: levels,
    encode: { ...encode, series: 'level' },
    scale,
    // With notes, every mark is stacked by itself, and otherwise all of them at once.
    transform: transform?.filter((t: any) => t.type === 'stackY'),
    // Notes look for a place that is clear of all lines.
    style: { ...style, strokeOpacity: 0, pointerEvents: 'none', annotationIgnoreObstacle: true },
    animate: false,
    tooltip: { ...line.tooltip, items: [placed, ...others] },
  }
  // The engine would mix up marks that change places.
  options.children = [...marks.map((mark) => (mark === line ? { ...mark, tooltip: false } : mark)), unseen]
  tooltip.sort = ({ place }: { place: number }) => place
}

/** What the engine says when it shows the box at the mouse. A line in it is about a group, or a corner of a radar. */
export interface Shown {
  target?: Drawn | null
  offset: { x: number; y: number }
  data: { items: readonly { name?: unknown; about?: unknown; height?: number }[] }
}

/**
 * Where there is no room for the box at the mouse, the library puts it above or on the left, also if there is none either.
 * Then the edge of the chart cuts it off. If it is higher than the chart, only the lines around the one stay that a press
 * would pick, `at`.
 */
export function boxInside(
  box: any,
  room: Box,
  { offset, data: { items } }: Pick<Shown, 'offset' | 'data'>,
  at: () => { name?: unknown; group?: unknown; value?: any } | undefined,
): void {
  const element: HTMLElement = box.HTMLTooltipElement
  const lines = [...element.querySelectorAll('li')]
  const over = element.offsetHeight - room.height
  if (over > 0 && lines.length > 3) {
    const { name, group = '', value } = at() ?? {}
    // Along a curve there are several, and numbers that read the same are one line. So it is the nearest.
    const off = items.map(({ about, height = 0, ...d }) =>
      (about ?? d.name) === (name ?? group) ? Math.abs(height - value) : Number.POSITIVE_INFINITY,
    )
    const picked = off.indexOf(Math.min(...off))
    const fit = Math.max(3, lines.length - Math.ceil(over / (lines[1].offsetTop - lines[0].offsetTop)))
    const first = Math.max(0, Math.min(picked - Math.floor(fit / 2), lines.length - fit))
    const last = first + fit - 1
    if (first > 0) lines[first].textContent = '⋯'
    if (last < lines.length - 1) lines[last].textContent = '⋯'
    for (const [i, line] of lines.entries()) if (i < first || i > last) line.remove()
  }
  /** As near to its place as the edges allow. */
  const inside = (place: number, size: number, most: number) => {
    const edge = Math.max(0, Math.min(4, (most - size) / 2))
    return `${Math.max(edge, Math.min(place, most - size - edge))}px`
  }
  const { style, offsetWidth, offsetHeight } = element
  const left = Number.parseFloat(style.left)
  // Too wide for either side. In the left half, less of what is at the mouse gets covered from the right.
  style.left = inside(left < 0 && offset.x < room.width / 2 ? room.width : left, offsetWidth, room.width)
  style.top = inside(Number.parseFloat(style.top), offsetHeight, room.height)
}
