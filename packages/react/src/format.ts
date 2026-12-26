/** Numbers and times the way people write them in one language. */
export interface Format {
  /** Digits follow the size of the number unless given. */
  number(value: unknown, digits?: number): string
  /** Short enough for a chart: 12000 becomes 12K, or 1.2万. `digits` are those of its neighbours: next to 5.1, five is 5.0. */
  compact(value: unknown, digits?: number): string
  /** All numbers along an axis: short where that saves room, but never rounded. */
  ticks(values: readonly unknown[]): string[]
  /** With its unit: "35%", "12 km", "$4.80", "$120m". */
  unit(value: unknown, unit?: string, digits?: number): string
  time(at?: number): string
}

/** The sign of a currency stands before the number, everything else after it: "$m" is $120m. */
export function aroundNumber(unit: string | undefined): { before: string; after: string } {
  const sign = /^([A-Z]{0,3}\p{Sc})\s*(.*)$/u.exec(unit ?? '')
  return sign ? { before: sign[1], after: sign[2] } : { before: '', after: unit ?? '' }
}

/**
 * Whether numbers are years, as nobody writes 2,024. All of them have to look like one, and an amount of that size
 * would have a unit.
 */
export function areYears(numbers: readonly unknown[], unit?: string): boolean {
  if (unit && !/^(年|year)$/i.test(unit)) return false
  const there = numbers.filter((v) => v !== null && v !== undefined)
  return there.length > 0 && there.every((v) => Number.isInteger(v) && (v as number) >= 1900 && (v as number) < 2100)
}

/**
 * One number alone could be an amount as well, so its unit or its label has to say that it is a year. "Last year" and
 * "per year" say something else.
 */
export function isYear(value: unknown, label?: string, unit?: string): boolean {
  if (!areYears([value], unit)) return false
  return !!unit || /年份$|(?<!\b(?:this|last|next|past|previous|full|per|a|each|every) )\byear$/i.test(label ?? '')
}

/** The day in "2026-12-25" or "2026-12-25T08:00:00Z". Anything else is none, and neither is February 30. */
export function dayOf(text: unknown): string | undefined {
  const day = /^\d{4}-\d\d-\d\d(?!\d)/.exec(String(text ?? ''))?.[0]
  const real = day !== undefined && new Date(`${day}T00:00:00Z`).toJSON()?.startsWith(day)
  return real ? day : undefined
}

/** 0 is Sunday. Where the browser cannot tell, it is Monday, as in most countries. */
export function firstDayOfWeek(language: string): 0 | 1 | 2 | 3 | 4 | 5 | 6 {
  const l = new Intl.Locale(language) as { getWeekInfo?: () => { firstDay: number }; weekInfo?: { firstDay: number } }
  return (((l.getWeekInfo?.() ?? l.weekInfo)?.firstDay ?? 1) % 7) as 0 | 1 | 2 | 3 | 4 | 5 | 6
}

/** Near zero, two places would leave nothing of 0.004. Six are the end: what is smaller is what 0.1 + 0.2 - 0.3 leaves. */
const placesFor = (abs: number) =>
  abs >= 1000 ? 0 : abs >= 100 ? 1 : Math.max(2, Math.min(6, 1 - Math.floor(Math.log10(abs))))

/** How many digits stand after the point when a number is written the usual way. */
export function digitsOf(n: number): number {
  const abs = Math.abs(n)
  return Number.isFinite(n) ? (String(Number(abs.toFixed(placesFor(abs)))).split('.')[1]?.length ?? 0) : 0
}

const known = new Map<string, Format>()

export function formatIn(language: string): Format {
  let f = known.get(language)
  if (!f) known.set(language, (f = make(language)))
  return f
}

function make(language: string): Format {
  // Making a formatter takes far longer than using it, and an interface can have hundreds of numbers. So keep them.
  const short = new Intl.NumberFormat(language, { notation: 'compact', maximumFractionDigits: 1 })
  // Twelve digits are more than anybody writes, and too few to show that 0.1 + 0.2 is not quite 0.3.
  const exact = { maximumSignificantDigits: 12 } as const
  const inFull = new Intl.NumberFormat(language, exact)
  const inShort = new Intl.NumberFormat(language, { ...exact, notation: 'compact' })
  const clock = new Intl.DateTimeFormat(language, {
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
    hour12: false,
  })
  const plain = new Map<string, Intl.NumberFormat>()
  const withDigits = (least: number, most: number) => {
    const key = `${least}-${most}`
    let n = plain.get(key)
    if (!n) {
      n = new Intl.NumberFormat(language, { minimumFractionDigits: least, maximumFractionDigits: most })
      plain.set(key, n)
    }
    return n
  }
  const f: Format = {
    number(v, digits) {
      const n = typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : v
      if (typeof n !== 'number') return v === null || v === undefined || v === '' ? '—' : String(v)
      if (!Number.isFinite(n)) return '—'
      const abs = Math.abs(n)
      const max = digits ?? (Number.isInteger(n) ? 0 : placesFor(abs))
      const most = Math.max(0, Math.min(8, max))
      const least = digits === undefined || digits === null ? 0 : most
      // What rounds to nothing is "0", also from below: not "-0".
      return withDigits(least, most).format(abs * 10 ** most < 0.5 ? 0 : n)
    },
    compact(v, digits) {
      if (typeof v !== 'number') return String(v ?? '')
      const abs = Math.abs(v)
      return abs >= 10_000 ? short.format(v) : f.number(v, digits && Math.min(digits, placesFor(abs)))
    },
    ticks(values) {
      const each = (say: (v: number) => string) => values.map((v) => (typeof v === 'number' ? say(v) : String(v ?? '')))
      // An axis does not have to begin at zero. With one digit, every number between 36,500 and 36,700 would be 3.7万.
      const brief = each((v) => (Math.abs(v) >= 10_000 ? inShort : inFull).format(v))
      const full = each((v) => inFull.format(v))
      const longest = (list: string[]) => Math.max(...list.map((s) => s.length))
      return longest(brief) < longest(full) ? brief : full
    },
    unit(v, unit, digits) {
      const s = f.number(v, digits)
      if (!unit || s === '—') return s
      const { before, after } = aroundNumber(unit)
      if (before) return `${s.startsWith('-') ? '-' : ''}${before}${s.replace('-', '')}${after}`
      return /^[%‰°]/.test(unit) ? s + unit : `${s} ${unit}`
    },
    time: (at) => (at && !Number.isNaN(new Date(at).getTime()) ? clock.format(at) : '—'),
  }
  return f
}
