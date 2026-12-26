import { type CatalogInput, compile, defineCatalog, toJavaScript } from '@openagentui/core'
import { useMemo, useState } from 'react'
import type { Language } from '../common/language.tsx'
import { paint } from '../common/paint.tsx'
import { CHAT_WORDS } from './words.ts'

/** What stands behind an answer: the text the model wrote, and the program it becomes. */
export function Code({ language, source, catalog }: { language: Language; source: string; catalog: CatalogInput }) {
  const words = CHAT_WORDS[language]
  const [compiled, setCompiled] = useState(false)
  const program = useMemo(
    () => (compiled ? toJavaScript(compile(source, defineCatalog(catalog)).ops) : ''),
    [compiled, source, catalog],
  )
  return (
    <div className="code">
      <div className="code-views" role="group" aria-label={words.code}>
        <button type="button" aria-pressed={!compiled} onClick={() => setCompiled(false)}>
          {words.written}
        </button>
        <button type="button" aria-pressed={compiled} onClick={() => setCompiled(true)}>
          {words.compiled}
        </button>
      </div>
      <pre>{compiled ? (program ? paint(program) : words.noCode) : paint(source)}</pre>
    </div>
  )
}
