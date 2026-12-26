import type { ReactNode } from 'react'
import './paint.css'

/** Just enough colour to tell markup, code and words apart. */
export function paint(source: string): ReactNode[] {
  const out: ReactNode[] = []
  const re =
    /(<\/?script>)|(<{7} SEARCH|={7}|>{7} REPLACE)|(<\/?[A-Za-z]+(?=[\s>/])|\/>)|("[^"\n]*"|'[^'\n]*'|`[^`]*`)|(\buse[A-Z]\w+|\bdispatch|\$(?:step|set|show|h|part|text|at)\b)|(^#+ .*$)/gm
  let last = 0
  for (const m of source.matchAll(re)) {
    if (m.index > last) out.push(source.slice(last, m.index))
    const kind = m[1] ? 'script' : m[2] ? 'edit' : m[3] ? 'tag' : m[4] ? 'str' : m[5] ? 'hook' : 'head'
    out.push(
      <span key={m.index} className={`c-${kind}`}>
        {m[0]}
      </span>,
    )
    last = m.index + m[0].length
  }
  out.push(source.slice(last))
  return out
}
