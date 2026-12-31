import { Chart as G2Chart, selectPlotArea } from '@antv/g2'
import { GPTVis } from '@antv/gpt-vis'
import type { FieldSpec } from '@openagentui/core'
import { useEffect, useMemo, useRef } from 'react'
import { asFields, cornersIn, nameLines, openAround } from '../chart-around.ts'
import { colorByName, paletteOf, rgb, SERIES, type Worn } from '../chart-colors.ts'
import { numbersApart, type Pen } from '../chart-columns.ts'
import { axesOf, type Cell, colorsOf, gridOf, nameIn, num, roomInGrid, rowsIn, text } from '../chart-grid.ts'
import { keepOff, legendAbove, legendOfRing, type Off, someOff } from '../chart-legend.ts'
import { endsBeside, noteOnLayer, notesOnLines } from '../chart-line-notes.ts'
import { type Bottom, type Names, namesBelow } from '../chart-names.ts'
import { notesApart } from '../chart-notes.ts'
import { growBeside, localNumbers, notes, numbersBeside, numbersOnPale } from '../chart-numbers.ts'
import { cornersOf, hasSeries, itemsOf, lonely, partsOf, pointsOf } from '../chart-parts.ts'
import { lendPen, measure, measureIn } from '../chart-pen.ts'
import { type Bar, drawPiles, notesOnPiles, type Piles, pilesOf } from '../chart-piles.ts'
import {
  boxInPlace,
  boxInside,
  boxOnColumns,
  boxOnLines,
  type Drawn,
  type Press,
  pressedRow,
  type Shown,
} from '../chart-press.ts'
import {
  type Box,
  funnelRoom,
  LETTERS,
  LINE,
  type Ruler,
  radarRoom,
  ringRoom,
  type TileName,
  TO_NAMES,
  TO_SLICE,
  tileName,
} from '../chart-room.ts'
import { addsUp, digitsIn, type Item, sayHow, sayHowAround } from '../chart-together.ts'
import { type PartExtras, useFormat, useSurface, useWords } from '../context.ts'
import type { Format } from '../format.ts'
import { onThemeChange } from '../theme-change.ts'
import { cancelIdle, whenIdle } from '../when-idle.ts'
import type { Words } from '../words/index.ts'
import { useField } from './origin.tsx'

export interface ChartProps extends PartExtras {
  type: 'column' | 'bar' | 'line' | 'area' | 'pie' | 'radar' | 'scatter' | 'heatmap' | 'funnel' | 'treemap' | 'sankey'
  data: Record<string, unknown>[]
  x?: string
  y?: string | string[]
  names?: string[]
  group?: string
  size?: string
  stack?: boolean
  title?: string
  unit?: string
  mark?: 'mean' | 'max' | 'min' | 'last'
  height?: 'sm' | 'md' | 'lg'
  onPick?: (row: Record<string, unknown>) => void
}

type Row = Record<string, unknown>

/** What a configuration says on top of what the library knows. */
interface Drawing {
  type: string
  annotations?: { type: string }[]
  stack?: boolean
  made?: Row[]
  times?: string[]
  layers?: string[]
  filled?: Row[]
  levels?: Row[]
}

/** Rows with the author's own field names in, the chart library's fixed names out. */
export function toConfig(
  p: ChartProps,
  field: (key: string) => FieldSpec<string> | undefined,
  words: Pick<Words, 'titled' | 'note'>,
  format: Format,
): Record<string, unknown> {
  const rows = rowsIn(p.data)
  const { x, ys } = axesOf(p)
  const nameOf = nameIn(p, field)
  const unitOf = (y: string) => field(y)?.unit
  const usable = (label: string) => itemsOf(p, label, nameOf).filter((r) => Number.isFinite(r.value))

  switch (p.type) {
    case 'column':
    case 'bar': {
      if (hasSeries(p)) {
        const { parts, made } = partsOf(p, nameOf, unitOf)
        const annotations = notes(p.mark, parts, words, format)
        return { type: p.type, data: parts, made, ...(p.stack ? { stack: true } : { group: true }), annotations }
      }
      const data = usable('category')
      const [y] = ys
      const adds = p.stack || addsUp(p.unit ?? unitOf(y), [y, nameOf(y, 0)])
      const piles = pilesOf(data as unknown as Bar[], rows, [x, y], adds)
      if (piles) return { type: p.type, ...piles, annotations: notesOnPiles(p.mark, piles, words, format) }
      return { type: p.type, data, annotations: notes(p.mark, data, words, format) }
    }
    case 'line':
    case 'area': {
      const { points, ...order } = pointsOf(p, nameOf, unitOf)
      const annotations = notesOnLines(p.mark, points, order.times, words, format)
      return { type: p.type, data: points, ...order, ...(p.stack ? { stack: true } : {}), annotations }
    }
    case 'pie':
    case 'funnel': {
      const { parts, made } = partsOf(p, nameOf, unitOf)
      // The library gives up on names from the ninth slice on, and says so nowhere.
      return { type: p.type, data: parts, made, ...(p.type === 'pie' ? { innerRadius: 0.62, label: true } : {}) }
    }
    case 'radar': {
      const { parts, made, filled } = cornersOf(p, nameOf, unitOf)
      // One scale for all axes, so distances can be compared, unless the numbers are worlds apart.
      const ofRow = new Map<number, number>()
      for (const { $row, value } of parts) ofRow.set($row, Math.max(ofRow.get($row) ?? 0, Math.abs(value)))
      const tops = [...ofRow.values()].filter(Boolean)
      return { type: 'radar', data: parts, made, filled, align: Math.max(...tops) / Math.min(...tops) < 8 }
    }
    case 'treemap':
      return { type: 'treemap', data: usable('name') }
    case 'heatmap': {
      const { cells, columns, rows, value, made } = gridOf(p, nameOf, unitOf)
      return { type: 'heatmap', data: cells, columns, rows, value, made }
    }
    case 'scatter':
      return {
        type: 'scatter',
        data: rows
          .map((r, at) => ({
            $row: at,
            x: num(r[x]),
            y: num(r[ys[0]]),
            ...(p.group ? { group: text(r[p.group]) } : {}),
            ...(p.size ? { size: num(r[p.size]) } : {}),
          }))
          .filter((r) => Number.isFinite(r.x) && Number.isFinite(r.y)),
        axisXTitle: words.titled(field(x)?.label ?? x, field(x)?.unit),
        axisYTitle: words.titled(nameOf(ys[0], 0), p.unit ?? unitOf(ys[0])),
      }
    case 'sankey':
      return {
        type: 'sankey',
        data: rows.map((r) => ({
          source: text(r.source),
          target: text(r.target),
          value: Number.isFinite(num(r.value)) ? num(r.value) : 1,
        })),
      }
  }
}

