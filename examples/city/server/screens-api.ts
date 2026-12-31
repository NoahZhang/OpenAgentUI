import type { IncomingMessage } from 'node:http'
import type { Conversation, Outline, Step } from '@openagentui/core'
import * as z from 'zod/v4'
import {
  added,
  changed,
  documentOf,
  EMPTY,
  LONGEST_TITLE,
  MOST_PICTURES,
  type Now,
  nameFor,
  type Shelf,
  stepOf,
  without,
} from '../shared/shelf.ts'
import { body } from './settings.ts'
import { countScreens, type Database, forget, isTaken, type TalkId, TalkStore, writeShelf } from './store.ts'
import { serverWords } from './words.ts'

/** A screen that somebody has opened, with what is kept on it. */
export interface OpenScreen {
  talk: Conversation
  id: TalkId
  readonly shelf: Shelf
  /** Another shelf: every page of this screen hears of it, and it goes into the database. */
  keep(shelf: Shelf): Promise<void>
}

/** What there is to know about the sort of screen that is asked for, in one language. */
export interface Screens {
  db: Database
  kind: string
  language: string
  /** The document that a new one begins with. */
  blank: string
  outline(source: string): Outline
  /** Null where there is no screen of that name. */
  open(name: string): Promise<OpenScreen | null>
  /** It is open, and somebody looks at it, or something is still being written. */
  inUse(name: string): boolean
  /** Resolves when nothing about it is on its way into the database any more. */
  close(name: string): Promise<unknown>
}

/** More screens than this are most likely a mistake, or somebody trying names. */
export const MOST_SCREENS = 50

const TITLE = z.string().trim().min(1).max(LONGEST_TITLE)
/** What a page says is set in the document. It goes into the sandbox again, which takes nothing but JSON. */
const STATE = z.record(z.string().max(200), z.json())
/** A small image that a page has drawn. Nothing else gets into the address of a picture. */
const LOOK = z
  .string()
  .max(100_000)
  .regex(/^data:image\/jpeg;base64,[\w+/]+=*$/)
const NOW = { state: STATE.optional(), look: LOOK.optional() }
const FORMS = {
  screen: z.object({ title: TITLE, copy: z.string().optional(), state: STATE.optional() }),
  about: z.object({ title: TITLE, seconds: z.int().min(0).max(3600) }).partial(),
  picture: z.object({ title: TITLE.optional(), ...NOW }),
  change: z.object({ title: TITLE, rests: z.boolean(), to: z.int().min(0), now: z.object(NOW) }).partial(),
  show: z.object({ id: z.string(), state: STATE.optional() }),
}

/**
 * Screens, and the pictures that are kept on them:
 *
 *   POST   /api/screens                       another screen, empty or as a copy of this one
 *   PATCH  /api/screens/lobby                 its name, and how long its pictures are shown when nobody is there
 *   DELETE /api/screens/lobby
 *   POST   /api/screens/lobby/pictures        keep what it shows right now
 *   PATCH  /api/screens/lobby/pictures/x1     its name, its place, whether it takes turns, or what it shows
 *   DELETE /api/screens/lobby/pictures/x1
 *   POST   /api/screens/lobby/show            show a kept picture, without a model
 */
