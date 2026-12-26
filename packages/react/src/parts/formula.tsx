import { formulasIn } from '@openagentui/core'
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { forKatex } from '../latex.ts'

type Katex = typeof import('katex')['default']
let katex: Katex | undefined
let coming: Promise<Katex> | undefined
/** Most answers have no formula in them, so the library comes with the first one that does. */
const load = () => (coming ??= import('katex').then((m) => (katex = m.default)))

/** A formula in LaTeX. Its source is shown when it cannot be drawn. */
export function Formula({ tex, block = false }: { tex: string; block?: boolean }) {
  const box = useRef<HTMLSpanElement>(null)
  const [library, setLibrary] = useState(katex ? 'here' : 'coming')
  const [broken, setBroken] = useState<string>()
  useEffect(() => {
    let gone = false
    if (library === 'coming')
      load().then(
        () => gone || setLibrary('here'),
        () => gone || setLibrary('missing'),
      )
    return () => {
      gone = true
    }
  }, [library])
  useLayoutEffect(() => {
    if (library === 'here') setBroken(draw(tex, box.current!, block) ? undefined : tex)
  }, [library, tex, block])
  return (
    <span className="oaui-math" data-block={block || undefined}>
      <span ref={box} />
      {library === 'coming' && <span className="oaui-wait" role="status" aria-label={tex} />}
      {(library === 'missing' || broken === tex) && <code className="oaui-code">{tex}</code>}
    </span>
  )
}

function draw(tex: string, box: HTMLElement, displayMode: boolean): boolean {
  const source = forKatex(tex)
  // Without trust there are no links, pictures or styles. The limits keep one formula from filling the page.
  const options = { displayMode, trust: false, strict: 'ignore', maxSize: 10, maxExpand: 500 } as const
  try {
    katex!.render(source, box, options)
    // Without the styles of KaTeX the browser has to lay the formula out itself. All but old ones can.
    const hidden = box.querySelector('.katex-mathml')
    if (hidden && getComputedStyle(hidden).position !== 'absolute')
      katex!.render(source, box, { ...options, output: 'mathml' })
    return true
  } catch {
    box.replaceChildren()
    return false
  }
}

/** A text that is no Markdown, such as a title or a field of the data, with the formulas in it drawn. */
export function withFormulas(text: string | undefined): ReactNode {
  const found = typeof text === 'string' ? formulasIn(text) : []
  if (!text || found.length === 0) return text
  let done = 0
  const parts = found.map(({ at, end, v }) => {
    const before = text.slice(done, at)
    done = end
    return (
      <span key={at}>
        {before}
        <Formula tex={v} />
      </span>
    )
  })
  return (
    <>
      {parts}
      {text.slice(done)}
    </>
  )
}
