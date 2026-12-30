/**
 * Where the words of a pie, a radar, a funnel and a treemap go, in pixels. The chart library leaves the same room around
 * all of them: in a low box nothing remains for the picture, and in a narrow one the words are cut off.
 */

/** How wide a line is when it is drawn. */
export type Ruler = (line: string) => number

export interface Box {
  width: number
  height: number
}

/** The height of a line, in letters. */
export const LINE = 1.35
/** From the picture to its words, in letters. */
const GAP = 0.6
/** The names along an axis are this far away from the plot, in pixels, whatever the size of the letters. */
export const TO_NAMES = 9

/** The size of letters that the library's own measures are made for, in pixels. */
export const LETTERS = 13

/** So many rows of a legend are there at once. The others are on further pages. */
export const ROWS = 3

/** How much larger marks and distances are next to large letters. */
export const scaleOf = (letter: number) => Math.max(1, letter / LETTERS)

/** From one name in a legend to the next one, for letters of a usual size. */
export const APART = 22
/** From a legend to the plot, for letters of a usual size. Half of the highest number along the axis stands there. */
export const TO_PLOT = 12

/** The library puts a tenth of a pixel between two letters of a legend. */
const spaced = (wide: Ruler) => (line: string) => wide(line) + line.length / 10

/** A name in a legend with its marker, exactly as wide as the library draws it. */
const itemWidth = (name: string, letter: number, wide: Ruler) => 10 * scaleOf(letter) + 8.9 + spaced(wide)(name)

/**
 * Beside a legend with several pages are an arrow, the number of the page and another arrow. That is how large they are for
 * letters of a usual size, how far from each other, and how far from the names.
 */
export const PAGER = { arrow: 9, number: 11, between: 4, away: 9.5 }
/** The library keeps so much free for all of that, however large it is. */
const KEPT = 55

/** The widest digit. Numbers that change get the room of the widest one, or everything beside them would move. */
const digitOf = (wide: Ruler) => [...'0123456789'].sort((a, b) => wide(b) - wide(a))[0]

/** How much more room than that the arrows and the number take, side by side or above each other. */
function pagerOver(pages: number, letter: number, wide: Ruler, stacked = false): number {
  const { arrow, number, between, away } = PAGER
  const last = digitOf(wide).repeat(String(pages).length)
  const said = wide(`${last}/${last}`) * (number / letter)
  const arrows = stacked ? 0 : 2 * (arrow + between)
  return Math.max(0, Math.ceil((away + arrows + said) * scaleOf(letter) + 1) - KEPT)
}

/** How wide the rows are. An item goes to the next one when it has no room beside the others. */
function inRows(items: readonly number[], width: number, between: number): number[] {
  const rows = [0]
  for (const item of items) {
    const at = rows[rows.length - 1] && rows[rows.length - 1] + between
    if (at && at + item > width) rows.push(item)
    else rows[rows.length - 1] = at + item
  }
  return rows
}

/** Names in rows, and on pages with so many rows each. With more than one page, the names leave the arrows their room. */
function onPages(items: readonly number[], width: number, between: number, most: number, letter: number, wide: Ruler) {
  let [pages, over, room] = [1, 0, width]
  for (;;) {
    const within = items.map((item) => Math.min(item, room))
    const rows = inRows(within, room, between)
    const now = Math.ceil(rows.length / most)
    if (now <= pages) return { items: within, rows, pages, over, room }
    // With less room there may be even more pages, and then the number takes more.
    pages = now
    over = pagerOver(pages, letter, wide)
    room = Math.max(0, width - KEPT - over)
  }
}

export interface LegendRows {
  /** How wide each row is, also on further pages. */
  rows: number[]
  /** The names, as much of them as there is room for. */
  names: string[]
  /** How wide all of it is, with the arrows if there are several pages. */
  width: number
  /** How much more room these take than the library leaves them. */
  over: number
}

/** A legend above a picture. */
export function legendRows(names: readonly string[], width: number, letter: number, wide: Ruler): LegendRows {
  const items = names.map((name) => itemWidth(name, letter, wide))
  // One pixel less, or a tiny error in their sum is enough for another row.
  const { rows, pages, over, room } = onPages(items, width - 1, APART * scaleOf(letter), ROWS, letter, wide)
  return {
    rows,
    names: names.map((name) => cut(name, room - itemWidth('', letter, wide), spaced(wide))),
    width: Math.max(...rows) + (pages > 1 ? KEPT + over : 0),
    over,
  }
}

