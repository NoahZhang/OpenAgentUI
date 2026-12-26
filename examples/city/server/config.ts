import { join } from 'node:path'
import { nearest } from '@openagentui/core'
import { type ModelSettings, PROVIDERS } from './model.ts'
import { LANGUAGES } from './words.ts'

/** Everything that differs between machines. Secrets come from the environment only. */
const env = process.env
/** Coding tools are often pointed at DeepSeek through these names. The key in them is a DeepSeek key. */
const borrowed = /^https:\/\/api\.deepseek\.com(\/|$)/.test(env.ANTHROPIC_BASE_URL ?? '')
  ? env.ANTHROPIC_AUTH_TOKEN || env.ANTHROPIC_API_KEY
  : undefined
const list = (v: string | undefined) =>
  v
    ?.split(',')
    .map((s) => s.trim())
    .filter(Boolean)

export const config = {
  /** Of what is said on the console. Every page chooses for itself. */
  language: nearest(LANGUAGES, env.APP_LANGUAGE || Intl.DateTimeFormat().resolvedOptions().locale)!,
  host: env.HOST || '127.0.0.1',
  port: Number(env.PORT || 8080),
  /** Nobody asked for this one: the next free one will do as well. */
  anyPort: !env.PORT,
  /** PostgreSQL. Without it, an embedded one keeps its files in DATA_DIR. */
  databaseUrl: env.DATABASE_URL,
  dataDir: env.DATA_DIR || join(import.meta.dirname, '../data/pg'),
  ontology: {
    /** The ontology platform's MCP address. Without it, the sample platform is started. */
    url: env.ONTOLOGY_MCP_URL,
    token: env.ONTOLOGY_MCP_TOKEN,
    describeTool: env.ONTOLOGY_DESCRIBE_TOOL || 'describe_ontology',
    queryTool: env.ONTOLOGY_QUERY_TOOL || 'query_objects',
    /** Object types to offer. A large ontology does not belong in a prompt as a whole. */
    types: list(env.ONTOLOGY_TYPES),
  },
  /** From the environment. What is set up on screen goes before it, see settings.ts. */
  model: {
    use: PROVIDERS.find((p) => p === env.MODEL),
    deepseek: {
      key: env.DEEPSEEK_API_KEY || borrowed,
      model: env.DEEPSEEK_MODEL,
      effort: env.DEEPSEEK_EFFORT,
      baseURL: env.DEEPSEEK_BASE_URL,
    },
    claude: {
      key: borrowed ? undefined : env.ANTHROPIC_API_KEY,
      model: env.CLAUDE_MODEL,
      effort: env.CLAUDE_EFFORT,
      baseURL: borrowed ? 'https://api.anthropic.com' : env.ANTHROPIC_BASE_URL,
    },
    /** Anything else that speaks the chat-completions format. */
    other: { key: env.MODEL_API_KEY, model: env.MODEL_NAME, baseURL: env.MODEL_BASE_URL },
  } as ModelSettings,
  /** Web search by DeepSeek, with the DeepSeek key. "off" does without it, "on" also asks an address of your own. */
  search: env.SEARCH === 'on' || env.SEARCH === 'off' ? env.SEARCH : undefined,
  /** Where the settings made on a page are kept. "off" takes the entry away, for a server that others look after. */
  settingsFile:
    env.SETTINGS === 'off' ? undefined : env.SETTINGS_FILE || join(import.meta.dirname, '../data/settings.json'),
  /** Other web addresses this server is reached by, e.g. behind a proxy that changes the host name. */
  origins: list(env.ALLOWED_ORIGINS) ?? [],
  /** What an empty big screen is asked first. Left out, the sample city shows an overview. A chat waits. */
  opening: env.OPENING,
  /** Seconds between reading again what is on screen. 0 reads only once. */
  refresh: Number(env.REFRESH_SECONDS || 60),
}
export type Config = typeof config
