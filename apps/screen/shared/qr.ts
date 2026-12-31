/**
 * An address as a QR code, for a phone to read from the screen: ISO/IEC 18004, for up to 180 bytes, with enough
 * spare for a reflection or a bad angle (level M). Gives rows of dark (true) and light modules, without the margin.
 */
export function qrCode(text: string): boolean[][] {
  const bytes = new TextEncoder().encode(text)
  const version = 1 + VERSIONS.findIndex(({ blocks }) => sum(blocks) >= bytes.length + 2)
  if (!version) throw new Error(`${bytes.length} bytes are too many for a QR code`)
  const codewords = interleaved(dataFor(bytes, sum(VERSIONS[version - 1].blocks)), VERSIONS[version - 1])
  const drawn = MASKS.map((mask, i) => draw(version, codewords, mask, i))
  return drawn.reduce((best, next) => (penalty(next) < penalty(best) ? next : best))
}

interface Version {
  /** How many bytes of data are in each block, and how many are added to correct errors. */
  blocks: number[]
  spare: number
  /** Where the smaller squares stand, in both directions. */
  marks: number[]
}
const VERSIONS: Version[] = [
  { blocks: [16], spare: 10, marks: [] },
  { blocks: [28], spare: 16, marks: [6, 18] },
  { blocks: [44], spare: 26, marks: [6, 22] },
  { blocks: [32, 32], spare: 18, marks: [6, 26] },
  { blocks: [43, 43], spare: 24, marks: [6, 30] },
  { blocks: [27, 27, 27, 27], spare: 16, marks: [6, 34] },
  { blocks: [31, 31, 31, 31], spare: 18, marks: [6, 22, 38] },
  { blocks: [38, 38, 39, 39], spare: 22, marks: [6, 24, 42] },
  { blocks: [36, 36, 36, 37, 37], spare: 22, marks: [6, 26, 46] },
]
const sum = (list: readonly number[]) => list.reduce((all, n) => all + n, 0)

/** Plain bytes (0100), how many there are, and what fills up the rest. */
function dataFor(bytes: Uint8Array, room: number): number[] {
  const bits = [...digits(0b0100, 4), ...digits(bytes.length, 8), ...[...bytes].flatMap((b) => digits(b, 8))]
  bits.push(...Array(Math.min(4, room * 8 - bits.length)).fill(0))
  while (bits.length % 8) bits.push(0)
  const data = Array.from({ length: bits.length / 8 }, (_, i) => parseInt(bits.slice(i * 8, i * 8 + 8).join(''), 2))
  for (let i = 0; data.length < room; i++) data.push(i % 2 ? 0x11 : 0xec)
  return data
}
const digits = (n: number, length: number) => Array.from({ length }, (_, i) => (n >> (length - 1 - i)) & 1)

/** First one byte of each block, then the next one of each. So a spot of dirt does not hit all of one block. */
function interleaved(data: readonly number[], { blocks, spare }: Version): number[] {
  let from = 0
  const parts = blocks.map((length) => data.slice(from, (from += length)))
  const checks = parts.map((part) => remainder(part, spare))
  const mixed = (list: readonly number[][]) =>
    Array.from({ length: Math.max(...list.map((part) => part.length)) }, (_, i) =>
      list.flatMap((part) => (i < part.length ? [part[i]] : [])),
    ).flat()
  return [...mixed(parts), ...mixed(checks)]
}

// --- Reed and Solomon: counting with bytes, where every one but 0 is a power of 2 ----

const POWERS: number[] = []
const LOGS: number[] = []
for (let i = 0, n = 1; i < 255; i++) {
  POWERS[i] = n
  LOGS[n] = i
  n = n < 128 ? n * 2 : (n * 2) ^ 0x11d
}
const times = (a: number, b: number) => (a && b ? POWERS[(LOGS[a] + LOGS[b]) % 255] : 0)

function remainder(data: readonly number[], spare: number): number[] {
  let divisor = [1]
  for (let i = 0; i < spare; i++)
    divisor = Array.from(
      { length: divisor.length + 1 },
      (_, k) => (divisor[k] ?? 0) ^ times(divisor[k - 1] ?? 0, POWERS[i]),
    )
  const rest = [...data, ...Array<number>(spare).fill(0)]
  for (let i = 0; i < data.length; i++) {
    const lead = rest[i]
    divisor.forEach((d, k) => (rest[i + k] ^= times(d, lead)))
  }
  return rest.slice(data.length)
}

// --- The picture ----------------------------------------------------------------------

