import { type Json, type Outline, type Page, type Step, stableJson } from '@openagentui/core'

/** What is set in a document, by variable. */
export type State = Record<string, Json>

/** A picture that somebody has kept, to show it again without asking a model. */
export interface Picture {
  id: string
  title: string
  source: string
  /** What it was the answer to. */
  ask: string
  /** What was set in it: a city that was picked, a slider. Only what the document does not begin with by itself. */
  state?: State
  /** The web pages it refers to. */
  pages?: Page[]
  /** The data it reads, as far as that is written out in it: what should be there before it is shown. */
  data?: { source: string; params?: Json }[]
  /** What it looked like, as a small image. */
  look?: string
  /** It is left out while the others take turns. */
  rests?: true
}
/** What is kept of a picture, apart from its name and what happens to it. */
export type Document = Omit<Picture, 'id' | 'title' | 'rests'>
/** How the document of a screen is on one of its pages right now: what is set in it, and what it looks like. */
export type Now = Partial<Pick<Document, 'state' | 'look'>>

/** What belongs to a screen besides the picture that it shows right now. */
export interface Shelf {
  /** What people call the screen. The usual one has no name. */
  title?: string
  pictures: Picture[]
  /** How long each of them is shown while nobody is there. Without it, none of them is. */
  seconds?: number
}

export const EMPTY: Shelf = { pictures: [] }
/** More than this, and nobody finds anything among them. */
export const MOST_PICTURES = 30
export const LONGEST_TITLE = 60

/** What the last of these steps shows, to keep it. `state` is what is set in it on the page that asks for that. */
export function documentOf(
  steps: readonly Step[],
  outline: (source: string) => Outline,
  { state, look }: Now = {},
): Document | undefined {
  const last = steps.at(-1)
  if (!last) return undefined
  const { source, pages } = last
  // Whoever has moved something about has not asked for something else.
  const { ask } = steps.findLast((s) => s.by !== 'hand') ?? last
  const set = state ?? last.state ?? {}
  const data = outline(source).data.map(({ source, params }) => ({ source, ...(params ? { params } : {}) }))
  return {
    ask,
    source,
    ...(Object.keys(set).length ? { state: set } : {}),
    ...(pages?.length ? { pages } : {}),
    ...(data.length ? { data } : {}),
    ...(look ? { look } : {}),
  }
}

/** As a step for a conversation, with what is set in it on some page, or else what was when it was kept. */
export const stepOf = ({ ask, source, state, pages }: Document, asked?: State): Omit<Step, 'by'> => ({
  ask,
  source,
  state: asked ?? state ?? {},
  ...(pages ? { pages } : {}),
})

/** What to call it as long as nobody has said so: what was picked in it, or else what was asked for. */
export function nameFor({ ask, state = {} }: Document, { pictures }: Shelf): string {
  // London is a name. "industryGrowth" is something from the code.
  const picked = Object.values(state).find((v) => typeof v === 'string' && v.trim() !== '' && !/^[a-z]\w*$/.test(v))
  const names = [picked, ask]
    .map((name) => (typeof name === 'string' ? name.trim().slice(0, LONGEST_TITLE - 4) : ''))
    .filter((name) => name)
  const taken = new Set(pictures.map((p) => p.title))
  // The pick stays from one question to the next. The second picture with London in it is about something else.
  const free = names.find((name) => !taken.has(name))
  if (free !== undefined || !names.length) return free ?? ''
  let n = 2
  while (taken.has(`${names[0]} ${n}`)) n++
  return `${names[0]} ${n}`
}

/** One more picture, at the end. */
export function added(shelf: Shelf, title: string, document: Document): { shelf: Shelf; id: string } {
  let number = Date.now()
  while (shelf.pictures.some((p) => p.id === number.toString(36))) number++
  const id = number.toString(36)
  return { id, shelf: { ...shelf, pictures: [...shelf.pictures, { id, title, ...document }] } }
}

/** What can be different about a kept picture. `to` is its place among the others, counted without it. */
export interface Change {
  title?: string
  rests?: boolean
  to?: number
  /** Another document in its place. */
  now?: Document
}

/** The shelf with this change, or undefined if there is no such picture. */
export function changed(shelf: Shelf, id: string, { title, rests, to, now }: Change): Shelf | undefined {
  const at = shelf.pictures.findIndex((p) => p.id === id)
  if (at < 0) return undefined
  const { id: _, title: name, rests: before, ...document } = shelf.pictures[at]
  const next: Picture = {
    id,
    title: title ?? name,
    ...(now ?? document),
    ...((rests ?? before) ? { rests: true } : {}),
  }
  return { ...shelf, pictures: shelf.pictures.toSpliced(at, 1).toSpliced(to ?? at, 0, next) }
}

export const without = (shelf: Shelf, id: string): Shelf => ({
  ...shelf,
  pictures: shelf.pictures.filter((p) => p.id !== id),
})

/** Those that take turns while nobody is there, in their order. */
export const inTurn = ({ pictures, seconds }: Shelf): Picture[] => (seconds ? pictures.filter((p) => !p.rests) : [])

/** The kept picture that this is, if it is one: the same document, with the same things set in it. */
export function pictureOf(
  { pictures }: Shelf,
  source: string | undefined,
  state: Record<string, unknown> = {},
): Picture | undefined {
  const set = stableJson(state)
  return pictures.find((p) => p.source === source && stableJson(p.state ?? {}) === set)
}