/**
 * GPT-Vis keeps the G2 chart it makes to itself, but draws it synchronously. Catching it at
 * that moment is enough to give numbers the local format and to hear clicks. What the chart
 * cannot draw, such as flows that run in a circle, it only finds out later, and nobody listens.
 */
function whileDrawing(
  prepare: (chart: G2Chart) => void,
  draw: () => void,
  failed: (chart: G2Chart, err: unknown) => void,
) {
  const proto = G2Chart.prototype as unknown as Record<string, unknown>
  const had = Object.hasOwn(proto, 'render')
  const original = proto.render as (...a: unknown[]) => Promise<unknown>
  proto.render = function (this: G2Chart, ...a: unknown[]) {
    prepare(this)
    const done = original.apply(this, a)
    done.catch((err) => failed(this, err))
    return done
  }
  try {
    draw()
  } finally {
    if (had) proto.render = original
    else delete proto.render
  }
}

/** How wide words will be in a chart. */
function ruler(look: Look, weight = 400): Ruler {
  const font = `${weight} ${look.fontSize}px ${look.fontFamily}`
  return (line) => measure(line, font).width
}

function penFor(look: Look): Pen {
  return (text, letter) => {
    const font = `400 ${letter}px ${look.fontFamily}`
    // The tail of a comma may hang over what is below.
    const { actualBoundingBoxAscent: up, actualBoundingBoxDescent: down } = measure(text.replaceAll(',', ''), font)
    return { wide: measure(text, font).width, up, down }
  }
}

/** The names in the legend above a plot get the whole width that there is. */
function aboveThePlot(options: any, look: Look, width: number) {
  const parts: any[] = [options, ...(options.children ?? [])]
  const legends = parts.filter((part) => part.legend?.color)
  const mark = parts.find((part) => typeof part.encode?.color === 'string' && Array.isArray(part.data))
  if (!legends.length || !mark) return
  const names = [...new Set<string>(mark.data.map((d: Row) => String(d[mark.encode.color])))].filter(Boolean)
  const { color } = legendAbove(names, width, look, ruler(look))
  for (const part of legends) part.legend = { ...part.legend, color: { ...part.legend.color, ...color } }
}

/**
 * Names sit around a ring. The library makes the ring as large as its box and then pushes the names
 * back over their own lines, so measure them first and leave them the room. Where there is none, or something is switched
 * off, use a legend.
 */
function roomForNames(options: any, ring: any, look: Look, size: Box, off: Off) {
  const theirs = ring.labels?.[0]?.text
  if (typeof theirs !== 'function' || !Array.isArray(ring.data)) return
  // The library says "Oslo: 40%".
  const shareOf = (d: Row) => String(theirs(d)).slice(String(d.category).length + 2)
  const shares = new Map<string, string>(ring.data.map((d: Row) => [String(d.category), shareOf(d)]))
  const names = [...shares.keys()].filter(Boolean) // a legend leaves out the others
  const { free, line, legend } = ringRoom(names, size, look.fontSize, ruler(look), someOff(names, off))
  Object.assign(options, {
    marginTop: 0,
    marginRight: 0,
    marginBottom: 0,
    marginLeft: 0,
    paddingTop: free.top,
    paddingRight: free.right,
    paddingBottom: free.bottom,
    paddingLeft: free.left,
  })
  if (!legend) {
    const [connectorLength, connectorLength2, connectorDistance] = TO_SLICE
    Object.assign(ring.labels[0], {
      text: (d: Row) => `${d.category} ${shareOf(d)}`,
      // In two columns the names step aside for each other. Around the ring, the ones that touch are left out.
      position: 'spider',
      transform: [],
      labelHeight: line,
      connectorLength,
      connectorLength2,
      connectorDistance,
    })
    // The engine keeps a fifth of the radius free for names. They have their own room now.
    ring.coordinate = { ...ring.coordinate, outerRadius: 0.98 }
    return
  }
  ring.labels = []
  const said = new Map(names.map((name, i) => [name, `${legend.names[i]} ${shares.get(name)}`]))
  const color = legendOfRing(legend, said, size, look)
  for (const part of [options, ring]) part.legend = { color }
}

