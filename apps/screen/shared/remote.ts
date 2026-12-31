import type { Json } from '@openagentui/core'

/**
 * A phone in somebody's hand, and a screen that does what it says. The phone shows a small page of its own. It gets
 * neither the data nor the document, only what the screen says about itself, and it can ask for what is listed here and
 * for nothing else. The server between them is in server/remote.ts.
 */

/** Where the scene is looked at from, in whatever numbers that scene has for it. */
export type View = Record<string, number>

/** What the scene is about, by name. With these numbers, whoever draws a small one knows where it is. */
export interface Spot {
  name: string
  lng?: number
  lat?: number
}

export interface Option {
  value: string
  label: string
}
/** Something in the document that can be set. */
export type Control = {
  id: string
  label: string
  /** The panel it stands in. */
  in?: string
} & (
  | { kind: 'number'; value: number; min?: number; max?: number; step?: number; unit?: string }
  | { kind: 'one'; value: string; options: Option[] }
  | { kind: 'some'; value: string[]; options: Option[] }
  | { kind: 'switch'; value: boolean }
  | { kind: 'text'; value: string }
  | { kind: 'button' }
)

/** All that a phone gets to know about a screen. */
export interface Board {
  language: string
  look: 'light' | 'dark'
  /** By its name in subjects.ts. */
  about: string
  /** What the screen is called, and what it states right now. */
  title: string
  heading?: string
  /** Empty where nothing in the scene can be picked. */
  spots: Spot[]
  picked: string | null
  controls: Control[]
  /** What is kept on it, which of them is shown, and which takes part when they take turns. */
  pictures: { id: string; title: string }[]
  shown?: string
  /** It goes on by itself, as nobody is there. */
  playing: boolean
  panels: { id: string; title: string }[]
  /** The panel that is shown as large as it gets. */
  large?: string
  alarm?: { level: 'warn' | 'bad'; title: string; note?: string; go: boolean; more: number }
  /** What can be asked for without a model, and whether anything else can. */
  hints: string[]
  free: boolean
  busy: boolean
  /** What went wrong, or what else there is to say. */
  notice?: string
  undo: boolean
}

/** What a phone can have a screen do. */
export type Errand =
  /** Null is all of it. */
  | { do: 'pick'; name: string | null }
  | { do: 'look'; view: View }
  | { do: 'set'; id: string; value: Json }
  | { do: 'ask'; text: string }
  | { do: 'stop' }
  | { do: 'undo' }
  | { do: 'show'; id: string }
  | { do: 'play'; on: boolean }
  | { do: 'enlarge'; id: string | null }
  | { do: 'alarm'; go: boolean }

/** A phone that may do this, for the screen that it belongs to. */
export interface Phone {
  id: string
  name: string
  /** It is connected right now. */
  here: boolean
}

export type FromWall =
  /** Always the first. The id is known to that page and to the server, and to nobody else. */
  | { t: 'wall'; id: string }
  | { t: 'board'; board: Board }
  /** What a kept picture looks like. */
  | { t: 'look'; id: string; look: string }
  | { t: 'view'; view: View }
  /** This one may not do it any longer. */
  | { t: 'drop'; phone: string }
export type ToWall =
  | { t: 'phones'; phones: Phone[] }
  | { t: 'do'; errand: Errand }
  /** Another page has this id already, such as when a tab was duplicated. */
  | { t: 'taken' }

export type FromPhone =
  /** With what it has read from the screen, which works once. If it had something before, that is over then. */
  | { t: 'pair'; code: string; name: string; token?: string }
  /** With what it was given for that. */
  | { t: 'phone'; token: string }
  | { t: 'do'; errand: Errand }
export type ToPhone =
  | { t: 'paired'; token: string }
  /** The code has been used or is too old, or somebody has taken the right away. */
  | { t: 'unknown' }
  | { t: 'board'; board: Board }
  | { t: 'look'; id: string; look: string }
  | { t: 'view'; view: View }
  /** The screen is not open anywhere. */
  | { t: 'away' }

/** An answer to a page that wants to let a phone in. */
export interface Invitation {
  /** Behind the # of an address, so that it is in no log. */
  code: string
  /** Where a phone may find its page, the most likely one first. One that begins with a dot is seen from this page. */
  addresses: string[]
  /** Seconds for which it is good. */
  seconds: number
}
