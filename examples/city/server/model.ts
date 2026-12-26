import type { Search, Writer } from '@openagentui/core'
import {
  type ClaudeOptions,
  chatWriter,
  claudeWriter,
  type DeepSeekOptions,
  deepseekSearch,
  deepseekWriter,
} from '@openagentui/server'

export const PROVIDERS = ['deepseek', 'claude', 'other'] as const
export type Provider = (typeof PROVIDERS)[number]

/** Settings of one provider. What is left out has a sensible default. */
export interface ProviderSettings {
  key?: string
  model?: string
  effort?: string
  /** The address of the service, where it is not the usual one. */
  baseURL?: string
}

/** Which model writes. `use` left out means: whichever is set up, DeepSeek first. */
export type ModelSettings = { use?: Provider } & Record<Provider, ProviderSettings>

export interface OpenModel {
  provider: Provider
  name: string
  write: Writer
}

/** Null when nothing is set up: then only the prepared requests are answered. */
export function openModel(m: ModelSettings, language: string): OpenModel | null {
  const provider = m.use ?? PROVIDERS.find((p) => ready(p, m[p]))
  if (!provider || !ready(provider, m[provider])) return null
  const { key, model, effort, baseURL } = m[provider]
  switch (provider) {
    case 'deepseek':
      return {
        provider,
        name: model || 'deepseek-flash',
        write: deepseekWriter({
          key: key || '',
          model: model || undefined,
          effort: (effort || undefined) as DeepSeekOptions['effort'],
          baseURL: baseURL || undefined,
          language,
        }),
      }
    case 'claude':
      return {
        provider,
        name: model || 'claude-sonnet-5-6',
        write: claudeWriter({
          key,
          baseURL: baseURL || undefined,
          model: model || undefined,
          effort: (effort || undefined) as ClaudeOptions['effort'],
          language,
        }),
      }
    case 'other':
      return {
        provider,
        name: model!,
        write: chatWriter({ baseURL: baseURL!, key: key || undefined, model: model!, language }),
      }
  }
}

/**
 * Web search, for whichever model writes. DeepSeek's takes the same key as its models. Any
 * other search service fits in here as well: it needs one function, see Search.
 */
export function openSearch(
  { deepseek: { key, baseURL } }: ModelSettings,
  mode: 'on' | 'off' | undefined,
  language: string,
): Search | undefined {
  const official = !baseURL || /^https:\/\/api\.deepseek\.com(\/|$)/.test(baseURL)
  // An address of your own has the model, and most likely no search. The key stays with that address.
  if (!key || mode === 'off' || (!official && mode !== 'on')) return undefined
  return deepseekSearch({ key, baseURL: official ? undefined : baseURL, language })
}

/** A service of your own may ask for no key. The others always do. */
const ready = (p: Provider, s: ProviderSettings) => (p === 'other' ? Boolean(s.baseURL && s.model) : Boolean(s.key))
