import { unique } from '../../../examples/city/test/serve.ts'
import { screenOptions } from '../server/options.ts'
import { SUBJECTS } from '../subjects.ts'

/**
 * The server of the big screen, with subjects that only this run has. There is a limit to how many screens a subject
 * may have, and some databases are used by several tests at once, or again and again.
 */
export const ownScreens = {
  ...screenOptions,
  kinds: Object.fromEntries(
    Object.entries(SUBJECTS).map(([name, kind]) => [name, { ...kind, id: `${kind.id}-${unique}` }]),
  ),
}
