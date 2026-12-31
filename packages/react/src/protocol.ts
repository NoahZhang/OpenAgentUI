import type { CatalogInput, Diagnostic, Json, Limits, Page, ProgramOp, UiOp } from '@openagentui/core'

/** Messages between the page and a runtime. The same in a worker and in-process. */
export type ToRuntime =
  | { t: 'init'; catalog: CatalogInput; locale?: string; limits?: Partial<Limits>; state?: Record<string, unknown> }
  /** A `fresh` one may say what is set in it to begin with. Otherwise what people have set stays. */
  | { t: 'program'; ops: ProgramOp[]; fresh: boolean; version?: number; state?: Record<string, unknown> }
  /** The document itself, a piece at a time. It is compiled next to the runtime. */
  | { t: 'source'; text: string; fresh: boolean; end: boolean; state?: Record<string, unknown> }
  | { t: 'data'; key: string; result: { value: unknown } | { error: string } }
  | { t: 'pages'; pages: Page[] }
  | { t: 'event'; h: string; args: unknown[] }
  | { t: 'frame' } // the screen can show the next picture of something that moves
  | { t: 'ping'; n: number }
  /** Everything before this is to be worked out now, and `marked` says when it is. */
  | { t: 'mark'; n: number }
  | { t: 'close' }

export type FromRuntime =
  | { t: 'ready' }
  /** It is `news` when it comes from data that was read again, see RuntimeOptions.onUi. */
  | { t: 'ui'; ops: UiOp[]; news?: true }
  /** The document will need this. Its component is still to come. */
  | { t: 'ahead'; source: string; params: Json }
  | { t: 'need'; key: string; source: string; params: Json }
  | { t: 'drop'; keys: string[] }
  | { t: 'action'; name: string; params: Json }
  /** With the version that came with the program they are about. */
  | { t: 'problems'; list: Diagnostic[]; version?: number }
  /** With the names of those that are not as the program begins with them. */
  | { t: 'state'; state: Record<string, unknown>; set: readonly string[] }
  | { t: 'moving'; on: boolean }
  | { t: 'pong'; n: number }
  | { t: 'marked'; n: number }
  /** It works out a picture by itself: a moment after the message about it, or because a timer went off. No ping waits for that. */
  | { t: 'busy'; on: boolean }
  /** A part of the library could not be loaded here. */
  | { t: 'broken'; why: string }

/** One worker runs all interfaces of a page. Each has a number. */
export interface Envelope<M> {
  id: number
  m: M
}