/** What stays free along the edges of a radar and of a funnel: letters and lines are a little wider than their measure. */
const EDGE = 2
const within = (size: Box): Box => ({ width: size.width - 2 * EDGE, height: size.height - 2 * EDGE })

/** As large a radar as its names leave room for, beside its legend or below it. */
function aroundRadar(options: any, look: Look, size: Box, format: Format) {
  const mark = options.children[0]
  const names = cornersIn(mark)
  if (!names.length || !mark.axis) return
  const legend = { width: 0, height: 0 }
  if (mark.legend?.color) {
    const groups = [...new Set<string>(mark.data.map((d: Row) => String(d.group)))]
    const { color, rows, width } = legendAbove(groups, size.width, look, ruler(look))
    legend.width = width
    legend.height = rows * look.fontSize * 1.9
    mark.legend = {
      ...mark.legend,
      color: { ...mark.legend.color, ...color, size: legend.height, crossPadding: 0 },
    }
  }
  const room = radarRoom(names, legend, size, look.fontSize, ruler(look, 500))
  Object.assign(options, {
    margin: EDGE,
    padding: 0,
    paddingTop: legend.height,
    insetTop: room.top - legend.height,
    insetBottom: room.bottom,
    insetLeft: room.side,
    insetRight: room.side,
  })
  mark.axis = Object.fromEntries(
    names.map((_, i) => {
      const key = `position${i || ''}`
      return [
        key,
        {
          ...mark.axis[key],
          title: room.names[i],
          important: { titleSpacing: room.gaps[i] }, // a theme would win otherwise
          // The outermost number would sit on top of the axis name, and nobody needs the zero in the middle.
          // In a small radar the others would sit on top of each other.
          labelFormatter: (v: unknown, at: number, all: unknown[]) => {
            const each = Math.ceil((look.fontSize * 1.1 * (all.length - 1)) / room.radius)
            return at > 0 && at < all.length - 1 && at % each === 0 ? format.compact(v) : ''
          },
        },
      ]
    }),
  )
}

/** The library writes the overall rate across the funnel, and all names on two lines and into their stage, whether they fit or not. */
function besideFunnel(options: any, look: Look, size: Box, format: Format) {
  const funnel = options.children?.find((part: any) => part.type === 'interval')
  const theirs = funnel?.labels?.[0]
  const rates = funnel?.labels?.at(-1)
  const data: Row[] = funnel?.data ?? []
  if (!data.length || typeof rates?.text !== 'function') return
  // Between two stages there is one rate, and it is the overall one.
  const connector = options.children.find((part: any) => part.type === 'connector')
  const overall = data.length > 2 ? String(connector?.labels?.[0]?.text ?? '') : ''
  const stages = data.map((d, i) => ({
    value: Math.max(0, Number(d.value) || 0),
    name: String(d.category),
    number: format.compact(d.value),
    rate: String(rates.text(d, i, data)),
  }))
  const room = funnelRoom(stages, overall, size, look.fontSize, ruler(look, 500))
  const grows = stages[0].value < stages[stages.length - 1].value
  const letters = {
    fontFamily: look.fontFamily,
    fontSize: look.fontSize,
    fontWeight: 500,
    lineHeight: look.fontSize * LINE,
    fillOpacity: 1,
  }
  const right = { textAlign: 'left', dx: room.gap, ...letters }
  funnel.labels = [
    { ...theirs, ...letters, text: (_: unknown, i: number) => (room.inside[i] ? room.said[i] : '') },
    {
      text: (_: unknown, i: number) => (room.inside[i] ? '' : room.said[i]),
      position: 'left',
      textAlign: 'right',
      dx: -room.gap,
      ...letters,
      fill: look.colorText,
    },
    // On the narrower side of the line between two stages. On the other one it would run into the stage.
    {
      ...rates,
      ...right,
      text: (_: unknown, i: number) => room.rates[i],
      style: undefined,
      textBaseline: grows ? 'bottom' : 'top',
      fontWeight: 400,
      fill: look.colorTextSecondary,
    },
    {
      text: (_: unknown, i: number) => (i === (grows ? 0 : data.length - 1) ? room.overall : ''),
      position: grows ? 'top-right' : 'bottom-right',
      ...right,
      fill: look.colorText,
    },
  ]
  funnel.style = { ...funnel.style, stroke: look.colorBackground }
  options.children = [funnel]
  Object.assign(options, { margin: EDGE, padding: 0, paddingLeft: room.left, paddingRight: room.right })
}

