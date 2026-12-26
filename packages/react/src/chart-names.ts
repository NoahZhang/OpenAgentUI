/**
 * The names along the bottom of a chart. The library lets them be half as wide as the chart is high, whatever room there is:
 * a low one said "Harbou…" below wide columns, and "2026-12…" for every day. Here each gets the room that it really has. If
 * one line is too little it has several, and then smaller letters. Only what is still too long stands upright, and half a
 * name comes last.
 */
import { type Box, cut, evenly, LINE, type Ruler, shorten, TO_NAMES, wordsIn } from './chart-room.ts'

/** Numbers, words that may be days or months, and Chinese numerals where they count: 三月, 周三, 第三季度. */
const PARTS =
  /\d[\d.,:]*(?:st|nd|rd|th)?|[a-z]{3,}|[一二三四五六七八九十]+(?=月|季度|周|年|天|日|期|号)|(?<=周|星期|礼拜)[一二三四五六日天]/gi
const CALENDAR = (
  'january february march april may june july august september october november december ' +
  'monday tuesday wednesday thursday friday saturday sunday'
).split(' ')
const NUMERALS = '一二三四五六七八九'

/** What a part of a name counts, if anything. */
function numbersIn(part: string): number[] {
  if (/^\d/.test(part)) return (part.match(/\d+/g) ?? []).map(Number)
  if (/^[a-z]/i.test(part)) {
    const at = CALENDAR.findIndex((day) => day.startsWith(part.toLowerCase()))
    return at < 0 ? [] : [at]
  }
  if (/[日天]/.test(part)) return [7]
  const [tens, ones] = part.split('十')
  const digit = (sign: string) => NUMERALS.indexOf(sign) + 1
  return [ones === undefined ? digit(tens) : digit(tens) * 10 + (ones ? digit(ones) : 0)]
}

/**
 * Whether names count, one after the other: hours, quarters, days of the week. Whoever sees 8 and 10 knows what is between
 * them, so some may be left out. Other names have to be there, also when there are numbers in them: "iPhone 16" says nothing
 * about "Pixel 10", and in a ranking "Line 7" nothing about "Line 2".
 */
export function counted(names: readonly string[]): boolean {
  const kinds = new Set<string>()
  const rows = names.map((name) => {
    const row: number[] = []
    kinds.add(
      name.replace(PARTS, (part) => {
        const numbers = numbersIn(part)
        row.push(...numbers)
        return numbers.length ? '#' : part
      }),
    )
    return row
  })
  // One may be different, such as "65 岁以上" at the end of all ages.
  if (kinds.size > Math.ceil(names.length / 4) || ![...kinds].every((kind) => kind.includes('#'))) return false
  /** Whether they go one way. After midnight, or on a Monday, they begin again. */
  const inOrder = (keys: string[]) => {
    const before = (i: number) => keys.at(i - 1) ?? ''
    const falls = keys.filter((key, i) => key < before(i)).length
    const rises = keys.filter((key, i) => key > before(i)).length
    return Math.min(falls, rises) <= 1 + Math.floor((keys.length - 1) / 7)
  }
  const key = (row: number[]) => row.map((n) => String(n).padStart(9, '0')).join(' ')
  // The year may stand at the beginning or at the end.
  return inOrder(rows.map(key)) || inOrder(rows.map((row) => key([...row].reverse())))
}

/** What a chart has at its bottom, in pixels. */
export interface Bottom extends Box {
  /** Columns, or points along time. */
  columns: boolean
  /** From where to where the plot runs. Names may go beyond it, but not beyond the picture. */
  left: number
  right: number
  /** From there to the middle of the first name and of the last one, in steps between two names. An area begins at the edge. */
  beside: number
}

export interface Names {
  /** Each on its lines. The ones that are left out are empty. */
  said: string[]
  letter: number
  upright: boolean
}

/** Letters may become smaller step by step, but 12 pixels not smaller than 10. */
const SMALLER = [0.92, 0.84]
/** So much of the height is for the names, and the rest for the columns. */
const FOR_NAMES = 0.5

