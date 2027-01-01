import { sentenceBefore } from './pages.ts'
import type { Json } from './types.ts'
import { type Verbatim, verbatimAt } from './verbatim.ts'

/**
 * A small Markdown reader for text that is still being written. Unfinished marks
 * (an open **, half a link, a lone "#") are closed or hidden, never shown raw.
 * Components and {expressions} arrive as atoms: placeholders that keep their place
 * in the text without the reader knowing what they are.
 */
export type Md =
  | { t: 'el'; type: string; attrs?: Record<string, Json>; kids: Md[] }
  | { t: 'text'; v: string }
  | { t: 'atom'; i: number }
  /** The space in `{a} {b}`, or the end of the line between them. It counts if both turn out to be text, and not between two components. */
  | { t: 'gap'; v: ' ' | '\n' }

const OPEN = '\uE000'
const CLOSE = '\uE001'
export const atom = (i: number) => OPEN + i + CLOSE

/**
 * Quotes, lists and marks go this many levels deep. Beyond that, marks are only text, and lists go no further in. Nobody
 * means it, but a model that got stuck writes the same mark a thousand times, and every level takes room on the stack.
 */
const DEEPEST = 20

const ATOMS_ONLY = /^(?:\uE000\d+\uE001\s*)+$/
const CJK = /[\u2E80-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF\u3000-\u303F]/