/** The library writes all names of a treemap in letters of ten pixels, and cuts them off where they do not fit: 片区23 became 片区2. */
function onTiles(options: any, look: Look) {
  const wide = ruler(look)
  const known = new Map<unknown, TileName>()
  const name = (d: any) => {
    let n = known.get(d)
    if (!n) {
      const tile = { width: d.x1 - d.x0, height: d.y1 - d.y0 }
      known.set(d, (n = tileName(String(d.path.at(-1)), tile, look.fontSize, wide)))
    }
    return n
  }
  options.style = {
    ...options.style,
    labelText: (d: unknown) => name(d).said,
    labelFontSize: (d: unknown) => name(d).letter,
    labelLineHeight: (d: unknown) => name(d).letter * LINE,
    labelFontFamily: look.fontFamily,
    labelWordWrap: false,
    labelPointerEvents: 'none', // or there is no box at the mouse where it stands on a name
  }
  // As in a pie, one line says all. Above it, the library would write the way to the tile: "root.片区23".
  options.tooltip = { ...options.tooltip, title: false }
}

/**
 * The library puts the names in the order in which they come first, gives a third of the box to a legend with handles, and
 * writes only those numbers that happen to fit. The colours are explained under the title instead.
 */
function onGrid(
  options: any,
  { data, columns, rows, value }: { data: Cell[]; columns: string[]; rows: string[]; value?: string },
  look: Look,
  size: Box,
  words: { series?: string; unit?: string },
  format: Format,
) {
  const mark = [options, ...(options.children ?? [])].find((part) => part.type === 'cell')
  if (!mark || !data.length) return
  // Numbers of one kind have the same digits. Without a common field, every row is a kind of its own.
  const kind = (c: Cell) => (value ? '' : c.row)
  const digits = new Map<string, number>()
  for (const c of data) digits.set(kind(c), Math.max(digits.get(kind(c)) ?? 0, digitsIn(c)))
  const number = (c: Cell) => format.compact(c.value, digits.get(kind(c)))
  const room = roomInGrid({ columns, rows }, data.map(number), size, look.fontSize, ruler(look))
  const { domain, range, inkOn } = colorsOf(
    data.map((c) => c.shade),
    { above: look.category10[0], below: look.category10[1], paper: look.colorBackground, ink: look.colorText },
  )
  const names = { title: false, line: false, tick: false, labelTextOverflow: '…', labelFill: look.colorText }
  Object.assign(options, {
    margin: 0,
    marginTop: 0,
    padding: 0,
    paddingLeft: room.left,
    paddingBottom: room.bottom,
  })
  Object.assign(mark, {
    encode: { ...mark.encode, color: 'shade' },
    legend: false,
    scale: {
      x: { ...mark.scale.x, domain: columns },
      y: { ...mark.scale.y, domain: rows },
      color: { type: 'linear', domain, range, nice: false },
    },
    axis: {
      x: {
        ...mark.axis.x,
        ...names,
        labelSpacing: look.fontSize * 0.4,
        labelWordWrap: !!room.wrap,
        labelWordWrapWidth: room.wrap,
        labelMaxLines: 2,
        tickFilter: (_: unknown, i: number) => room.named.has(i),
        transform: [],
      },
      y: { ...mark.axis.y, ...names, labelSpacing: room.space, labelWordWrapWidth: room.left - room.space },
    },
    labels: room.letter
      ? [
          {
            text: number,
            position: 'inside',
            fontFamily: look.fontFamily,
            fontSize: room.letter,
            fill: (c: Cell) => inkOn(c.shade),
            fillOpacity: 1,
            pointerEvents: 'none',
          },
        ]
      : [],
    style: {
      ...mark.style,
      insetLeft: room.gaps.across,
      insetRight: room.gaps.across,
      insetTop: room.gaps.down,
      insetBottom: room.gaps.down,
      radius: room.radius,
      // Else the ground shines through, and the ink was chosen for another colour.
      fillOpacity: 1,
    },
    tooltip: {
      title: (c: Cell) => `${c.row} · ${c.column}`,
      items: [(c: Cell) => ({ name: words.series ?? '', value: format.unit(c.value, c.unit ?? words.unit) })],
    },
    interaction: { ...mark.interaction, legendFilter: false },
  })
}

/**
 * How much room the names below a chart have, depends on the numbers beside it. The engine measures those first, so by the
 * time that it asks for the names, it has asked for all numbers.
 */
