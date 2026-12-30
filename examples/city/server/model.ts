import type { Search, Writer } from '@openagentui/core'
import { anthropicWriter, deepseekSearch, openaiWriter } from '@openagentui/server'

/** A model service speaks one of these. Whose it is makes no difference. */
export const PROTOCOLS = ['openai', 'anthropic'] as const
export type Protocol = (typeof PROTOCOLS)[number]

/** Where a service is unless somebody says so: at those who made the protocol. */
export const ADDRESSES: Record<Protocol, string> = {
  openai: 'https://api.openai.com/v1',
  anthropic: 'https://api.anthropic.com',
}

/** One service. Without a model there is nothing to ask, the rest can be left out. */
export interface ServiceSettings {
  baseURL?: string
  /** A service of your own may ask for none. */
  key?: string
  model?: string
  /** How much it thinks before it writes. Nothing or 'default' leaves that to the service. */
  effort?: string
}

/** One service for each protocol, and which of them writes. `use` left out means: the first that has a model. */
export type ModelSettings = { use?: Protocol } & Record<Protocol, ServiceSettings>

export interface OpenModel {
  protocol: Protocol
  name: string
  write: Writer
}

/** Null when nothing is set up: then only the prepared requests are answered. */
export function openModel(m: ModelSettings, language: string): OpenModel | null {
  const protocol = m.use ?? PROTOCOLS.find((p) => m[p].model)
  if (!protocol) return null
  const { baseURL = ADDRESSES[protocol], key, model, effort } = m[protocol]
  if (!model) return null
  const writer = { openai: openaiWriter, anthropic: anthropicWriter }[protocol]
  const write = writer({ baseURL, key, model, effort: effort === 'default' ? undefined : effort, language })
  return { protocol, name: model, write }
}

/** Web search is a service of its own, with a key and an address of its own. */
export interface SearchSettings {
  /** Keeps everything offline. */
  off?: boolean
  key?: string
  baseURL?: string
}

/**
 * Web search, for whichever model writes. The one that is built in asks DeepSeek. Any other fits
 * in here as well: it needs one function, see Search.
 */
export function openSearch(m: ModelSettings, own: SearchSettings, language: string): Search | undefined {
  if (own.off) return undefined
  if (own.key || own.baseURL) return deepseekSearch({ key: own.key, baseURL: own.baseURL, language })
  // Whoever has a model there has a key that searches as well. No other address gets to see it.
  const there = PROTOCOLS.map((p) => m[p]).find(
    (s) => s.key && /^https:\/\/api\.deepseek\.com(\/|$)/.test(s.baseURL ?? ''),
  )
  return there && deepseekSearch({ key: there.key, language })
}
