import { Conversation, type ConversationPort, type Mode, RemoteConversation, type Step } from '@openagentui/core'
import { cityCatalog, cityPrompt, type Kind } from '../../shared/catalog.ts'
import type { Ontology } from '../../shared/ontology.ts'
import { sampleCity } from '../../shared/sample/data.ts'
import { type PageClaude, pageSearch, pageWriter } from './claude-page.ts'
import type { Language } from './language.tsx'

/** Without a server: compiler, sample data and history all live in this page. */
export const STANDALONE = import.meta.env.VITE_ENGINE === 'local'

/** Sent along by the conversation: what the data is about, and what can be done. */
export interface Info {
  ontology: Ontology
  /** All of it is made up, and to be marked as such. */
  sample: boolean
  /** Seconds between reading again what is on screen. */
  refresh?: number
  /** Who writes the answers. */
  model?: string | null
  /** Whether that model can look things up on the web. */
  search?: boolean
  /** Whether all this can be set up from here. */
  settings?: boolean
  /** Whether phones can reach this server and say what a big screen should do. */
  remote?: boolean
}

/** A big screen or a chat on the server, by its name. `about` says which sort, where the server has several. */
export function remotePort(mode: Mode, name: string, language: Language, about?: string): ConversationPort {
  const at = new URL('./ws', location.href.replace(/^http/, 'ws'))
  at.search = String(new URLSearchParams({ [mode]: name, lang: language, ...(about && { about }) }))
  return new RemoteConversation(at, { language })
}

/** The same in this page, with sample data and, where there is one, the Claude of whoever looks at it. */
export function localPort(kind: Kind, language: Language, steps: readonly Step[] = []): Conversation {
  const claude = (globalThis as { claude?: PageClaude }).claude
  const { ontology, query } = (kind.sample ?? sampleCity)(language)
  const began = Date.now()
  const app = { ontology, sample: true, ...(kind.moves ? { refresh: kind.moves } : {}) }
  const talk = new Conversation({
    mode: kind.mode,
    catalog: cityCatalog(ontology, language, kind),
    system: cityPrompt(kind, ontology, language),
    app: app as never,
    prepared: kind.examples(language),
    read: async (source, params) => query(source, params as never, (Date.now() - began) / 1000),
    write: claude && pageWriter(claude, language),
    pace: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 14,
    onError: (err, what) => console.error(`[city] ${what}`, err),
  })
  if (steps.length) talk.restore([...steps])
  // Whether this page may search is only known after a moment.
  if (claude)
    void pageSearch(claude, language).then(
      (search) => search && talk.update({ search, app: { ...app, search: true } as never }),
    )
  return talk
}