function alongBottom(axes: any[], bottom: Omit<Bottom, 'left'>, look: Look) {
  const wide = ruler(look)
  let numbers = 0
  let known: (Names & { all: readonly unknown[]; numbers: number }) | undefined
  const place = (all: readonly unknown[]) => {
    // It asks for one name after the other, and does so several times with lists of its own.
    const same =
      known && (known.all === all || (known.all.length === all.length && all.every((v, i) => v === known?.all[i])))
    if (known && same && known.numbers === numbers) {
      known.all = all
      return known
    }
    const room = { ...bottom, left: numbers && numbers + TO_NAMES }
    const found = namesBelow(all.map(String), room, look.fontSize, wide)
    // The engine draws a single line a little lower than the first one of several. So all have several, or none.
    const several = !found.upright && found.said.some((name) => name.includes('\n'))
    const said = found.said.map((name) => (several && name && !name.includes('\n') ? `${name}\n` : name))
    known = { ...found, said, all, numbers }
    return known
  }
  for (const axis of axes) {
    const { x, y } = axis
    if (y && typeof y === 'object') {
      const say = y.labelFormatter
      axis.y = {
        ...y,
        labelFormatter: (v: unknown, i: number, all: unknown[]) => {
          const said = String(say(v, i, all))
          numbers = Math.max(numbers, wide(said))
          return said
        },
      }
    }
    if (x && typeof x === 'object')
      axis.x = {
        ...x,
        labelFormatter: (_: unknown, i: number, all: unknown[]) => place(all).said[i],
        labelFontSize: () => known?.letter ?? look.fontSize,
        labelTransform: () => (known?.upright ? 'rotate(90)' : 'rotate(0)'),
        labelWordWrap: false,
        transform: [],
      }
  }
}

/**
 * The library takes the names along the axis, and what lies on what in a stack, in the order of the rows. If there are notes,
 * every mark has its own rows and stacks them by itself.
 */
function putInOrder(options: any, { times, layers, filled }: Drawing) {
  options.scale = { ...options.scale, x: { ...options.scale?.x, domain: times } }
  if (!layers) return
  const orderBy = (d: Row) => layers.indexOf(String(d.group))
  for (const part of [options, ...(options.children ?? [])]) {
    if (!part.transform?.some(isStack)) continue
    part.transform = part.transform.map((t: any) => (isStack(t) ? { ...t, orderBy } : t))
    if (!filled) continue
    Object.assign(part, { data: filled, encode: { ...part.encode, y: 'thick', series: 'part' } })
    noteOnLayer(part, filled)
  }
}

const isStack = (transform: { type: string }) => transform.type === 'stackY'

/** A single point makes no line and no area. The library has dots only where they are few, and beside areas with groups none. */
function dotsAlone(options: any, points: readonly Row[], look: Look) {
  const marks: any[] = options.children ?? []
  const line = marks.find((mark) => mark.type === 'line')
  const alone = lonely(points)
  if (!line || !alone.size || marks.some((mark) => mark.type === 'point')) return
  const { data, encode, scale, transform = [], style } = line
  const dots = {
    type: 'point',
    data,
    encode: { ...encode, size: 3.5 * Math.max(1, look.fontSize / LETTERS) },
    scale,
    // A stack needs all points to know how high this one is.
    transform: [...transform.filter(isStack), { type: 'filter', color: (group: string) => alone.has(group) }],
    // As a code for all of them, the shape would change the legend.
    style: { shape: 'point', lineWidth: 0, ...(style?.opacity && { opacity: style.opacity }) },
    state: { inactive: { fillOpacity: 0.24 } }, // like a line that the mouse is not on
    animate: false,
    tooltip: false,
  }
  options.children = [...marks, dots] // the engine would mix up marks that change places
}

const hasAxes = (type: string) => ['column', 'bar', 'line', 'area', 'scatter'].includes(type)