export function namesBelow(names: readonly string[], bottom: Bottom, letter: number, wide: Ruler): Names {
  const { columns, left, right, beside, width, height } = bottom
  const all = [...names.keys()]
  const last = names.length - 1
  const step = (right - left) / (last + 2 * beside || 1)
  const at = (i: number) => (last ? left + step * (beside + i) : (left + right) / 2)
  /** The first and the last point of an area are at the edges of the plot, and their names lean inwards. */
  const leans = (i: number) => beside === 0 && last > 0 && (i === 0 || i === last)
  /** What stays free beside a line. Two names of several words read like one if they are close to each other. */
  const air = (line: string) => letter * (!columns || /\S\s+\S/.test(line) ? 1 : 0.6)
  const needs = (line: string) => wide(line) + air(line)
  const whole = names.map(needs)

  /** Where a name stands that needs so much, with its air. */
  function place(i: number, need: number, free: number) {
    const w = need - free
    const from = at(i) - (!leans(i) ? w / 2 : i ? w : 0)
    return { from: from - free / 2, to: from + w + free / 2, inside: from >= 0 && from + w <= width }
  }
  /** Whether names stay clear of each other, and inside of the picture. */
  const clear = (places: readonly ReturnType<typeof place>[]) =>
    places.every(({ from, inside }, n) => inside && (n === 0 || from >= places[n - 1].to - 0.01))
  const lying = (said: string[], size = 1): Names => ({ said, letter: letter * size, upright: false })
  const sizes = [1, ...SMALLER.map((size) => Math.round(letter * size) / letter)]
  const smallest = sizes[sizes.length - 1]

  /** Every name, or every second or third. */
  function some(): Names {
    const places = names.map((name, i) => place(i, whole[i], air(name)))
    const first = places.findIndex((p) => p.inside)
    if (first < 0) {
      const one = leans(0) ? 0 : last >> 1
      const room = leans(0) ? width - left : 2 * Math.min(at(one), width - at(one))
      return lying(names.map((name, i) => (i === one ? cut(name, room, wide) : '')))
    }
    let each = Math.max(1, Math.floor(whole.reduce((a, b) => Math.min(a, b)) / step))
    const shown = () => all.filter((i) => i >= first && (i - first) % each === 0 && places[i].inside)
    while (!clear(shown().map((i) => places[i]))) each++
    const said = new Set(shown())
    return lying(names.map((name, i) => (said.has(i) ? name : '')))
  }

  const oneLine = (size: number) => clear(names.map((name, i) => place(i, whole[i] * size, air(name) * size)))
  if (counted(names)) {
    // Half a date says nothing, so it stays on its line.
    const size = columns && sizes.find(oneLine)
    return size ? lying([...names], size) : some()
  }

  /** What there is for a name, compared with letters of the full size. Beside short names that is more than its step. */
  function roomOf(i: number, size: number) {
    const own = step / size
    const besides = [i - 1, i + 1].filter((j) => j >= 0 && j <= last)
    const sides = besides.map((j) => Math.max(own / 2, own - (leans(j) ? whole[j] : whole[j] / 2)))
    return leans(i) ? sides[0] : 2 * Math.min(...sides, at(i) / size, (width - at(i)) / size)
  }
  const linesOf = (size: number) => Math.max(1, Math.floor((height * FOR_NAMES - TO_NAMES) / (letter * size * LINE)))

  /** All names on as many lines as they need, if there is room for that. */
  function onLines(pieces: readonly (readonly string[])[], size: number, alone: boolean): Names | undefined {
    const most = linesOf(size)
    const said: string[] = []
    const places: ReturnType<typeof place>[] = []
    for (const i of all) {
      const room = roomOf(i, size)
      const lines = whole[i] <= room ? [names[i]] : evenly(pieces[i], room, needs)
      if (lines.length > most) return
      if (!alone && lines.length > 1 && lines.some((line) => [...line].length === 1)) return
      const widest = lines.reduce((a, b) => (needs(b) > needs(a) ? b : a))
      places.push(place(i, needs(widest) * size, air(widest) * size))
      said.push(lines.join('\n'))
    }
    return clear(places) ? lying(said, size) : undefined
  }
  // Among many points there is no place for two letters. Then the words need not be looked for.
  const narrow = step / smallest < 2 * letter
  const words = names.map((name) => (narrow ? [name] : wordsIn(name)))
  // Chinese may break anywhere, and in very narrow columns stand with one letter below the other. "临港 / 区" is a last resort.
  const signs = words.map((name) => name.flatMap((word) => (/[\u2e80-\uffef]/.test(word) ? [...word] : [word])))
  for (const [pieces, alone] of [[words, false] as const, [signs, true] as const])
    for (const size of narrow ? [] : sizes) {
      const found = onLines(pieces, size, alone)
      if (found) return found
    }

  function upright(): Names {
    const tall = height * FOR_NAMES
    const widest = (lines: readonly string[]) => lines.reduce((w, line) => Math.max(w, wide(line.trimEnd())), 0)
    const longest = widest(names)
    const turned = (lines: string[][], size: number, each = 1): Names => ({
      said: lines.map((name, i) => (i % each ? '' : name.join('\n'))),
      letter: letter * size,
      upright: true,
    })
    const single = names.map((name) => [name])
    /** How many lines go into a step. Those of one name have to be closer to each other than to the next name. */
    const most = (size: number) => Math.max(1, Math.floor((step / letter / size - 0.5) / 1.25))
    for (const size of sizes.filter((size) => letter * size * 1.2 <= step)) {
      if (longest * size <= tall * 0.8) return turned(single, size)
      // The less of the height the names take, the more there is for the columns.
      if (most(size) > 1)
        for (let room = widest(words.flat()); room * size <= tall; room *= 1.08) {
          const lines = words.map((name) => evenly(name, room, wide))
          if (lines.every((name) => name.length <= most(size))) return turned(lines, size)
        }
      if (longest * size <= tall) return turned(single, size)
    }
    const lines = words.map((name) => shorten(name, tall / smallest, most(smallest), wide))
    return turned(lines, smallest, Math.ceil((letter * smallest * 1.2) / step))
  }
  // Along time, rather fewer names than upright ones: those are hard to read from a distance.
  const others = columns ? upright() : some()
  if (narrow) return others
  /** How much of a name is there. */
  const part = (said: string, i: number) =>
    said.replace(/[…\s]/g, '').length / (names[i].replace(/\s/g, '').length || 1)
  const cutOff = words.map((name, i) => {
    const room = roomOf(i, smallest)
    const said = whole[i] <= room ? names[i] : shorten(name, room, linesOf(smallest), needs).join('\n')
    return columns || part(said, i) > 0.5 ? said : ''
  })
  /** Half a name is worth less than half of a whole one. */
  const worth = (said: readonly string[]) => said.reduce((sum, name, i) => sum + part(name, i) ** 2, 0)
  // Better the way that says more. But for the end of one long name, not all of them have to stand upright.
  return worth(cutOff) + (columns ? 0.5 : 0) > worth(others.said) ? lying(cutOff, smallest) : others
}
