import { type Json, type Page, stableJson, type UiStore } from '@openagentui/core'
import type { Surface } from '@openagentui/react'
import { LEVELS, type Mark } from './marks.ts'
import { drawn, sleep } from './wait.ts'

/** A document to look after, with what is set in it to begin with. */
export interface Watched {
  /** The kept picture that it is. The one of the screen has none. */
  picture?: string
  source: string
  state?: Record<string, Json>
  pages?: Page[]
}
/** Something that was in order before, and every document that says so. */
export interface Alarm extends Omit<Mark, 'in'> {
  pictures: Watched['picture'][]
}

type Query = (source: string, params: Json) => Promise<unknown>
export interface Watching {
  /** Somewhere to run a document, with this to read its data. */
  open(query: Query): Surface
  query: Query
  /** What is out of order in it. */
  marks(store: UiStore): readonly Mark[]
}

interface Post {
  /** All pictures that show this. Somebody may have kept what is on the screen. */
  pictures: Alarm['pictures']
  surface: Surface
  /** What was out of order, and when that was the last time. Undefined until it has looked once. */
  seen?: Map<string, number>
  /** What is out of order now. */
  marks: readonly Mark[]
  /** What it has asked for, and whether that was ever there. */
  asked: Map<string, boolean>
  /** What of that was still missing the last time. */
  missing: readonly string[]
  /** Resolves when it has looked once. */
  begun: Promise<void>
}

/** Minutes for which something has to be in order before it is news again. A number close to a limit goes there and back. */
const QUIET = 10
/** Milliseconds to wait for data that is only asked for with the new one. */
const PATIENCE = 3000

/**
 * Looks after documents while people look at something else: at one city, at another picture, or at nothing. For that,
 * each of them runs once more, without being drawn, and always as it was kept, whatever somebody has picked meanwhile.
 */
export class Watch {
  private readonly o: Watching
  private readonly posts = new Map<string, Post>()
  /** What was asked in this round. Many documents want to know the same. */
  private readonly asked = new Map<string, Promise<unknown>>()
  private looking = false

  constructor(options: Watching) {
    this.o = options
  }

  /** These, and no others. Resolves when it knows how things are. */
  async follow(documents: readonly Watched[]) {
    const wanted = new Map<string, Watched[]>()
    for (const one of documents) {
      const key = stableJson([one.source, one.state ?? {}])
      wanted.set(key, [...(wanted.get(key) ?? []), one])
    }
    for (const [key, post] of this.posts) {
      if (wanted.has(key)) continue
      post.surface.close()
      this.posts.delete(key)
    }
    for (const [key, same] of wanted) {
      const post = this.posts.get(key) ?? this.begin(same[0])
      post.pictures = same.map(({ picture }) => picture)
      this.posts.set(key, post)
    }
    await Promise.all([...this.posts.values()].map(({ begun }) => begun))
  }

  /** Reads everything again. Gives back what is out of order now and was not before, the worst first. */
  async look(): Promise<Alarm[]> {
    if (this.looking) return []
    this.looking = true
    this.asked.clear()
    const all = await Promise.all([...this.posts.values()].map((post) => this.news(post).catch(() => [])))
    this.looking = false
    const fresh = new Map<string, Alarm>()
    for (const { id, in: _, ...alarm } of all.flat()) {
      const known = fresh.get(id)
      if (known) known.pictures.push(...alarm.pictures)
      else fresh.set(id, alarm)
    }
    return [...fresh.values()].sort((a, b) => LEVELS[b.level] - LEVELS[a.level])
  }

  /** Whether it was still so in the last round. */
  isSo({ key, pictures }: Alarm): boolean {
    const posts = [...this.posts.values()].filter((post) => post.pictures.some((one) => pictures.includes(one)))
    return posts.some(({ marks }) => marks.some((mark) => mark.key === key))
  }

  close() {
    for (const { surface } of this.posts.values()) surface.close()
    this.posts.clear()
  }

  private begin({ source, state, pages }: Watched): Post {
    const asked: Post['asked'] = new Map()
    const surface = this.o.open(async (source, params) => {
      const key = stableJson([source, params])
      if (!asked.has(key)) asked.set(key, false)
      let answer = this.asked.get(key)
      if (!answer) this.asked.set(key, (answer = this.o.query(source, params)))
      const value = await answer
      asked.set(key, true)
      return value
    })
    surface.seen(false)
    if (pages) surface.setPages(pages)
    surface.write(source, true, state ?? {})
    // How things are to begin with is no news.
    const begun = this.settled(surface).then(() => {
      post.seen = new Map()
      this.remember(post)
    })
    const post: Post = { pictures: [], surface, marks: [], asked, missing: [], begun }
    return post
  }

  private async news(post: Post) {
    const { surface, seen, pictures } = post
    if (!seen) return []
    await surface.refresh()
    await this.settled(surface)
    // Neither is what only comes now because it could not be read before.
    const isLate = post.missing.some((key) => post.asked.get(key))
    const before = new Set(seen.keys())
    this.remember(post)
    const news = isLate ? [] : post.marks.filter(({ level, key }) => !before.has(`${level}|${key}`))
    return news.map((mark) => {
      const { key, title, number } = mark
      // Other documents talk about the same in their own words, but as long as there is only one of that name, it is that.
      const alone = post.marks.filter((other) => other.title === title).length === 1
      const id = number ? stableJson([key, pictures[0] ?? '']) : alone ? title : key
      return { ...mark, id, pictures: [...pictures] }
    })
  }

  private remember(post: Post) {
    const now = Date.now()
    const seen = post.seen!
    post.missing = [...post.asked].filter(([, isThere]) => !isThere).map(([key]) => key)
    post.marks = this.o.marks(post.surface.store)
    for (const [key, at] of seen) if (now - at > QUIET * 60_000) seen.delete(key)
    for (const { level, key } of post.marks) {
      seen.set(`warn|${key}`, now)
      if (level === 'bad') seen.set(`bad|${key}`, now)
    }
  }

  private async settled(surface: Surface) {
    const over = new AbortController()
    await Promise.race([drawn(surface, over.signal), sleep(PATIENCE, over.signal)])
    over.abort()
  }
}