/** Small corrections to how the library lays charts out. A single mark sits in `children`, a view holds its own axes. */
function tighten(options: any, look: Look, size: Box, format: Format, drawing: Drawing, off: Off) {
  const { type, annotations, times = [], layers } = drawing
  const parts: any[] = [options, ...(options.children ?? [])]
  const axes = parts.map((part) => part.axis).filter((axis) => axis && typeof axis === 'object')
  // The marker for a line is a thin stroke, too small to tell colours apart.
  if (['line', 'area', 'radar'].includes(type))
    for (const part of parts)
      if (part.legend?.color) part.legend = { ...part.legend, color: { ...part.legend.color, itemMarker: 'square' } }
  if (type === 'radar') aroundRadar(options, look, within(size), format)
  if (type === 'funnel') besideFunnel(options, look, within(size), format)
  if (type === 'treemap') for (const part of parts) if (part.type === 'treemap') onTiles(part, look)
  // An area fades out in its own colour. The library's end is black without any strength, which leaves grey on white.
  if (type === 'area')
    for (const part of parts)
      if (part.type === 'area')
        part.style = {
          ...part.style,
          ...(part.style?.fill && {
            fill: `linear-gradient(-90deg, ${invisible(look.colorDefault)} 0%, ${look.colorDefault} 100%)`,
          }),
          // Notes may lie on it, only not on its line. Else they went to the other end of the chart.
          annotationIgnoreObstacle: true,
        }
  if (type === 'sankey') {
    // Flows in the data colour, light enough to follow where they cross.
    for (const part of parts)
      if (part.type === 'sankey')
        part.style = {
          ...part.style,
          nodeFillOpacity: 1,
          linkFill: look.colorDefault,
          linkFillOpacity: 0.26,
          labelFill: look.colorText,
          labelSpacing: 6,
        }
  }
  // Slices carry their names. A legend would say them again, and get in the way of the top one.
  if (type === 'pie')
    for (const part of parts) {
      part.legend = false
      if (part.style?.stroke) part.style = { ...part.style, stroke: look.colorBackground }
      if (part.labels) roomForNames(options, part, look, size, off)
    }
  if (type === 'column' || type === 'bar') {
    boxOnColumns(options)
    numbersOnPale(options, look.colorText)
    const said = numbersApart(
      options,
      type === 'bar',
      size,
      { letter: look.fontSize, ink: look.colorText, behind: look.colorBackground },
      penFor(look),
    )
    notesApart(options, size, look.fontSize, said)
  }
  if (!hasAxes(type)) return
  // The box around the chart already leaves room; the library would add its own on top.
  Object.assign(options, {
    marginTop: Math.max(8, look.fontSize / 2), // half of the highest number along the axis stands above it
    marginRight: options.marginRight ?? 8,
    marginBottom: type === 'scatter' ? 8 : 0,
    marginLeft: type === 'scatter' ? 12 : 0,
  })
  if (type === 'bar')
    for (const axis of axes) {
      // Numbers along the bottom run into each other in a narrow box. Rather fewer of them.
      if (axis.y && typeof axis.y === 'object')
        axis.y = { ...axis.y, transform: [{ type: 'hide', margin: [0, 6, 0, 6] }] }
      // Half a name says little. The library stops at 120 pixels, which is four letters when they are large.
      // Eleven Chinese ones are a bit wider than eleven times their size.
      if (axis.x && typeof axis.x === 'object')
        axis.x = { ...axis.x, labelWordWrapWidth: Math.max(24, Math.min(look.fontSize * 11.5, size.width * 0.4)) }
    }
  if (type !== 'column' && type !== 'line' && type !== 'area') return
  options.marginRight = 8
  const columns = type === 'column'
  const thick = parts.find((part) => part.type === 'interval')?.style?.columnWidthRatio ?? 0.9
  const beside = columns ? 1 - thick / 2 : type === 'line' ? 0.5 : 0
  if (!columns) {
    if (annotations?.[0]?.type === 'last')
      options.marginRight =
        endsBeside(
          options,
          { times, beside, layers, behind: look.colorBackground, off },
          size,
          look.fontSize,
          ruler(look),
        ) ?? 8
    notesApart(options, size, look.fontSize)
  }
  const legend = parts.some((part) => part.legend?.color) ? look.fontSize * 2 : 0
  const bottom = {
    columns,
    right: size.width - options.marginRight,
    beside,
    width: size.width,
    height: size.height - legend,
  }
  alongBottom(axes, bottom, look)
  if (columns) return
  // An area runs from edge to edge, so its first and last label have to lean inwards.
  const align =
    type === 'area'
      ? (_: unknown, i: number, { length }: unknown[]) =>
          length < 2 ? 'center' : i === 0 ? 'left' : i === length - 1 ? 'right' : 'center'
      : 'center'
  for (const axis of axes) if (axis.x && typeof axis.x === 'object') axis.x = { ...axis.x, labelTextAlign: align }
}

/** Whether a computed colour is a light one. `color-scheme` only says what a page could be. */
const light = (color: string) => {
  const [r, g, b] = rgb(color)
  return (r * 299 + g * 587 + b * 114) / 1000 > 128
}
const invisible = (color: string) => `rgba(${rgb(color).join(',')},0)`

/** Charts wear the page's theme. Canvas cannot read CSS variables, so resolve them here. */
function themeFrom(el: HTMLElement) {
  const css = getComputedStyle(el)
  const probe = document.createElement('span')
  probe.style.display = 'none'
  el.append(probe)
  const token = (name: string) => {
    probe.style.color = `var(${name})`
    return getComputedStyle(probe).color
  }
  const [paper, ink] = [token('--color-background-card'), token('--color-text-primary')]
  const palette = paletteOf(SERIES.map(token), paper, ink)
  const fontSize = Math.round(parseFloat(css.fontSize) * 0.86)
  // The library grows its letters, but not what goes with them. On a wall, lines were hairs and legends cut in half.
  const k = Math.max(1, fontSize / LETTERS)
  const theme = {
    id: 'openagentui',
    label: 'openagentui',
    baseTheme: light(ink) ? 'dark' : 'default',
    tokens: {
      colorDefault: palette[0],
      colorBackground: paper, // the gaps between slices
      colorSurface: token('--color-background-popover'),
      colorText: ink,
      colorTextSecondary: token('--color-text-secondary'),
      colorStroke: token('--color-border-emphasized'),
      category10: palette,
      category20: palette,
      fontFamily: css.fontFamily,
      fontSize,
      radius: 3 * k,
      ...(k > 1 ? { lineHeight: Math.round(fontSize * 1.3) } : {}),
    },
    style: {
      backgroundColor: 'transparent',
      ...(k > 1
        ? {
            legend: { itemMarkerSize: 10 * k, colPadding: 22 * k },
            mark: { line: { lineWidth: 2.5 * k }, point: { size: 3.5 * k } },
          }
        : {}),
    },
  }
  probe.remove()
  return theme
}

type Look = ReturnType<typeof themeFrom>['tokens']

