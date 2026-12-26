import { numbersIn } from './pages.ts'
import type { Origin } from './types.ts'

/**
 * Where a value came from, as bits. A value can have several. The compiler works out which
 * ones can reach each place on screen (flow.ts), the runtime checks what really happened.
 */
export const DATA = 1
export const STATE = 2
export const LIT = 4
export const MATH = 8
export const WEB = 16
/** A constant with a number in it. */
export const NUM = 32
/** Such a constant, used where data should have been: `rows[0]?.gdp ?? 3595`. */
export const STAND_IN = 64
/** A random number. Fine for scattering dots in a drawing, not for anything that looks like a fact. */
export const RANDOM = 128

/**
 * What can end up in one place. Each entry counts when all of its marks were passed in this run:
 * `a ?? $at(7, b)` passes mark 7 only when b is used. Sites are numbered calls of useData and cite.
 *
 * A mark says that a constant was used somewhere, for one row of many perhaps. Where the constant
 * arrives unchanged, its numbers are given too: a place that does not show them did not use it.
 */
export type Flow = [bits: number, sites?: number[], marks?: number[], numbers?: number[]][]

export function originOf(p: number): Origin {
  if (p & (STAND_IN | RANDOM)) return 'literal'
  if (p & STATE) return p & (MATH | DATA | WEB) ? 'estimate' : 'input'
  if (p & DATA) return p & MATH ? 'derived' : 'data'
  if (p & WEB) return p & MATH ? 'derived' : 'web'
  return 'literal'
}

/** Is there a number in this constant that somebody could take for a fact? */
export function claims(constant: unknown): boolean {
  for (const n of numbersIn(JSON.stringify(constant) ?? '')) if (n !== 0) return true
  return false
}
