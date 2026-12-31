import type { Mode, Outline, Step, StepStore } from '@openagentui/core'
import { EMPTY, type Shelf } from '../shared/shelf.ts'

export interface Database {
  kind: 'postgres' | 'embedded'
  query(sql: string, params?: unknown[]): Promise<{ rows: any[] }>
  close(): Promise<void>
}

/** PostgreSQL where there is an address for it, otherwise the same engine embedded, for trying things out. */
export async function openDatabase(o: { url?: string; dir?: string }): Promise<Database> {
  if (o.url) {
    const { Pool } = (await import('pg')).default
    const pool = new Pool({ connectionString: o.url, max: 5 })
    pool.on('error', (err) => console.error('[city] database', err.message))
    // All in one transaction. A big screen and a chat may start on the same empty database at the
    // same time, and then one of them has to wait until the other has made the tables.
    await pool.query([`select pg_advisory_xact_lock(hashtext('openagentui'))`, ...SCHEMA].join(';\n'))
    return { kind: 'postgres', query: (sql, params) => pool.query(sql, params), close: () => pool.end() }
  }
  const { PGlite } = await import('@electric-sql/pglite')
  if (o.dir) await (await import('node:fs/promises')).mkdir(o.dir, { recursive: true })
  const lite = await PGlite.create(o.dir)
  await lite.exec(SCHEMA.join(';\n'))
  return { kind: 'embedded', query: (sql, params) => lite.query(sql, params), close: () => lite.close() }
}

const SCHEMA = [
  // A big screen or a chat, in one language.
  `create table if not exists talk (
    id text primary key,
    mode text not null,
    language text not null,
    created_at timestamptz not null default now()
  )`,
  // One row per answer. `source` is the document itself; `outline` says what is in it; `pages` are
  // the web pages it refers to, with what was read of them.
  `create table if not exists talk_step (
    id bigint generated always as identity primary key,
    talk_id text not null references talk (id) on delete cascade,
    number integer not null,
    ask text not null,
    source text not null,
    outline jsonb not null,
    written_by text not null,
    pages jsonb,
    created_at timestamptz not null default now(),
    undone_at timestamptz
  )`,
  // What came later. \`state\` is what is set in a document to begin with, \`shelf\` what belongs to a screen besides its steps.
  `alter table talk_step add column if not exists state jsonb`,
  `alter table talk add column if not exists shelf jsonb`,
  `create unique index if not exists talk_step_current on talk_step (talk_id, number) where undone_at is null`,
  `create index if not exists talk_step_outline on talk_step using gin (outline jsonb_path_ops)`,
]

export interface TalkId {
  /** Which sort of page it is, see Kind. */
  kind: string
  mode: Mode
  /** What it is called in the address of the page. */
  name: string
  language: string
}
export const talkKey = ({ kind, name, language }: TalkId) => `${kind}/${name}/${language}`

/** The history of one screen or chat. Undone steps stay in the table, marked as undone. */
export class TalkStore implements StepStore {
  private readonly db: Database
  private readonly talk: TalkId
  constructor(db: Database, talk: TalkId) {
    this.db = db
    this.talk = talk
  }

  async load(): Promise<Step[]> {
    const { rows } = await this.db.query(
      'select ask, source, written_by, pages, state from talk_step where talk_id = $1 and undone_at is null order by number',
      [talkKey(this.talk)],
    )
    return rows.map((r) => ({
      ask: r.ask,
      source: r.source,
      by: r.written_by,
      ...(r.pages ? { pages: r.pages } : {}),
      ...(r.state ? { state: r.state } : {}),
    }))
  }

  async add(number: number, step: Step, about: Outline): Promise<void> {
    await begin(this.db, this.talk)
    await this.db.query(
      `insert into talk_step (talk_id, number, ask, source, outline, written_by, pages, state) values ($1, $2, $3, $4, $5, $6, $7, $8)
       on conflict (talk_id, number) where undone_at is null
       do update set ask = excluded.ask, source = excluded.source, outline = excluded.outline, written_by = excluded.written_by, pages = excluded.pages, state = excluded.state, created_at = now()`,
      [
        talkKey(this.talk),
        number,
        step.ask,
        step.source,
        JSON.stringify(about),
        step.by,
        step.pages ? JSON.stringify(step.pages) : null,
        step.state ? JSON.stringify(step.state) : null,
      ],
    )
  }