/** Charts are drawn before they come into sight, at least this far from it, in the page and in boxes that scroll. */
const AHEAD = '300px'

export default function ChartBody(props: ChartProps & { off: Off; worn: Worn }) {
  const box = useRef<HTMLDivElement>(null)
  const field = useField(props.$meta?.data)
  const format = useFormat()
  const say = useWords()
  const { language } = useSurface()
  const config = useMemo(() => toConfig(props, field, say, format), [props, field, say, format])
  const current = useRef(config)
  const pick = useRef<(at: unknown) => void>(() => {})
  pick.current = (at) => {
    const rows = [...rowsIn(props.data), ...((config.made as Row[] | undefined) ?? [])]
    const row = typeof at === 'number' ? rows[at] : undefined
    if (row) props.onPick?.(row)
  }
  const redraw = useRef<(delay: number) => void>(() => {})
  const print = JSON.stringify(config)
  const words = useRef<{ series?: string; unit?: string }>({})
  const y =
    props.type === 'heatmap'
      ? (config.value as string | undefined)
      : Array.isArray(props.y) && props.y.length > 1
        ? undefined
        : [props.y].flat()[0]
  words.current = {
    unit: props.unit ?? (y ? field(y)?.unit : undefined),
    series:
      y && ['column', 'bar', 'line', 'area', 'heatmap'].includes(props.type)
        ? (props.names?.[0] ?? field(y)?.label)
        : undefined,
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: the language of a surface never changes
  useEffect(() => {
    const el = box.current!
    let chart: GPTVis | null = null
    /** The picture in it. One that has been replaced may still fail, and then that is over. */
    let last: G2Chart | undefined
    let look: ReturnType<typeof themeFrom> | null = null
    let timer: ReturnType<typeof setTimeout> | undefined
    /** Whether somebody may be looking, once the browser has said so. */
    let near: boolean | undefined
    /** Whether the picture is behind, or not there yet. */
    let stale = true
    let size: string | undefined
    /** Takes the picture before away. It stays until the next one is there, or it would blink with every step of a new size. */
    let leave = () => {}
    const { off, worn } = props // they are always the same
    const fail = (err: unknown) => {
      console.error('[openagentui] chart', err)
      const broken = chart
      chart = null
      leave()
      const said = document.createElement('div')
      said.className = 'oaui-problem'
      said.textContent = say.broken
      el.replaceChildren(said)
      broken?.destroy()
    }
    const draw = () => {
      clearTimeout(timer)
      timer = undefined
      cancelIdle(draw)
      stale = false
      const { clientWidth: width, clientHeight: height } = el
      const now = `${width}x${height}`
      if (width < 40 || height < 40) {
        size ??= now
        return
      }
      // What has been there already does not come in once more, only because it gets another size.
      const still = chart !== null && now !== size
      if (!chart || still) {
        leave()
        const [gone, picture] = [chart, el.firstElementChild]
        let there = true // it may be told to go twice, and by then another one may be on its way out
        leave = () => {
          if (!there) return
          there = false
          gone?.destroy()
          picture?.remove()
        }
        look = themeFrom(el)
        const room = document.createElement('div')
        el.append(room)
        chart = new GPTVis({
          container: room,
          width,
          height,
          theme: look as never,
          locale: /^zh/i.test(language) ? 'zh-CN' : 'en-US',
        })
        size = now
      }
      try {
        const vis = chart
        const drawing = current.current as unknown as Drawing
        const data = current.current.data as Row[]
        const points = drawing.filled ?? data
        whileDrawing(
          (g2) => {
            last = g2
            measureIn(language)
            // By then the library has its canvas, and it has not measured anything yet.
            g2.on('beforerender', () => lendPen(g2.getContext().canvas!, language))
            const options = g2.options() as any
            localNumbers(options, words.current, format)
            if (drawing.type === 'radar') nameLines(options)
            const mouse: { row?: number } = {}
            const piles = current.current.several ? (current.current as unknown as Piles) : undefined
            if (piles) {
              const said = { ...words.current, total: say.total }
              const lying = current.current.type === 'bar'
              drawPiles(options, piles, lying, look!.tokens, { width, height }, said, format, mouse)
            }
            tighten(options, look!.tokens, { width, height }, format, drawing, off)
            if (current.current.type === 'heatmap')
              onGrid(options, current.current as never, look!.tokens, { width, height }, words.current, format)
            const { type, made, times, filled, levels } = drawing
            const items = data as unknown as Item[]
            if (times) {
              putInOrder(options, drawing)
              dotsAlone(options, points, look!.tokens)
            }
            if (type === 'radar') {
              if (filled) openAround(options, data)
              sayHowAround(options, items, say.together)
            } else if (made?.length) sayHow(options, say.together, times && items)
            if (times) boxOnLines(options, levels)
            if (!piles) colorByName(options, { type, data: points }, worn, look!.tokens.category10)
            if (hasAxes(type)) aboveThePlot(options, look!.tokens, width - options.marginLeft)
            keepOff(g2 as never, options, off)
            if (still) for (const part of [options, ...(options.children ?? [])]) part.animate = false
            g2.options(options)
            g2.on('afterpaint', () => g2.getContext().views?.forEach((view) => numbersBeside(view.scale.y, format)))
            // Only with the next frame it is on the canvas as well.
            const over = leave
            g2.once('afterpaint', () => requestAnimationFrame(() => requestAnimationFrame(over)))
            const placed = new WeakSet()
            g2.on('tooltip:show', (e: Shown) => {
              const { tooltipElement } = g2.getContainer() as any
              boxInPlace(tooltipElement, placed)
              boxInside(tooltipElement, { width, height }, e, () => {
                const { x, y } = e.offset
                // When the mouse comes in, the engine speaks of the whole plot, and not of what is under the mouse.
                const target = g2.getContext().canvas!.document.elementFromPointSync(x, y) as unknown as Drawn
                const row = rowAt({ target, offsetX: x, offsetY: y })
                return points.find((d) => d.$row === row)
              })
            })
            const k = look!.tokens.fontSize / LETTERS
            if (k > 1) {
              const grown = new WeakSet()
              const grow = () => {
                const plot = selectPlotArea(g2.getContext().canvas!.getRoot())
                growBeside(plot?.parentNode?.childNodes ?? [], k, { width, height }, grown)
              }
              // The library listens to the same two, and does so first.
              for (const event of ['tooltip:show', 'plot:pointermove']) g2.on(event, grow)
            }
            const corners = type === 'radar' ? cornersIn(options.children[0]) : undefined
            const rowAt = (e: Press) => {
              const { document } = g2.getContext().canvas!
              const [shapes, letters] = ['element', 'label'].map((c) => document.getElementsByClassName(c) as Drawn[])
              return pressedRow(e, { data: points, corners, shapes, letters, stacked: !!drawing.stack })
            }
            // Every press arrives here, whatever it hit.
            g2.on('plot:click', (e: Press) => pick.current(rowAt(e)))
            const find = (e: unknown) => {
              mouse.row = rowAt(e as Press)
            }
            if (piles)
              g2.once('afterpaint', () => {
                // On the way down to what was hit, and so before the library fills the box at the mouse.
                for (const event of ['pointermove', 'pointerdown'])
                  g2.getContext().canvas!.addEventListener(event, find, true)
              })
          },
          // A radar has no notes, which would count what was added as well.
          () => vis.render(drawing.type === 'radar' ? { ...current.current, data: asFields(points) } : current.current),
          (g2, err) => {
            if (g2 !== last) return
            // Where the picture is there, only something about it does not work, such as the box at the mouse.
            if (g2.getContext().canvas?.document.getElementsByClassName('element').length) {
              console.error('[openagentui] chart', err)
              leave()
            } else fail(err)
          },
        )
      } catch (err) {
        fail(err)
      }
    }
    // While a slider is dragged, redraw at a steady pace instead of on every step. Out of sight, wait until it is over.
    redraw.current = (delay) => {
      stale = true
      if (near) timer ??= setTimeout(draw, delay)
      else if (near === false) {
        clearTimeout(timer)
        timer = setTimeout(() => whenIdle(draw), 600)
      }
    }
    // The charts in sight come first, so that a long chat opens at once. The others follow when there is time.
    const sight = new IntersectionObserver(
      (list) => {
        const first = near === undefined
        near = list.at(-1)!.isIntersecting
        if (near && stale) draw()
        else if (first) whenIdle(draw)
      },
      { rootMargin: AHEAD, scrollMargin: AHEAD },
    )
    sight.observe(el)
    const watch = new ResizeObserver(() => {
      if (size !== undefined && `${el.clientWidth}x${el.clientHeight}` !== size) redraw.current(120)
    })
    watch.observe(el)
    const forget = onThemeChange(() => {
      size = '' // its colours are in the picture, so it has to be drawn from the start
      redraw.current(50)
    })
    return () => {
      sight.disconnect()
      watch.disconnect()
      forget()
      clearTimeout(timer)
      cancelIdle(draw)
      last = undefined
      leave()
      chart?.destroy()
    }
  }, [])

  // biome-ignore lint/correctness/useExhaustiveDependencies: `print` says whether the chart would look different
  useEffect(() => {
    if (current.current === config) return
    current.current = config
    redraw.current(80)
  }, [print])

  // The library restyles its container, so every picture gets one of its own inside a box of fixed size.
  return (
    <div
      className="oaui-canvas"
      role="img"
      aria-label={describe(props, config, say)}
      data-pick={props.onPick ? true : undefined}>
      <div ref={box} />
    </div>
  )
}

/** The chart in words, for people who cannot see it. */
function describe(p: ChartProps, config: Record<string, unknown>, words: Words): string {
  const { several } = config
  const data = (several === 'piled' ? config.totals : config.data) as Row[]
  const items = data
    .slice(0, 12)
    .map((d) =>
      `${(several ? d.part : (d.group ?? d.row)) ?? ''} ${d.category ?? d.time ?? d.name ?? d.column ?? d.source ?? d.x} ${d.value ?? d.target ?? d.y}`.trim(),
    )
  return words.chart(p.title, items, data.length)
}
