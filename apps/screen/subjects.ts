import { CITY } from './city/kind.ts'
import { FLIGHTS } from './flights/kind.ts'
import type { Subject } from './shared/subject.ts'

/**
 * What the screen can be about. The first is the usual one. Another one is chosen by its name in
 * the address of the page: /?about=city. The page tells the server which one it shows, so the
 * two never talk about different things.
 */
export const SUBJECTS = { flights: FLIGHTS, city: CITY } satisfies Record<string, Subject>
export type SubjectName = keyof typeof SUBJECTS

/** Which one an address asks for. A name that is not there gets the usual one. */
export function subjectIn(address: string): SubjectName {
  const names = Object.keys(SUBJECTS) as SubjectName[]
  const asked = new URLSearchParams(address).get('about')
  return names.find((name) => name === asked) ?? names[0]
}
