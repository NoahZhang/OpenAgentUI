import { type CatalogInput, type Conversation, compile, defineCatalog, outline } from '@openagentui/core'
import {
  added,
  changed,
  documentOf,
  EMPTY,
  type Now,
  nameFor,
  type Shelf,
  stepOf,
  without,
} from '../../../examples/city/shared/shelf.ts'
import { habit } from '../../../examples/city/src/common/keep.ts'
import type { Keeping } from './keeping.ts'

/**
 * Pictures that are kept in this browser, for a page without a server. As with one, the conversation says what there is.
 * `place` is where they are kept, as there are others for another language, and for a screen about something else.
 */
export function inPage(talk: Conversation, place: string, catalog: (app: any) => CatalogInput): Keeping {
  let shelf = read(place)
  /** What the conversation says about the app it belongs to. */
  let app: any
  const tell = () => talk.update({ app: { ...app, shelf } })
  talk.join((e) => {
    // Whoever says something else about it does not know of the pictures. Everybody has to hear that first, or it would
    // be the last that they hear.
    if ((e.t !== 'hello' && e.t !== 'update') || (e.app as typeof app)?.shelf === shelf) return
    app = e.app
    queueMicrotask(tell)
  })
  const put = (next: Shelf | undefined) => {
    if (!next) return
    shelf = next
    habit(place, JSON.stringify(shelf))
    tell()
  }
  const now = (asked: Now) =>
    documentOf(talk.steps, (source) => outline(compile(source, defineCatalog(catalog(app))).program), asked)
  return {
    async keep(picture) {
      const document = now(picture)
      if (!document) return ''
      const more = added(shelf, nameFor(document, shelf), document)
      put(more.shelf)
      return more.id
    },
    change: async (id, { now: other, ...change }) => put(changed(shelf, id, { ...change, now: other && now(other) })),
    drop: async (id) => put(without(shelf, id)),
    async show(id, set) {
      const picture = shelf.pictures.find((p) => p.id === id)
      if (picture) talk.bring(stepOf(picture, set))
    },
    turns: async (seconds) => put({ ...shelf, seconds: seconds || undefined }),
  }
}

function read(place: string): Shelf {
  try {
    const { pictures, seconds } = JSON.parse(habit(place) ?? 'null') ?? EMPTY
    return { pictures: Array.isArray(pictures) ? pictures : [], ...(seconds ? { seconds } : {}) }
  } catch {
    return EMPTY
  }
}