/** On two lines, broken at the space nearest to the middle, or right there when it has none. */
function inTwo(text: string): string {
  const letters = [...text]
  const middle = letters.length / 2
  const spaces = letters.flatMap((c, i) => (c === ' ' ? [i] : []))
  const at = spaces.sort((a, b) => Math.abs(a - middle) - Math.abs(b - middle))[0] ?? Math.ceil(middle)
  return `${letters.slice(0, at).join('')}\n${letters.slice(at).join('').trim()}`
}

/** As much of a line as there is room for. */
export function cut(line: string, room: number, wide: Ruler): string {
  if (wide(line) <= room + 0.5) return line
  const letters = [...line]
  while (letters.length > 1 && wide(`${letters.join('')}…`) > room) letters.pop()
  return `${letters.join('').trim()}…`
}

/** The line from a slice to its name: away from the ring, then to the side, and from its end to the name. In pixels. */
export const TO_SLICE = [6, 6, 4]
/** What stays free at the edges of a picture with a legend, between the two, and between the rows of the legend. */
const [EDGES, BESIDE, BETWEEN] = [4, 12, 8]
/** Without half of the box, or almost, a ring is hard to read. */
const LEAST = 0.45

export interface RingRoom {
  /** What stays free around the ring. */
  free: { top: number; right: number; bottom: number; left: number }
  /** How high each of the names is, if they stand around it. */
  line?: number
  /**
   * If not, they are in a legend: how large it is, how much more the arrows take if it has several pages, how far it is from
   * the ring, how wide its items are, and how far apart.
   */
  legend?: {
    position: 'bottom' | 'right'
    size: number
    over: number
    away: number
    items: number[]
    between: number
    names: string[]
  }
}

/**
 * Where the names of a pie go, with their shares. A slider makes "40%" out of "40.6%" and back again, so every share has as
 * much room as the longest one. Otherwise the ring would change its size on the way, and the names their places.
 */
export function ringRoom(
  names: readonly string[],
  box: Box,
  letter: number,
  wide: Ruler,
  onlyLegend = false,
): RingRoom {
  const digit = digitOf(wide)
  const share = ` ${digit}${digit}.${digit}%`
  const small = Math.min(box.width, box.height)
  const legends = legendsOf(names, share, box, letter, wide)
  // Better a smaller ring than names on another page, as long as it has almost half of the box. A legend below the ring
  // looks calmer than one beside it, but not where that makes the ring a lot smaller.
  const { ring, free, legend } = legends.reduce((a, b) => {
    if (a.ring < LEAST * small || b.ring < LEAST * small) return b.ring > a.ring ? b : a
    return b.pages < a.pages || (b.pages === a.pages && b.ring > a.ring * 1.33) ? b : a
  })

  const longest = Math.max(...['', ...names].map((name) => wide(name + share)))
  const side = Math.ceil(longest) + TO_SLICE.reduce((a, b) => a + b) + 4
  const above = Math.ceil(letter * 1.8)
  const line = letter * 1.2
  // The first name is always at the right and the last one at the left. All others may come to stand on one side.
  const inOneColumn = (names.length - 1) * line <= box.height - 2 * above + line
  const around = Math.min(box.width - 2 * side, box.height - 2 * above)
  // Names around a ring are read at once. But it should not look lost between them where a legend leaves it more room.
  if (!onlyLegend && inOneColumn && around >= Math.min(0.55 * small, ring))
    return { free: { top: above, right: side, bottom: above, left: side }, line }
  return { free, legend }
}

