/** By which column a table is sorted. With `down`, the largest comes first. */
export interface Order {
  key: string
  down: boolean
}

type Row = Record<string, unknown>

const isEmpty = (v: unknown) => v === null || v === undefined || v === '' || Number.isNaN(v)

/** An amount with its sign and unit: ¥3,200 or 12.5 km. A date has more than one number and is none. */
const AMOUNT = /^([+\-−]?)([^\d,.+\-−]{0,4})([+\-−]?)(\d[\d,]*(?:\.\d+)?)(\D{0,8})$/
/** What makes a number an amount. In "第 10 片区" or "8 号线" it is part of a name. */
const SIGN = /^(?:(?:US|HK)?[¥$€£₩]|[≈~])?$/
const UNIT = /^(?:[%‰°℃℉]|[万亿]?元?|[a-z]{1,3}[²³]?(?:\/[a-z]{1,3}[²³]?)?)$/i

/** The numbers in a column, if it has nothing else. Amounts count when all of them have the same unit. */
export function numbersOf(values: readonly unknown[]): (number | undefined)[] | undefined {
  let same: string | undefined
  const numbers: (number | undefined)[] = []
  for (const v of values) {
    if (isEmpty(v)) numbers.push(undefined)
    else if (typeof v === 'number') numbers.push(v)
    else {
      const amount = typeof v === 'string' ? AMOUNT.exec(v.trim()) : null
      if (!amount) return undefined
      const [, minus, sign, minusToo, digits, unit] = amount
      const around = `${sign.trim()} ${unit.trim()}`
      same ??= around
      if (same !== around) return undefined
      const n = Number(digits.replaceAll(',', ''))
      numbers.push(/[-−]/.test(minus + minusToo) ? -n : n)
    }
  }
  return numbers
}

/** Whether a column reads as numbers, which then line up on the right. Texts of nothing but digits are codes. */
export function isMeasured(values: readonly unknown[]): boolean {
  if (!numbersOf(values)) return false
  const texts = values.filter((v): v is string => typeof v === 'string' && !isEmpty(v)).map((v) => v.trim())
  if (!texts.length) return true
  const [, , sign, , , unit] = AMOUNT.exec(texts[0])!
  return SIGN.test(sign.trim()) && UNIT.test(unit.trim()) && texts.some((t) => /\D/.test(t))
}

/** What is empty comes last either way, and what is equal stays in the order it had. */
export function sorted<T extends Row>(rows: readonly T[], { key, down }: Order, language: string): T[] {
  const values = rows.map((r) => r[key])
  const numbers = numbersOf(values)
  const words = new Intl.Collator(language, { numeric: true })
  const texts = numbers ? [] : values.map((v) => (Array.isArray(v) ? v.join() : String(v ?? '')))
  const compare = (a: number, b: number) =>
    numbers ? (numbers[a] ?? 0) - (numbers[b] ?? 0) : words.compare(texts[a], texts[b])
  return rows
    .map((_, i) => i)
    .sort((a, b) => Number(isEmpty(values[a])) - Number(isEmpty(values[b])) || (down ? compare(b, a) : compare(a, b)))
    .map((i) => rows[i])
}

/** Pressing a title: numbers begin with the largest, words with the first. Then the other way round, then as it was. */
export function nextOrder(now: Order | undefined, key: string, values: readonly unknown[]): Order | undefined {
  const first = numbersOf(values) !== undefined
  if (now?.key !== key) return { key, down: first }
  return now.down === first ? { key, down: !first } : undefined
}
