import { type Outline, wordsIn } from '@openagentui/core'
import type { Now, State } from '../../../examples/city/shared/shelf.ts'
import type { Language } from '../../../examples/city/src/common/language.tsx'

/** What can be done with the pictures that are kept on a screen. What comes of it, the conversation says as part of its app. */
export interface Keeping {
  /** Keep what the screen shows. Gives the id of the new picture. */
  keep(now: Now): Promise<string>
  change(id: string, change: { title?: string; rests?: boolean; to?: number; now?: Now }): Promise<unknown>
  drop(id: string): Promise<unknown>
  /** On every page of this screen. With a `state`, that is set in it, and not what was when it was kept. */
  show(id: string, state?: State): Promise<unknown>
  /** How long each of them is shown while nobody is there. 0 is not at all. */
  turns(seconds: number): Promise<unknown>
  /** Undefined where there is no server that could have more than one. */
  screens?: Screens
}

export interface ScreenEntry {
  name: string
  title?: string
  /** What was asked for on it last, and what there is on it. */
  ask: string
  outline: Outline
  look?: string
  /** Somebody looks at it right now. */
  open: boolean
}

/** All the screens that are about the same, in one language. */
export interface Screens {
  list(): Promise<ScreenEntry[]>
  /** Empty, or as a copy of this one with everything that is kept on it. Gives its name in the address. */
  add(title: string, copy?: State): Promise<string>
  rename(name: string, title: string): Promise<unknown>
  remove(name: string): Promise<unknown>
}

/** A document may have a whole table in its state. That is no reason not to keep it. */
const LARGEST = 60_000
const small = (state: State = {}): State | undefined => (JSON.stringify(state).length > LARGEST ? undefined : state)

/** Kept on the server, see examples/city/server/screens-api.ts. */
export function onServer(screen: string, language: Language, about: string): Keeping {
  const query = new URLSearchParams({ lang: language, about })
  const call = async (method: string, path: string, body?: unknown) => {
    const response = await fetch(`./api/screens${path}?${query}`, {
      method,
      ...(body === undefined ? {} : { body: JSON.stringify(body), headers: { 'content-type': 'application/json' } }),
    }).catch(() => {
      throw new Error(wordsIn(language).talk.lost) // the same that the page says already
    })
    const said = await response.json().catch(() => null)
    if (!response.ok) throw new Error(said?.error ?? `${method} ${response.status}`)
    return said
  }
  const now = ({ state, look }: Now) => ({ state: small(state), look })
  return {
    keep: async (picture) => (await call('POST', `/${screen}/pictures`, now(picture))).id,
    change: (id, { now: other, ...change }) =>
      call('PATCH', `/${screen}/pictures/${id}`, { ...change, ...(other ? { now: now(other) } : {}) }),
    drop: (id) => call('DELETE', `/${screen}/pictures/${id}`),
    show: (id, state) => call('POST', `/${screen}/show`, { id, ...(state ? { state: small(state) } : {}) }),
    turns: (seconds) => call('PATCH', `/${screen}`, { seconds }),
    screens: {
      async list() {
        const { screens } = await call('GET', '')
        return screens
          .filter((s: { language: string }) => s.language === language)
          .map(({ screen: name, title, ask, outline, look, open }: Record<string, never>) => ({
            name,
            ask,
            outline,
            open,
            ...(title ? { title } : {}),
            ...(look ? { look } : {}),
          }))
      },
      add: async (title, copy) =>
        (await call('POST', '', { title, ...(copy ? { copy: screen, state: small(copy) } : {}) })).screen,
      rename: (name, title) => call('PATCH', `/${name}`, { title }),
      remove: (name) => call('DELETE', `/${name}`),
    },
  }
}
