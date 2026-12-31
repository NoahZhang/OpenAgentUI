import { digitsOf } from './format.ts'

/** What stands in one place of a written number, before and now. */
export interface Place {
  was: string
  is: string
}

/** The places of two versions of a number, from its end, where ones, tens and hundreds stand: 998 and 1,002. */
export function placesOf(before: string, now: string): Place[] {
  const [old, own] = [[...before], [...now]]
  const most = Math.max(old.length, own.length)
  return Array.from({ length: most }, (_, i) => ({
    was: old[old.length - most + i] ?? '',
    is: own[own.length - most + i] ?? '',
  }))
}

/** A number as people get to read it, so that 79.6 is 80 where no digits are shown. */
export const asWritten = (value: number, digits?: number): number =>
  Number(value.toFixed(Math.max(0, Math.min(8, digits ?? digitsOf(value)))))

/** By how much a number is another one, as far as anybody can see that. */
export function difference(before: number, now: number, digits?: number): number {
  const places = digits ?? Math.max(digitsOf(before), digitsOf(now))
  return asWritten(asWritten(now, places) - asWritten(before, places), places)
}

/** Whether a number is outside of its limits, as it is written: 79.6 reads as 80, and that is not below 80. */
export function beyond(
  value: unknown,
  { digits, below, above }: { digits?: number; below?: number; above?: number },
): 'below' | 'above' | undefined {
  if (typeof value !== 'number') return undefined
  const written = asWritten(value, digits)
  return typeof below === 'number' && written < below
    ? 'below'
    : typeof above === 'number' && written > above
      ? 'above'
      : undefined
}

interface Entry {
  title?: string
  note?: string
  tag?: string
  tone?: string
  status?: string
}
export type News = 'new' | 'changed'

/**
 * What there is to point out in a list, by the place in it: entries that were not there, and those that mean something
 * else now. How long something still takes changes all the time, and that is nothing to point out. Neither is a time.
 */
export function newsAmong(before: readonly (Entry | null)[], now: readonly (Entry | null)[]): Map<number, News> {
  const meaning = (entry: Entry | null) => {
    const { title, note = '', tag, tone, status } = entry ?? {}
    return JSON.stringify([title, String(note).replace(/\d+(?:[.,:]\d+)*/g, '#'), tag, tone, status])
  }
  const known = new Set(before.map(meaning))
  // Several may have the same title, such as fog in one city and in another one.
  const titles = new Set(before.map((entry) => entry?.title))
  const found = new Map<number, News>()
  now.forEach((entry, i) => {
    if (!known.has(meaning(entry))) found.set(i, titles.has(entry?.title) ? 'changed' : 'new')
  })
  return found
}