  async undo(number: number): Promise<void> {
    await this.db.query(
      'update talk_step set undone_at = now() where talk_id = $1 and number = $2 and undone_at is null',
      [talkKey(this.talk), number],
    )
  }
}

/** A screen or a chat is there from its first step on, or from the first thing that is kept on it. */
const begin = (db: Database, talk: TalkId) =>
  db.query('insert into talk (id, mode, language) values ($1, $2, $3) on conflict do nothing', [
    talkKey(talk),
    talk.mode,
    talk.language,
  ])

/** What is kept on a screen. In another language it is another screen, which still has the same name. */
export async function readShelf(db: Database, talk: TalkId): Promise<Shelf> {
  const { rows } = await db.query(
    `select id, shelf from talk where split_part(id, '/', 1) = $1 and split_part(id, '/', 2) = $2 and shelf is not null`,
    [talk.kind, talk.name],
  )
  const own: Shelf = rows.find((r) => r.id === talkKey(talk))?.shelf ?? EMPTY
  const title = own.title ?? rows.find((r) => r.shelf.title)?.shelf.title
  return { ...own, ...(title ? { title } : {}) }
}

export async function writeShelf(db: Database, talk: TalkId, shelf: Shelf): Promise<void> {
  await begin(db, talk)
  await db.query('update talk set shelf = $2 where id = $1', [talkKey(talk), JSON.stringify(shelf)])
}

/** How many screens of one kind there are, in all languages. */
export async function countScreens(db: Database, kind: string): Promise<number> {
  const { rows } = await db.query(
    `select count(*)::int as n from talk where split_part(id, '/', 1) = $1 and mode = 'screen'`,
    [kind],
  )
  return rows[0].n
}

/** Whether there is a screen of this name, in any language. */
export async function isTaken(db: Database, kind: string, name: string): Promise<boolean> {
  const { rows } = await db.query(
    `select 1 from talk where split_part(id, '/', 1) = $1 and split_part(id, '/', 2) = $2 limit 1`,
    [kind, name],
  )
  return rows.length > 0
}

interface ScreenRow {
  screen: string
  title: string | null
  /** What the first picture that is kept on it looked like. */
  look: string | null
  language: string
  ask: string
  at: string
  outline: Outline
}

/** The screens of one kind, with what is on them now. `uses` narrows it to those that show a source. */
export async function screens(db: Database, kind: string, uses?: string): Promise<ScreenRow[]> {
  const { rows } = await db.query(
    `select split_part(talk_id, '/', 2) as screen, title, look, language, ask, at, outline from (
       select distinct on (s.talk_id) s.talk_id, t.shelf->>'title' as title, t.shelf#>>'{pictures,0,look}' as look,
         t.language, s.ask, s.created_at as at, s.outline
       from talk_step s join talk t on t.id = s.talk_id
       where split_part(t.id, '/', 1) = $2 and s.undone_at is null order by s.talk_id, s.number desc
     ) latest where $1::jsonb is null or outline @> $1::jsonb order by at desc`,
    [uses === undefined ? null : JSON.stringify({ data: [{ source: uses }] }), kind],
  )
  return rows
}

/** The chats in one language, the newest first. What was asked first is what they are called. */
export async function chats(
  db: Database,
  kind: string,
  language: string,
): Promise<{ id: string; title: string; at: string }[]> {
  const { rows } = await db.query(
    `select split_part(t.id, '/', 2) as id,
       (select ask from talk_step where talk_id = t.id and undone_at is null order by number limit 1) as title,
       max(s.created_at) as at
     from talk t join talk_step s on s.talk_id = t.id and s.undone_at is null
     where split_part(t.id, '/', 1) = $1 and t.language = $2 group by t.id order by at desc limit 200`,
    [kind, language],
  )
  return rows
}

/** Deletes a chat for good. */
export async function forget(db: Database, talk: TalkId): Promise<void> {
  await db.query('delete from talk where id = $1', [talkKey(talk)])
}