/** A legend below the ring, and those beside it with one column, two columns, and so on. */
function legendsOf(names: readonly string[], share: string, box: Box, letter: number, wide: Ruler) {
  // The library cuts a name that has only just enough room.
  const itemOf = (name: string) => itemWidth(name + share, letter, wide) + 1.1
  const items = names.map(itemOf)
  // Most shares are shorter than their room, so the names can be closer to each other where that saves a row.
  const [far, close] = [1, 0.5].map((part) => APART * scaleOf(letter) * part)
  const width = box.width - 1 // or a tiny error in their sum is enough for another row
  const rowsAt = (between: number) => inRows(items, width, between).length
  const between = rowsAt(close) < rowsAt(far) ? close : far
  const row = Math.round(letter * LINE) + BETWEEN
  const least = LEAST * Math.min(box.width, box.height)
  const most = Math.max(ROWS, Math.floor((box.height - EDGES - least - BESIDE + BETWEEN) / row))
  const inside = onPages(items, width, between, most, letter, wide)
  const height = Math.min(inside.rows.length, most) * row - BETWEEN
  const below = {
    ring: Math.min(box.width, box.height - EDGES - BESIDE - height),
    pages: inside.pages,
    free: { top: EDGES, right: 0, bottom: BESIDE + height, left: 0 },
    legend: {
      position: 'bottom' as const,
      size: height,
      over: inside.over,
      away: BESIDE,
      items: inside.items,
      between,
      // Rather half a name than one without its share.
      names: names.map((name) => cut(name, inside.room - itemOf(''), spaced(wide))),
    },
  }

  // A low box has no height to give away.
  const rows = Math.max(1, Math.floor((box.height + BETWEEN) / row))
  const beside = Array.from({ length: Math.ceil(names.length / rows) }, (_, i) => {
    const columns = i + 1
    const pages = Math.ceil(names.length / (columns * rows))
    const widths = Array.from({ length: columns }, (_, at) => Math.max(...items.filter((_, i) => i % columns === at)))
    const over = pages > 1 ? pagerOver(pages, letter, wide, true) : 0
    const size = widths.reduce((a, b) => a + b) + i * close + 1 + (pages > 1 ? KEPT + over : 0)
    const away = 2 * BESIDE
    const ring = Math.min(box.height - 2 * EDGES, box.width - 2 * EDGES - away - size)
    const [left, top] = [(box.width - ring - away - size) / 2, (box.height - ring) / 2]
    return {
      ring,
      pages,
      free: { top, right: box.width - left - ring, bottom: top, left },
      legend: {
        position: 'right' as const,
        size,
        over,
        away,
        items: items.map((_, i) => widths[i % columns]),
        between: close,
        names: [...names],
      },
    }
  })
  return [below, ...beside]
}

export interface RadarRoom {
  /** From the middle to a corner. */
  radius: number
  /** From the edges of the box to the circle around the corners. A triangle leaves so much of it empty that it may end below the box. */
  top: number
  bottom: number
  side: number
  /** The names, as much of them as there is room for, and how far each is from its corner. */
  names: string[]
  gaps: number[]
}

/** The legend stands at the top left. A low box has no height to give away, so the radar stands beside it where no name gets in the way. */
export function radarRoom(names: readonly string[], legend: Box, box: Box, letter: number, wide: Ruler): RadarRoom {
  const beside = around(names, box, letter, wide)
  const middle = beside.top + beside.radius
  const free = beside.names.every((name, i) => {
    const turn = (2 * Math.PI * i) / names.length
    const lines = name.split('\n')
    const away = beside.radius + beside.gaps[i]
    const width = Math.max(...lines.map(wide))
    const x = box.width / 2 + away * Math.sin(turn) - (i === 0 ? width / 2 : turn > Math.PI ? width : 0)
    const y = middle - away * Math.cos(turn) - (lines.length * letter * LINE) / 2
    return x > legend.width + 1.5 * letter || y > legend.height
  })
  if (free) return beside
  const below = around(names, { ...box, height: box.height - legend.height }, letter, wide)
  return { ...below, top: below.top + legend.height }
}

/** The first corner is at the top, the others follow clockwise. */
function around(names: readonly string[], box: Box, letter: number, wide: Ruler): RadarRoom {
  const gap = letter * GAP
  const line = letter * LINE
  const half = box.width / 2
  const corners = names.map((_, i) => {
    const turn = (2 * Math.PI * i) / names.length
    return { aside: Math.abs(Math.sin(turn)), down: -Math.cos(turn) }
  })
  const upright = (i: number) => corners[i].aside < 0.01
  // The name at the top is centred on its place, the one at the bottom hangs below it, the others start or end there.
  const gaps = names.map((_, i) => (i === 0 ? gap + letter / 2 : gap))
  const above = gaps[0] + line / 2
  const below = (name: string, i: number) =>
    gap * corners[i].down + line * (upright(i) ? 1 : name.split('\n').length / 2)
  const byHeight = (said: string[]) =>
    Math.min(...said.map((name, i) => (box.height - above - (i && below(name, i))) / (1 + (i && corners[i].down))))
  const roomFor = (i: number, radius: number) => (upright(i) ? box.width : half - (radius + gap) * corners[i].aside)

  // Rather a long name on two lines than a smaller radar, and rather a smaller radar than half a name. Up to a point.
  let radius = byHeight([...names])
  const said = names.map((name, i) =>
    !upright(i) && wide(name) > Math.max(roomFor(i, radius), letter * 3.5) ? inTwo(name) : name,
  )
  radius = Math.max(byHeight(said), letter)
  const byWidth = said.map((name, i) =>
    upright(i) ? radius : (half - Math.max(...name.split('\n').map(wide))) / corners[i].aside - gap,
  )
  radius = Math.min(radius, Math.max(half * 0.4, Math.min(...byWidth)))

  const down = Math.max(...said.map((name, i) => (i ? radius * corners[i].down + below(name, i) : 0)))
  const top = above + (box.height - above - radius - down) / 2
  return {
    radius,
    top,
    bottom: box.height - top - 2 * radius,
    side: half - radius,
    names: said.map((name, i) =>
      name
        .split('\n')
        .map((part) => cut(part, roomFor(i, radius), wide))
        .join('\n'),
    ),
    gaps,
  }
}