/** Turned over by one of these, so that there are no large areas and nothing that looks like a corner. */
const MASKS: ((row: number, column: number) => boolean)[] = [
  (r, c) => (r + c) % 2 === 0,
  (r) => r % 2 === 0,
  (_, c) => c % 3 === 0,
  (r, c) => (r + c) % 3 === 0,
  (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
  (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
  (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
  (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
]

function draw(version: number, codewords: readonly number[], mask: (typeof MASKS)[number], number: number) {
  const size = 17 + 4 * version
  const modules: (boolean | undefined)[][] = Array.from({ length: size }, () => Array(size).fill(undefined))
  const set = (r: number, c: number, dark: boolean) => {
    if (r >= 0 && c >= 0 && r < size && c < size) modules[r][c] = dark
  }
  // Lines that alternate say where the rows and columns are.
  for (let i = 0; i < size; i++) for (const [r, c] of [[6, i], [i, 6]]) set(r, c, i % 2 === 0) // biome-ignore format: pairs
  const { marks } = VERSIONS[version - 1]
  const last = marks.at(-1)
  for (const r of marks)
    for (const c of marks) {
      if ((r === 6 && (c === 6 || c === last)) || (r === last && c === 6)) continue // there are the corners
      for (let y = -2; y <= 2; y++)
        for (let x = -2; x <= 2; x++) set(r + y, c + x, Math.max(Math.abs(y), Math.abs(x)) !== 1)
    }
  for (const [r, c] of [[3, 3], [3, size - 4], [size - 4, 3]]) // biome-ignore format: pairs
    for (let y = -4; y <= 4; y++)
      for (let x = -4; x <= 4; x++) {
        const far = Math.max(Math.abs(y), Math.abs(x))
        set(r + y, c + x, far !== 2 && far !== 4)
      }
  // Which mask it is and how much is spare, twice, and from the seventh version on which one it is, too.
  const format = digits(withRemainder(number, 10, 0b10100110111) ^ 0b101010000010010, 15).reverse()
  format.forEach((bit, i) => {
    const near = i < 6 ? i : i < 8 ? i + 1 : size - 15 + i
    set(near, 8, bit === 1)
    const along = i < 8 ? size - 1 - i : i === 8 ? 7 : 14 - i
    set(8, along, bit === 1)
  })
  set(size - 8, 8, true)
  if (version >= 7)
    digits(withRemainder(version, 12, 0b1111100100101), 18)
      .reverse()
      .forEach((bit, i) => {
        const [far, near] = [size - 11 + (i % 3), Math.floor(i / 3)]
        set(far, near, bit === 1)
        set(near, far, bit === 1)
      })

  // In what is free, two columns at a time, up and down, from the right.
  const bits = codewords.flatMap((word) => digits(word, 8))
  let next = 0
  for (let right = size - 1, up = true; right > 0; right -= 2, up = !up) {
    if (right === 6) right-- // the line that alternates
    for (let i = 0; i < size; i++) {
      const r = up ? size - 1 - i : i
      for (const c of [right, right - 1])
        if (modules[r][c] === undefined) modules[r][c] = ((bits[next++] ?? 0) === 1) !== mask(r, c)
    }
  }
  return modules as boolean[][]
}
/** The number, followed by what is left when it is divided. Level M is 00, so it does not show. */
function withRemainder(n: number, length: number, divisor: number): number {
  let rest = n << length
  while (32 - Math.clz32(rest) > length) rest ^= divisor << (32 - Math.clz32(rest) - length - 1)
  return (n << length) | rest
}

/** How hard it is to read. */
function penalty(modules: readonly boolean[][]): number {
  const size = modules.length
  const turned = modules.map((_, c) => modules.map((row) => row[c]))
  let all = 0
  for (const lines of [modules, turned])
    for (const line of lines) {
      const text = line.map(Number).join('')
      for (const [run] of text.matchAll(/0{5,}|1{5,}/g)) all += run.length - 2
      // What looks like the corner of a code.
      for (const like of ['10111010000', '00001011101'])
        for (let at = text.indexOf(like); at >= 0; at = text.indexOf(like, at + 1)) all += 40
    }
  let dark = 0
  modules.forEach((row, r) => {
    row.forEach((is, c) => {
      if (is) dark++
      if (r && c && [modules[r - 1][c], row[c - 1], modules[r - 1][c - 1]].every((other) => other === is)) all += 3
    })
  })
  return all + 10 * Math.floor(Math.abs((dark * 100) / (size * size) - 50) / 5)
}
