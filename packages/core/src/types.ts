import type { Flow } from './origin.ts'

/** Anything that can cross a worker or network boundary. */
export type Json = null | boolean | number | string | Json[] | { [key: string]: Json }

/**
 * The compiled program. What never changes is plain data: elements, texts, constants. What has
 * to be worked out is JavaScript, one piece per statement, per prop and per expression, written
 * by the compiler and run in the sandbox (see emit.ts and prelude.ts). It never runs anywhere else.
 */
export type Prop =
  | { n: string; v: Json } // a constant
  | { n: string; js: string } // worked out by the sandbox
  | { js: string } // {...spread}

/** One node of the program. Children live in a separate `kids` list. */
export type ProgramNode =
  | { k: 'el'; id: string; type: string; props: Prop[] }
  | { k: 'text'; id: string; value: string; gap?: true } // a gap, ' ' or '\n', only counts between two texts
  | { k: 'expr'; id: string; js: string }

/** One statement. */
export interface Statement {
  js: string
  /** Names it declares. When it fails, whatever needs them shows why. */
  names: string[]
  /** Names it changes besides. When it stops halfway, these are not to be trusted either. */
  touches?: string[]
  /** Functions come before everything else, so that their order does not matter. */
  first?: true
}

/** Incremental updates to the program. Safe to send as JSON. */
export type ProgramOp =
  | { op: 'node'; node: ProgramNode }
  | { op: 'kids'; id: string; kids: string[] }
  | { op: 'del'; ids: string[] }
  | { op: 'stmt'; at: number; s: Statement }
  | { op: 'from'; at: string; is: Flow | null } // where the values that end up there come from; null when that cannot be told any more
  | { op: 'end' }

export const ROOT = 'root'

/** A piece of the drawn interface. `props` holds only plain data and `$h` handler references. */
export interface UiNode {
  id: string
  type: string
  props: Record<string, unknown>
  kids: string[]
  text?: string
  /** How often news has changed it: data that was there before and has been read again. Not what people do. */
  news?: number
}

/** Incremental updates to the drawn interface: only what changed is sent. */
export type UiOp =
  | { op: 'put'; id: string; type: string; props: Record<string, unknown>; text?: string }
  | { op: 'set'; id: string; props?: Record<string, unknown>; drop?: string[]; text?: string }
  | { op: 'kids'; id: string; kids: string[] }
  | { op: 'del'; ids: string[] }

/** Where a displayed value came from. The runtime tracks this for every prop it evaluates. */
export type Origin =
  | 'data' // read from a data source as is
  | 'derived' // computed from data only
  | 'web' // taken from a web page, and found there
  | 'estimate' // data (or literals) combined with something the user can change
  | 'input' // the user's own input, shown back
  | 'literal' // written by the model, backed by nothing

export interface PropMeta {
  origin: Origin
  /** Keys of the data requests this value depends on, and web pages as "web:3". */
  from?: string[]
}

export interface Diagnostic {
  level: 'error' | 'warn'
  code: string
  message: string
  /** Offset in the source, when known. */
  at?: number
  /** What it is about, for deciding whether it matters. */
  value?: unknown
}

/** A function prop after it left the sandbox. Calling it means sending an event back. */
export interface HandlerRef {
  $h: string
}

export function isHandlerRef(value: unknown): value is HandlerRef {
  return typeof value === 'object' && value !== null && typeof (value as HandlerRef).$h === 'string'
}

/** Deterministic JSON, used to key data requests. */
export function stableJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null'
  if (Array.isArray(value)) return '[' + value.map(stableJson).join(',') + ']'
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
  return '{' + entries.map(([k, v]) => JSON.stringify(k) + ':' + stableJson(v)).join(',') + '}'
}

export function dataKey(source: string, params: unknown): string {
  return source + '?' + stableJson(params ?? {})
}
