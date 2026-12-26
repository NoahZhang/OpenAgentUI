import type { Step } from '@openagentui/core'
import type { Language } from './language.tsx'

/** What should survive when the page is replaced by a newer version of itself. */
export interface Kept {
  steps?: readonly Step[]
  draft?: string
  language?: Language
  /** What the page was about, where that can be one thing or another. */
  about?: string
}

interface Hot {
  data?: Kept
  ready?: (start: (kept: Kept | undefined) => void) => void
  snapshot?: (state: () => Kept) => void
}
/** Only pages opened inside Claude have this. Elsewhere the page simply starts fresh. */
const hot = () => (globalThis as { claude?: { hot?: Hot } }).claude?.hot

export function resume(start: (kept: Kept) => void) {
  const h = hot()
  if (h?.ready) h.ready((kept) => start(kept ?? {}))
  else start(h?.data ?? {})
}
export const keep = (state: () => Kept) => hot()?.snapshot?.(state)

/** Small habits of whoever uses this browser. Some pages have no storage, and then it is not worth a word. */
export function habit(name: string, value?: string): string | null {
  try {
    if (value !== undefined) localStorage.setItem(`city-${name}`, value)
    return localStorage.getItem(`city-${name}`)
  } catch {
    return value ?? null
  }
}