export interface Stage {
  value: number
  name: string
  /** The value, as it is written. */
  number: string
  /** What is written at the right of the line to its neighbour, if there is one: "Conversion rate: 74.4%". */
  rate: string
}

export interface FunnelRoom {
  /** What stays free beside the widest stage. */
  left: number
  right: number
  /** From a stage to the words beside it. */
  gap: number
  /** The name and the number of each stage, on one line where it is low. Some have none if even that is too much. */
  said: string[]
  /** Whether that fits into the stage. If not, it stands at the left of it. */
  inside: boolean[]
  rates: string[]
  overall: string
}

/** `overall` stands beside the narrow end, which is the first stage when the numbers grow. */
export function funnelRoom(
  stages: readonly Stage[],
  overall: string,
  box: Box,
  letter: number,
  wide: Ruler,
): FunnelRoom {
  const gap = letter * GAP
  const tall = box.height / stages.length
  const line = letter * LINE
  const lines = tall >= 2 * line + gap ? 2 : 1
  const between = lines === 2 ? '\n' : ' '
  const each = Math.ceil((letter * 1.1) / tall)
  const said = stages.map((s, i) => (i % each ? '' : s.name + between + s.number))
  const words = said.map((text) => Math.max(...text.split('\n').map(wide)))

  // Every stage runs from its own width to the one of the next. All widths are parts of the widest.
  const most = Math.max(...stages.map((s) => s.value)) || 1
  const ends = stages.map((s, i) => [s.value / most, (stages[i + 1] ?? s).value / most])
  const edge = ends.map((e) => Math.max(...e))
  const narrow = ends.map(([from, to]) => (from + to - Math.abs(from - to) * Math.min(1, (lines * line) / tall)) / 2)
  const end = stages[0].value < stages[stages.length - 1].value ? 0 : stages.length - 1

  // The widest funnel that leaves room for the words. A narrower one may have to put more of them outside, so try.
  const fit = (rates: string[], overall: string) => {
    const right = rates.map((rate, i) => Math.max(wide(rate), i === end ? wide(overall) : 0))
    for (let width = box.width; ; width -= box.width / 50) {
      const inside = narrow.map((part, i) => each === 1 && words[i] + gap <= part * width)
      const beside = (i: number, word: number) => (word ? (edge[i] * width) / 2 + gap + word : 0)
      const least = Math.max(width / 2, ...words.map((word, i) => beside(i, inside[i] ? 0 : word)))
      const most = box.width - Math.max(width / 2, ...right.map((word, i) => beside(i, word)))
      const fits = least <= most
      if (fits || width <= box.width * 0.4)
        return { width, fits, inside, rates, overall, middle: fits ? (least + most) / 2 : most }
    }
  }
  // Where that is less than half of the box, the number has to do: "74.4%". The overall rate would be a riddle
  // without its words, so it goes next. And rather no rates at all than half a name.
  const rates = stages.map((s, i) => (i % each ? '' : s.rate))
  const numbers = rates.map((rate) => rate.split(/[:：]\s*/).at(-1)!)
  const none = rates.map(() => '')
  if (tall < 2 * line) overall = ''
  const tries = [fit(rates, overall), fit(numbers, overall), fit(numbers, '')]
  const best = tries.find((t) => t.width >= box.width / 2) ?? (tries[2].fits ? tries[2] : fit(none, ''))
  const { width, middle, inside } = best
  return {
    left: Math.max(0, middle - width / 2),
    right: Math.max(0, box.width - middle - width / 2),
    gap,
    said: stages.map((s, i) => {
      const room = middle - (edge[i] * width) / 2 - gap
      if (inside[i] || words[i] <= room) return said[i]
      return cut(s.name, room - (lines === 1 ? wide(` ${s.number}`) : 0), wide) + between + s.number
    }),
    inside,
    rates: best.rates,
    overall: best.overall,
  }
}