export async function screensApi(
  path: string,
  request: IncomingMessage,
  on: Screens,
): Promise<[status: number, body: unknown]> {
  const words = serverWords(on.language)
  const no = (status: number, error: string): [number, unknown] => [status, { error }]
  const { method } = request
  const [, name, what, id] = /^\/api\/screens(?:\/([\w-]{1,40})(?:\/(pictures|show)(?:\/(\w+))?)?)?$/.exec(path) ?? []
  const form = async <T>(shape: z.ZodType<T>) => shape.safeParse(await body(request, 200_000)).data

  if (path === '/api/screens' && method === 'POST') {
    const asked = await form(FORMS.screen)
    if (!asked) return no(400, words.badForm)
    if ((await countScreens(on.db, on.kind)) >= MOST_SCREENS) return no(409, words.tooManyScreens(MOST_SCREENS))
    const from = asked.copy === undefined ? undefined : await on.open(asked.copy)
    await from?.talk.ready
    const shown = from && documentOf(from.talk.steps, on.outline, asked)
    if (asked.copy !== undefined && !shown) return no(404, words.nothingThere)
    const step: Step = shown ? { ...stepOf(shown), by: 'kept' } : { ask: words.newScreen, source: on.blank, by: 'hand' }
    const talk: TalkId = { kind: on.kind, mode: 'screen', name: await freeName(on, asked.title), language: on.language }
    await writeShelf(on.db, talk, { ...(from?.shelf ?? EMPTY), title: asked.title })
    await new TalkStore(on.db, talk).add(1, step, on.outline(step.source))
    return [200, { screen: talk.name }]
  }
  if (!name) return no(404, 'not found')

  if (!what && method === 'DELETE') {
    if (on.inUse(name)) return no(409, words.inUse)
    await on.close(name)
    await forget(on.db, { kind: on.kind, mode: 'screen', name, language: on.language })
    return [200, { ok: true }]
  }
  const screen = await on.open(name)
  if (!screen) return no(404, words.nothingThere)
  const { talk } = screen
  await talk.ready
  const put = async (shelf: Shelf): Promise<[number, unknown]> => {
    await screen.keep(shelf)
    return [200, { ok: true }]
  }
  /** What the screen shows right now, as it is on the page that asks. */
  const now = (asked: Now) => documentOf(talk.steps, on.outline, asked)

  if (!what && method === 'PATCH') {
    const asked = await form(FORMS.about)
    if (!asked) return no(400, words.badForm)
    const { seconds = screen.shelf.seconds, title = screen.shelf.title } = asked
    return put({ pictures: screen.shelf.pictures, ...(title ? { title } : {}), ...(seconds ? { seconds } : {}) })
  }
  if (what === 'pictures' && !id && method === 'POST') {
    const asked = await form(FORMS.picture)
    const document = asked && now(asked)
    if (!document) return no(400, words.badForm)
    if (screen.shelf.pictures.length >= MOST_PICTURES) return no(409, words.tooManyPictures(MOST_PICTURES))
    const { shelf, id } = added(
      screen.shelf,
      asked.title ?? (nameFor(document, screen.shelf) || words.newScreen),
      document,
    )
    await screen.keep(shelf)
    return [200, { id }]
  }
  if (what === 'pictures' && id && method === 'PATCH') {
    const asked = await form(FORMS.change)
    if (!asked) return no(400, words.badForm)
    const shelf = changed(screen.shelf, id, { ...asked, now: asked.now && now(asked.now) })
    return shelf ? put(shelf) : no(404, words.nothingThere)
  }
  if (what === 'pictures' && id && method === 'DELETE') return put(without(screen.shelf, id))
  if (what === 'show' && !id && method === 'POST') {
    const asked = await form(FORMS.show)
    const picture = screen.shelf.pictures.find((p) => p.id === asked?.id)
    if (!picture) return no(404, words.nothingThere)
    talk.bring(stepOf(picture, asked?.state))
    return [200, { ok: true }]
  }
  return no(405, 'GET, POST, PATCH or DELETE')
}

/** The one that a page opens when its address names none. */
const USUAL = 'main'

/** What it is called in the address of the page: lobby, lobby-2. A name without Latin letters gets a plain one. */
async function freeName({ db, kind, inUse }: Screens, title: string): Promise<string> {
  const plain = title
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 30)
  for (let n = 1; ; n++) {
    const name = `${plain || 'screen'}${n > 1 ? `-${n}` : ''}`
    if (name !== USUAL && !inUse(name) && !(await isTaken(db, kind, name))) return name
  }
}