export function parseBlocks(raw: string, final: boolean, depth = 0): Md[] {
  const lines = raw.split('\n')
  const out: Md[] = []
  let para: string[] = []

  const flush = (last: boolean) => {
    if (para.length === 0) return
    const kids = parseInline(joinLines(para), final || !last)
    if (kids.length) out.push({ t: 'el', type: 'p', kids })
    para = []
  }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const s = line.trim()
    const isLast = lines.slice(i + 1).every((l) => l.trim() === '')
    const open = isLast && !final // this line may still grow

    if (s === '') {
      flush(false)
      continue
    }
    if (/^(?:\$\$|\\\[)/.test(s)) {
      const at = lines.slice(0, i).reduce((n, l) => n + l.length + 1, line.indexOf(s))
      const formula = verbatimAt(raw, at)
      // A full stop behind it goes with it. Alone it would take up a line.
      const after = formula && raw.slice(formula.end).split('\n', 1)[0].trim()
      if (formula && /^[.,;。，；]?$/.test(after!)) {
        flush(false)
        out.push(asElement({ ...formula, v: formula.v + after }))
        i += raw.slice(at, formula.end).split('\n').length - 1
        continue
      }
    }
    if (ATOMS_ONLY.test(s)) {
      flush(false)
      if (out.at(-1)?.t === 'atom') out.push({ t: 'gap', v: '\n' })
      out.push(...parseInline(s, true).map((m): Md => (m.t === 'text' ? { t: 'gap', v: ' ' } : m)))
      continue
    }
    if (open && /^(#{1,4}|[-*+]{1,3}|\d+[.)]?|>|\|)$/.test(s)) {
      flush(false)
      break // half a marker: wait for the rest
    }
    const heading = s.match(/^(#{1,4})\s+(.*)$/)
    if (heading) {
      flush(false)
      out.push({ t: 'el', type: 'h' + heading[1].length, kids: parseInline(heading[2].replace(/\s#+$/, ''), !open) })
      continue
    }
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(s)) {
      flush(false)
      out.push({ t: 'el', type: 'hr', kids: [] })
      continue
    }
    if (s.startsWith('>') && depth < DEEPEST) {
      flush(false)
      const quoted: string[] = []
      for (; i < lines.length && lines[i].trim().startsWith('>'); i++) quoted.push(lines[i].trim().replace(/^>\s?/, ''))
      i--
      const kids = parseBlocks(quoted.join('\n'), final || i < lines.length - 1, depth + 1)
      out.push({ t: 'el', type: 'blockquote', kids })
      continue
    }
    if (LIST.test(s)) {
      flush(false)
      const [list, next] = parseList(lines, i, final)
      out.push(list)
      i = next - 1
      continue
    }
    if (s.startsWith('|')) {
      const rows: string[] = []
      let j = i
      for (; j < lines.length && lines[j].trim().startsWith('|'); j++) rows.push(lines[j].trim())
      const growing = !final && lines.slice(j).every((l) => l.trim() === '')
      const table = parseTable(rows, growing)
      if (table) {
        flush(false)
        out.push(table)
        i = j - 1
        continue
      }
    }
    para.push(s)
  }
  flush(true)
  return out
}

const LIST = /^(?:[-*+]|\d+[.)])\s+/

function parseList(lines: string[], start: number, final: boolean, depth = 0): [Md, number] {
  const indentOf = (l: string) => l.length - l.trimStart().length
  const base = indentOf(lines[start])
  // Something else between the steps, such as code, ends a list. The next one goes on counting.
  const first = /^(\d+)[.)]/.exec(lines[start].trim())
  const ordered = first !== null
  const items: Md[] = []
  let i = start
  while (i < lines.length) {
    const line = lines[i]
    const s = line.trim()
    if (s === '') {
      // A blank line ends the list unless another item follows.
      let k = i
      while (k < lines.length && lines[k].trim() === '') k++
      if (
        k < lines.length &&
        LIST.test(lines[k].trim()) &&
        indentOf(lines[k]) >= base &&
        (indentOf(lines[k]) > base + 1 || /^\d/.test(lines[k].trim()) === ordered)
      ) {
        i = k
        continue
      }
      break
    }
    if (!LIST.test(s) || indentOf(line) < base) break
    if (indentOf(line) > base + 1 && items.length && depth < DEEPEST) {
      const [nested, next] = parseList(lines, i, final, depth + 1)
      ;(items[items.length - 1] as { kids: Md[] }).kids.push(nested)
      i = next
      continue
    }
    const text = [s.replace(LIST, '')]
    i++
    while (i < lines.length && lines[i].trim() !== '' && !LIST.test(lines[i].trim()) && indentOf(lines[i]) > base)
      text.push(lines[i++].trim())
    const growing = !final && lines.slice(i).every((l) => l.trim() === '')
    items.push({ t: 'el', type: 'li', kids: parseInline(joinLines(text), !growing) })
  }
  const from = Number(first?.[1] ?? 1)
  return [{ t: 'el', type: ordered ? 'ol' : 'ul', ...(from !== 1 && { attrs: { start: from } }), kids: items }, i]
}

function parseTable(rows: string[], growing: boolean): Md | null {
  const isRule = rows.length > 1 && /^\|?[\s:|-]+\|?$/.test(rows[1])
  if (!isRule && !(growing && rows.length === 1)) return null
  const align = isRule
    ? cellsOf(rows[1]).map((c) => (/^:-+:$/.test(c) ? 'center' : /-:$/.test(c) ? 'right' : 'left'))
    : []
  const toRow = (row: string, type: string, last: boolean): Md => ({
    t: 'el',
    type: 'tr',
    kids: cellsOf(row).map((c, i) => ({
      t: 'el' as const,
      type,
      attrs: { align: align[i] ?? 'left' },
      kids: parseInline(c, !(growing && last)),
    })),
  })
  const body = isRule ? rows.slice(2) : []
  return {
    t: 'el',
    type: 'table',
    kids: [toRow(rows[0], 'th', rows.length === 1), ...body.map((r, i) => toRow(r, 'td', i === body.length - 1))],
  }
}

/** A bar in code or in a formula ends no cell, and \| is only a bar. */
function cellsOf(row: string): string[] {
  const s = row.replace(/^\|/, '')
  const cells = ['']
  for (let i = 0; i < s.length; ) {
    const end = verbatimAt(s, i)?.end ?? i + (s[i] === '\\' ? 2 : 1)
    const piece = s.slice(i, end)
    if (piece !== '|') cells[cells.length - 1] += piece.replaceAll('\\|', '|')
    else if (end < s.length) cells.push('')
    i = end
  }
  return cells.map((c) => c.trim())
}

/** Soft line breaks become a space, except between two CJK characters, where a space would be wrong. */
function joinLines(lines: string[]): string {
  let out = ''
  for (const line of lines) {
    if (out && !(CJK.test(out[out.length - 1]) && CJK.test(line[0]))) out += ' '
    out += line
  }
  return out
}

/** Whatever a backslash can stand before, to be only itself. */
const ESCAPED = /[!-/:-@[-`{-~]/

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: '\u00A0',
  middot: '·',
  ndash: '–',
  mdash: '—',
}
export function decodeEntities(s: string): string {
  return s.replace(/&(#\d+|#x[\da-f]+|[a-z]+);/gi, (all, name: string) => {
    if (name[0] === '#') {
      const code = name[1].toLowerCase() === 'x' ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10)
      return code > 31 && code < 0x110000 && !(code >= 0xe000 && code <= 0xe001) ? String.fromCodePoint(code) : all
    }
    return ENTITIES[name.toLowerCase()] ?? all
  })
}

const asElement = ({ type, v, block }: Verbatim): Md => ({
  t: 'el',
  type,
  ...(block && { attrs: { block } }),
  kids: [{ t: 'text', v }],
})

export function parseInline(s: string, final: boolean, depth = 0): Md[] {
  const out: Md[] = []
  const deeper = depth < DEEPEST
  let text = ''
  const flush = () => {
    if (text) out.push({ t: 'text', v: decodeEntities(text) })
    text = ''
  }
  const wrap = (type: string, inner: string, closed: boolean) => {
    flush()
    const kids = parseInline(inner, closed || final, depth + 1)
    if (kids.length) out.push({ t: 'el', type, kids })
  }

  let i = 0
  while (i < s.length) {
    const ch = s[i]
    if (ch === OPEN) {
      const end = s.indexOf(CLOSE, i)
      flush()
      out.push({ t: 'atom', i: Number(s.slice(i + 1, end)) })
      i = end + 1
      continue
    }
    const verbatim = verbatimAt(s, i)
    if (verbatim) {
      flush()
      if (verbatim.v) out.push(asElement(verbatim))
      i = verbatim.end
      continue
    }
    if (ch === '\\' && ESCAPED.test(s[i + 1] ?? '')) {
      text += s[i + 1]
      i += 2
      continue
    }
    if (ch === '`') {
      const marks = /^`+/.exec(s.slice(i))![0]
      const inner = s.slice(i + marks.length)
      if (!final) {
        flush()
        // Backticks at the end of it may be the first of those that close it.
        const v = inner.replace(/`+$/, '')
        if (v) out.push(asElement({ type: 'code', v, end: s.length }))
        break
      }
      text += marks
      i += marks.length
      continue
    }
    const pair = !deeper ? '' : s.startsWith('**', i) ? '**' : s.startsWith('~~', i) ? '~~' : ''
    if (pair) {
      const end = find(s, pair, i + 2)
      const inner = end > 0 ? s.slice(i + 2, end) : s.slice(i + 2)
      if (end > i + 2 || (end < 0 && !final)) {
        // While growing, a single trailing "*" is the first half of the closing pair.
        wrap(pair === '**' ? 'strong' : 'del', end > 0 ? inner : inner.replace(/[*~]$/, ''), end > 0)
        i = end > 0 ? end + 2 : s.length
        continue
      }
    }
    if (deeper && (ch === '*' || (ch === '_' && !/\w/.test(s[i - 1] ?? ''))) && !pair) {
      const next = s[i + 1]
      if (next === undefined && !final) break // half a mark
      if (next && /\S/.test(next)) {
        const end = findClosing(s, i + 1, ch)
        if (end > 0 || !final) {
          wrap('em', end > 0 ? s.slice(i + 1, end) : s.slice(i + 1), end > 0)
          i = end > 0 ? end + 1 : s.length
          continue
        }
      }
    }
    if (ch === '[' && s[i + 1] === '^') {
      const mark = s.slice(i).match(/^\[\^(\d{1,4})\]/)
      if (mark) {
        flush()
        out.push({
          t: 'el',
          type: 'cite',
          attrs: { n: Number(mark[1]), said: sentenceBefore(s, i).replace(/\uE000\d+\uE001/g, ' ') },
          kids: [],
        })
        i += mark[0].length
        continue
      }
      if (!final && /^\[\^\d{0,4}$/.test(s.slice(i))) break // half a reference
    }
    if (deeper && ch === '[') {
      const m = s.slice(i).match(/^\[([^\]]*)\]\(([^)\s]*)\)/)
      if (m) {
        flush()
        // Put together from data, an address could carry some of it away. The compiler explains what to write instead.
        const href = m[2].includes(OPEN) ? undefined : safeUrl(m[2])
        const kids = parseInline(m[1], true, depth + 1)
        if (href) out.push({ t: 'el', type: 'a', attrs: { href }, kids })
        else if (href === undefined) out.push({ t: 'el', type: 'a', kids })
        else out.push(...kids)
        i += m[0].length
        continue
      }
      const partial = !final && s.slice(i).match(/^\[([^\]]*)(?:\]\([^)]*)?$/)
      if (partial) {
        flush()
        out.push(...parseInline(partial[1], false, depth + 1))
        i = s.length
        continue
      }
    }
    text += ch
    i++
  }
  flush()
  return out
}

