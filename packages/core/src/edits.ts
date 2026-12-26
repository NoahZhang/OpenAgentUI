/**
 * Follow-up requests change an existing document. The model may answer with a whole
 * new document or, for small changes, with search/replace blocks:
 *
 *   <<<<<<< SEARCH
 *   lines to find
 *   =======
 *   lines to put there
 *   >>>>>>> REPLACE
 */
const START = /^\s*<{5,}\s*SEARCH\s*$/
const MIDDLE = /^\s*={5,}\s*$/
const STOP = /^\s*>{5,}\s*REPLACE\s*$/

export interface Edit {
  find: string
  replace: string
}

/** Reads edit blocks from a stream. Decides on the first line whether this is an edit at all. */
export class EditReader {
  /** null until the first line shows it. */
  mode: 'edits' | 'document' | null = null
  private buf = ''
  private state: 'idle' | 'find' | 'replace' = 'idle'
  private find: string[] = []
  private replace: string[] = []

  /** Returns completed edits, or passes document text through. */
  push(chunk: string, final = false): { edits: Edit[]; text: string } {
    this.buf += chunk
    const edits: Edit[] = []
    if (this.mode === null) {
      const head = this.buf.replace(/^\s*(```[\w-]*[^\S\n]*(\n|$))?\s*/, '')
      if (head === '' && !final) return { edits, text: '' }
      if (/^<{1,7}(\s*S?E?A?R?C?H?)?$/.test(head) && head.length < 15 && !head.includes('\n') && !final)
        return { edits, text: '' }
      this.mode = /^<{5,}\s*SEARCH/.test(head) ? 'edits' : 'document'
    }
    if (this.mode === 'document') {
      const text = this.buf
      this.buf = ''
      return { edits, text }
    }
    const lines = this.buf.split('\n')
    this.buf = final ? '' : lines.pop()!
    for (const line of lines) {
      if (this.state === 'idle') {
        if (START.test(line)) {
          this.state = 'find'
          this.find = []
          this.replace = []
        }
      } else if (this.state === 'find') {
        if (MIDDLE.test(line)) this.state = 'replace'
        else this.find.push(line)
      } else if (STOP.test(line)) {
        edits.push({ find: this.find.join('\n'), replace: this.replace.join('\n') })
        this.state = 'idle'
      } else this.replace.push(line)
    }
    return { edits, text: '' }
  }
}

/** Apply one edit. Tolerates wrong indentation, but never guesses between two places. */
export function applyEdit(source: string, edit: Edit): { ok: true; source: string } | { ok: false; reason: string } {
  if (edit.find.trim() === '') {
    return source.trim() === ''
      ? { ok: true, source: edit.replace }
      : { ok: true, source: source.replace(/\s*$/, '\n') + edit.replace }
  }
  const first = source.indexOf(edit.find)
  if (first >= 0) {
    if (source.indexOf(edit.find, first + 1) >= 0)
      return { ok: false, reason: `This text appears more than once: ${clip(edit.find)}` }
    // A single line given without its indentation: indent the lines that replace it.
    const lead = source.slice(source.lastIndexOf('\n', first - 1) + 1, first)
    const reindent = lead !== '' && lead.trim() === '' && !edit.find.includes('\n')
    const replace = reindent
      ? edit.replace
          .split('\n')
          .map((l, i) => (i && l.trim() ? lead + l : l))
          .join('\n')
      : edit.replace
    return { ok: true, source: source.slice(0, first) + replace + source.slice(first + edit.find.length) }
  }
  const lines = source.split('\n')
  const wanted = edit.find.split('\n').map((l) => l.trim())
  while (wanted.length && wanted[0] === '') wanted.shift()
  while (wanted.length && wanted[wanted.length - 1] === '') wanted.pop()
  const hits: number[] = []
  for (let i = 0; i + wanted.length <= lines.length; i++)
    if (wanted.every((w, k) => lines[i + k].trim() === w)) hits.push(i)
  if (hits.length !== 1)
    return {
      ok: false,
      reason: `${hits.length ? 'This text appears more than once' : 'This text is not in the document'}: ${clip(edit.find)}`,
    }
  const at = hits[0]
  const indent = lines[at].length - lines[at].trimStart().length
  const given = edit.replace.split('\n')
  const base = Math.min(...given.filter((l) => l.trim()).map((l) => l.length - l.trimStart().length), Infinity)
  const shifted = given.map((l) => (l.trim() ? ' '.repeat(indent) + l.slice(Number.isFinite(base) ? base : 0) : l))
  const replaced = edit.replace.trim() === '' ? [] : shifted
  return { ok: true, source: [...lines.slice(0, at), ...replaced, ...lines.slice(at + wanted.length)].join('\n') }
}

function clip(s: string): string {
  const t = s.trim().replace(/\s+/g, ' ')
  return t.length > 60 ? t.slice(0, 60) + '…' : t
}
