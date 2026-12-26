import type { Catalog } from './catalog.ts'
import { type Program, StreamCompiler } from './compiler.ts'
import { applyEdit, EditReader } from './edits.ts'
import type { Diagnostic, Json, ProgramOp } from './types.ts'

export interface SessionOptions {
  catalog: Catalog
  /** The document this answer may change, or several of them, the likeliest first. Leave out for a new one. */
  base?: string | string[]
  /**
   * Updates to the program. `fresh` marks the start of a new version: hand those to
   * runtime.replace(), the rest to runtime.apply().
   */
  onProgram: (ops: ProgramOp[], fresh: boolean) => void
  /** A data request is fully written: fetch it now, the component will need it in a moment. */
  onQuery?: (source: string, params: Json) => void
}

export interface SessionResult {
  /** The document after this answer. */
  source: string
  kind: 'document' | 'edits'
  /** Edits that could not be applied, with the reason. */
  failed: string[]
  diagnostics: Diagnostic[]
}

/** One model answer, from the first token to the finished document. Works on a server and in a browser. */
export class UiSession {
  private readonly o: SessionOptions
  private readonly reader = new EditReader()
  private compiler: StreamCompiler | null = null
  private source: string
  /** Others it may be about, as long as nothing has been changed. */
  private others: string[]
  private failed: string[] = []
  private fresh = true

  constructor(options: SessionOptions) {
    this.o = options
    const [first = '', ...others] = [options.base ?? ''].flat()
    this.source = first
    this.others = others
  }

  push(delta: string) {
    this.take(this.reader.push(delta))
  }

  end(): SessionResult {
    this.take(this.reader.push('', true))
    if (this.reader.mode === 'edits')
      return { source: this.source, kind: 'edits', failed: this.failed, diagnostics: this.compiler?.diagnostics ?? [] }
    this.compiler ??= this.newCompiler()
    this.send(this.compiler.end())
    return { source: this.compiler.source, kind: 'document', failed: [], diagnostics: this.compiler.diagnostics }
  }

  private take(part: { edits: { find: string; replace: string }[]; text: string }) {
    for (const edit of part.edits) {
      let r = applyEdit(this.source, edit)
      for (const other of r.ok ? [] : this.others) {
        const there = applyEdit(other, edit)
        if (!there.ok) continue
        r = there
        break
      }
      if (!r.ok) {
        this.failed.push(r.reason)
        continue
      }
      this.others = []
      this.source = r.source
      this.compiler = this.newCompiler()
      const ops = [...this.compiler.push(this.source), ...this.compiler.end()]
      this.o.onProgram(ops, true) // the runtime works out what is different
    }
    if (part.text) {
      this.compiler ??= this.newCompiler()
      this.send(this.compiler.push(part.text))
    }
  }

  private send(ops: ProgramOp[]) {
    if (ops.length === 0) return
    this.o.onProgram(ops, this.fresh)
    this.fresh = false
  }

  private newCompiler(): StreamCompiler {
    return new StreamCompiler({ catalog: this.o.catalog, onQuery: this.o.onQuery })
  }
}

export interface Compiled {
  /** The program, for a Runtime. */
  ops: ProgramOp[]
  /** The same as the compiler understands it, for outline(). */
  program: Program
  diagnostics: Diagnostic[]
}

/** Compile a finished document in one go. */
export function compile(source: string, catalog: Catalog, onQuery?: SessionOptions['onQuery']): Compiled {
  const c = new StreamCompiler({ catalog, onQuery })
  return { ops: [...c.push(source), ...c.end()], program: c.program, diagnostics: c.diagnostics }
}