/** Text without any marks, for labels in a drawing. Only references are read. */
export function parsePlain(s: string): Md[] {
  const out: Md[] = []
  for (const piece of s
    .replace(/\s+/g, ' ')
    .trim()
    .split(/(\uE000\d+\uE001|\[\^\d{1,4}\])/)) {
    if (piece === '') continue
    if (piece[0] === OPEN) out.push({ t: 'atom', i: Number(piece.slice(1, -1)) })
    else if (/^\[\^\d+\]$/.test(piece))
      out.push({
        t: 'el',
        type: 'cite',
        attrs: { n: Number(piece.slice(2, -1)), said: s.replace(/\uE000\d+\uE001|\[\^\d+\]/g, ' ').trim() },
        kids: [],
      })
    else out.push({ t: 'text', v: decodeEntities(piece.replace(new RegExp(`\\\\(${ESCAPED.source})`, 'g'), '$1')) })
  }
  return out
}

/** Where a mark is next. In code and in formulas it is none. */
function find(s: string, mark: string, from: number, fits = (_at: number) => true): number {
  for (let i = from; i < s.length; ) {
    const verbatim = verbatimAt(s, i)
    if (!verbatim && s.startsWith(mark, i) && fits(i)) return i
    i = verbatim?.end ?? i + (s[i] === '\\' ? 2 : 1)
  }
  return -1
}

const findClosing = (s: string, from: number, mark: string): number =>
  find(
    s,
    mark,
    from,
    (i) =>
      /\S/.test(s[i - 1]) && s[i + 1] !== mark && s[i - 1] !== mark && !(mark === '_' && /\w/.test(s[i + 1] ?? '')),
  )

/** Websites, mail, and pages of this same site. */
export function safeUrl(url: string): string | null {
  return /^(https?:\/\/|mailto:|\/(?![/\\]))/i.test(url.trim()) ? url.trim() : null
}
