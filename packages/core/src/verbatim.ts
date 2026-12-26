/**
 * What is taken as it stands in the middle of a text: `code`, and formulas in LaTeX, written
 * $…$ or \(…\) in a line and $$…$$ or \[…\] on lines of their own. The compiler asks where they
 * are because braces and angle brackets mean something else there, the reader of Markdown
 * because it has to draw them. Both have to get the same answer.
 */
export interface Verbatim {
  type: 'code' | 'math'
  /** What is between the marks. */
  v: string
  /** Just behind it. */
  end: number
  /** A formula that stands on its own. */
  block?: boolean
}

/**
 * While a text is still being written:
 * wait    - this is one, but its end is missing. Half a formula says nothing, so nothing of it is shown
 * perhaps - it could become one. $5 can be shown as it is, up to a character that would mean something
 */
export type Undecided = 'wait' | 'perhaps'

export function verbatimAt(s: string, at: number): Verbatim | null
export function verbatimAt(s: string, at: number, final: boolean): Verbatim | Undecided | null
export function verbatimAt(s: string, at: number, final = true): Verbatim | Undecided | null {
  if (s[at] === '`') return code(s, at, final)
  return s[at] === '$' || s[at] === '\\' ? formula(s, at, final) : null
}

/** The formulas in a text that is not Markdown: what an expression gives, or a field of the data. */
export function formulasIn(s: string): (Verbatim & { at: number })[] {
  const out: (Verbatim & { at: number })[] = []
  if (/\$|\\[([]/.test(s))
    for (let i = 0; i < s.length; ) {
      const found = s[i] === '`' ? null : verbatimAt(s, i)
      if (found) out.push({ ...found, at: i })
      i = found?.end ?? i + 1
    }
  return out
}

/** Behind the backslash of a command. Behind `\n` it may just be the next line, where a formula can have several. */
const COMMAND = /^(?:[a-mo-tvwyzA-Z]|[()[\]{},;:!|%&#_])/
const WITH_N = { line: /^n[a-z]/, block: /^n(?:abla|eq|eg|mid|otin)(?![a-z])/ }

/**
 * In the texts of a program a backslash is something special: "\frac" gives a form feed and "rac", "\sum" just "sum". A
 * formula needs two of them there, and that is easily forgotten. This gets the pieces of one text as they stand in the
 * source, between its values, and adds what is missing. Undefined when nothing is.
 */
export function latexIn(pieces: readonly string[]): string[] | undefined {
  const whole = pieces.join('0')
  const missing = new Set<number>()
  // `\\(` has both already, and must not pass for the beginning of `\(…\)`.
  const single = whole.replace(/\\\\(?=[()[\]])/g, '  ')
  for (const { at, end, block } of formulasIn(single)) {
    const commands: number[] = []
    const breaks: number[] = []
    for (const { 0: run, index } of whole.slice(at, end).matchAll(/\\+/g)) {
      const from = at + index
      const next = whole.slice(from + run.length, from + run.length + 8)
      const one = run.length % 2 === 1 && (COMMAND.test(next) || WITH_N[block ? 'block' : 'line'].test(next))
      if (one) commands.push(from + run.length - 1)
      // Whoever forgot it in one place also means the end of a line of a matrix by two.
      if (run.length === (one ? 3 : 2) && (one || !/^[a-z]/i.test(next))) breaks.push(from, from + 1)
    }
    if (commands.length) for (const i of [...commands, ...breaks]) missing.add(i)
  }
  if (missing.size === 0) return
  let from = 0
  return pieces.map((piece) => {
    const start = from
    from += piece.length + 1
    return piece.replace(/\\/g, (one, i: number) => (missing.has(start + i) ? '\\\\' : one))
  })
}

/** It ends with as many backticks as it began with, in the same line. */
function code(s: string, at: number, final: boolean): Verbatim | Undecided | null {
  let from = at
  while (s[from] === '`') from++
  for (let i = from; s[i] !== '\n'; i++) {
    if (i >= s.length) return final ? null : 'perhaps'
    if (s[i] !== '`') continue
    const start = i
    while (s[i + 1] === '`') i++
    if (i + 1 === s.length && !final) return 'perhaps' // one more may follow
    if (i + 1 - start !== from - at) continue
    const v = s.slice(from, start)
    // `` `a` `` has blanks so that the backticks inside can be told from those around it.
    return { type: 'code', v: /^ .*\S.* $/.test(v) ? v.slice(1, -1) : v, end: i + 1 }
  }
  return null
}

/** What no sentence has. */
const SIGN = /[\\^_={}]/
/** What a sentence has and a formula does not, unless it is in \text{…}. */
const WORDS = /[a-z]{2}\s|\s[a-z]{2}|[\u2E80-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]/i
const PUNCTUATION = /[\u3001-\u301F\uFF01-\uFF0F\uFF1A-\uFF20¥€￥“”‘’]/
const AS_TEXT = /\\(?:text[a-z]*|mathrm|mbox|operatorname)\*?\s*\{[^{}]*\}/g
/** Braces belong to a formula after one of these. In "$5 {unit}" they hold an expression. */
const TAKES_BRACES = /(?:[\^_{}\]]|\\[a-z]+\*?\s*)$/i
/** <Badge tone="good">, but not the < in $a<b$. */
const TAG = /^<(?:[a-z][\w.]*(?:\s+[\w:-]+)*(?:\s*\/?>|\s+[\w:-]+\s*=|\s+\{)|\/[a-z]|!--|>)/i
/** Nothing in front of it in its line, except what opens a quote, a list or an element. */
const LINE_START = /^[\s>]*(?:(?:[-*+]|\d+[.)])\s+)?$|[>\uE001]\s*$/
const EMPTY_LINE = /^\n[ \t\r>]*\n/
/** After that much, the end is taken for forgotten. */
const LONGEST = 2000

function formula(s: string, at: number, final: boolean): Verbatim | Undecided | null {
  const open = ['$$', '$', '\\(', '\\['].find((o) => s.startsWith(o, at))
  if (!open) return null
  const from = at + open.length
  const inLine = open === '$'
  if (open[0] === '$' && from >= s.length) return final ? null : 'wait' // $, $$ or $$$?
  if (open === '$$' && s[from] === '$') return null

  if (inLine) {
    // US$5, 5$, and ${total}, which is a dollar sign and an expression.
    const before = s[at - 1] ?? ''
    if (/[a-z$]/i.test(before) || (/\d/.test(before) && !/[a-z\\]/i.test(s[from]))) return null
    if (/[\s{}\]),;:]/.test(s[from]) || PUNCTUATION.test(s[from])) return null
  }

  const close = { $: '$', $$: '$$', '\\(': '\\)', '\\[': '\\]' }[open]!
  const block = open === '$$' || open === '\\['
  const own = block && LINE_START.test(s.slice(s.lastIndexOf('\n', at - 1) + 1, at))
  const alone = own && /^[ \t\r]*(?:\n|$)/.test(s.slice(from, from + 40)) // the mark has a line to itself
  let end = -1
  let gap = -1 // the first empty line
  let i = from
  for (; i < s.length && i - from < LONGEST; i++) {
    if (s.startsWith(close, i)) {
      end = i
      break
    }
    const ch = s[i]
    if (ch === '\\') i++
    else if (ch === '\uE000') return null
    else if (ch === '\n') {
      if (!own) return null
      if (!EMPTY_LINE.test(s.slice(i, i + 80))) continue
      if (!alone) return null
      if (gap < 0) gap = i
    } else if (inLine && ch === '{' && !TAKES_BRACES.test(s.slice(from, i))) return null
    else if (inLine && ch === '<' && TAG.test(s.slice(i, i + 200))) return null
  }

  if (end < 0) {
    const soFar = s.slice(from, i)
    if (i >= s.length && !final) return !inLine || likely(soFar) ? 'wait' : 'perhaps'
    // Its end is missing. An empty line, or the end of the answer, will do.
    const stop = gap > 0 ? gap : i >= s.length ? s.length : -1
    if (!own || stop < 0 || !SIGN.test(s.slice(from, stop))) return null
    return { type: 'math', v: s.slice(from, stop).trim(), end: stop, block }
  }

  const v = s.slice(from, end).trim()
  end += close.length
  const next = s[end] ?? ''
  if (v === '') return null
  if (inLine) {
    if (/\s/.test(s[end - 2])) return null // $5 and $10
    if (next === '' && !final) return likely(v) ? 'wait' : 'perhaps'
    if (/\d/.test(next)) return null // $5-$10
    if (/[a-z]/i.test(next) && v.length > 3 && !SIGN.test(v)) return null // $HOME/$USER, but the $n$th
    if (PUNCTUATION.test(v.replace(AS_TEXT, ''))) return null
  }
  if (!SIGN.test(v)) {
    if (open === '\\[' && !/^\s/.test(s[from])) return null // \[3\] is only a 3 in brackets
    if (WORDS.test(v)) {
      // Nothing but words is a formula only when it has the line to itself.
      const rest = /^[ \t\r]*(\n|$)/.exec(s.slice(end, end + 40))
      if (!own || !rest) return null
      if (rest[1] === '' && !final) return 'wait'
    }
  }
  return { type: 'math', v, end, block }
}

/** Whether something without an end reads like a formula so far. An amount does not: $500 a month */
const likely = (soFar: string) => SIGN.test(soFar) || !(/^\d/.test(soFar) || WORDS.test(soFar))