let finder: Intl.Segmenter | undefined

/** The words of a name, with the spaces and marks behind them. Chinese has no spaces, and still has words: 国际 经济 技术 合作. */
export function wordsIn(name: string): string[] {
  finder ??= new Intl.Segmenter(undefined, { granularity: 'word' })
  const words: string[] = []
  for (const { segment, isWordLike } of finder.segment(name.trim().replace(/\s+/g, ' '))) {
    const last = words.length - 1
    // A bracket belongs to what stands inside of it, and "High-Tech" and "R&D" are one word.
    const joins = isWordLike ? /[\p{Ps}\p{Pi}\p{Pd}&/.]$/u.test(words[last] ?? '') : !/^[\p{Ps}\p{Pi}]/u.test(segment)
    if (joins && words.length) words[last] += segment
    else words.push(segment)
  }
  return words
}

/** Lines no wider than the room, unless a single piece is. */
function fill(pieces: readonly string[], room: number, wide: Ruler): string[] {
  const lines: string[] = []
  for (const piece of pieces) {
    const longer = (lines.at(-1) ?? '') + piece
    if (lines.length && wide(longer.trimEnd()) <= room) lines[lines.length - 1] = longer
    else lines.push(piece)
  }
  return lines
}

/** No more lines than it takes, and all of them about as long: "生物 / 医药" and not "生物医 / 药". */
export function evenly(pieces: readonly string[], room: number, wide: Ruler): string[] {
  let lines = fill(pieces, room, wide)
  for (let narrow = wide(pieces.join('')) / lines.length; narrow < room; narrow *= 1.04) {
    const even = fill(pieces, narrow, wide)
    if (even.length > lines.length) continue
    lines = even
    break
  }
  return lines.map((line) => line.trimEnd())
}

/** As many lines as there is room for. The last one says that there is more. */
export function shorten(words: readonly string[], room: number, most: number, wide: Ruler): string[] {
  const lines = fill(words, room, wide)
  const last = lines.findIndex((line, i) => i === most - 1 || wide(line.trimEnd()) > room)
  const [before, rest] = last < 0 ? [lines, []] : [lines.slice(0, last), [cut(lines.slice(last).join(''), room, wide)]]
  return [...before, ...rest].map((line) => line.trimEnd())
}

export interface TileName {
  /** The name on its lines, as much of it as there is room for. Empty where that would say nothing. */
  said: string
  letter: number
}

/** Letters of a name become smaller step by step, but not so small that nobody can read them. */
const STEPS = [12, 11, 10, 9, 8, 7]
const SMALLEST = 10

/** What to write on a tile of a treemap: rather more lines than smaller letters, and rather those than half a name. */
export function tileName(name: string, tile: Box, letter: number, wide: Ruler): TileName {
  const sizes = STEPS.map((n) => (letter * n) / STEPS[0]).filter((size, i) => i === 0 || size >= SMALLEST)
  const rooms = sizes.map((size, i) => {
    // What stays free, in letters. The last try may come close to the edge.
    const [beside, above] = i === sizes.length - 1 ? [0.24, 0.12] : [0.5, 0.5]
    return {
      size,
      // Compared with words in letters of the page, so that these need to be measured only once.
      width: (tile.width / size - beside) * letter,
      lines: Math.floor((tile.height / size - above - 1) / LINE) + 1,
    }
  })
  const words = wordsIn(name)
  // Where a tile is too narrow for a word, Chinese can stand upright in it, one letter below the other.
  const upright = words.flatMap((word) => (/[\u2e80-\uffef]/.test(word) ? [...word] : [word]))
  for (const pieces of [words, upright])
    for (const room of rooms) {
      const lines = evenly(pieces, room.width, wide)
      if (lines.length > room.lines || lines.some((line) => wide(line) > room.width)) continue
      if (pieces === words && lines.length > 1 && lines.some((line) => [...line].length === 1)) continue
      return { said: lines.join('\n'), letter: room.size }
    }
  const room = rooms[rooms.length - 1]
  const nothing = { said: '', letter: room.size }
  if (room.lines < 1) return nothing
  const lines = shorten(words, room.width, room.lines, wide)
  // Without a whole word above it, two letters and a sign that there are more is the least that says something.
  if (lines.length < 2 ? room.width < 3 * letter : wide(lines[lines.length - 1]) > room.width) return nothing
  return { said: lines.join('\n'), letter: room.size }
}
