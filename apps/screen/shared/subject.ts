import type { Kind } from '../../../examples/city/shared/catalog.ts'

/** What a screen can be about: everything that a sort of page has, and the light it is shown in. */
export interface Subject extends Kind {
  /** Which half of the theme, see src/theme.ts. */
  look: 'light' | 'dark'
}
