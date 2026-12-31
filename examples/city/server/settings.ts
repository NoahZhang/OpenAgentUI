import { chmod, mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import type { IncomingMessage } from 'node:http'
import { dirname } from 'node:path'
import { type Search, type Writer, WriterError } from '@openagentui/core'
import * as z from 'zod/v4'
import type { Config } from './config.ts'
import {
  ADDRESSES,
  type ModelSettings,
  type OpenModel,
  openModel,
  openSearch,
  PROTOCOLS,
  type Protocol,
  type ServiceSettings,
} from './model.ts'
import { type ServerWords, serverWords } from './words.ts'

/** What was set up on a page. Goes before the environment, field by field. */
const PART = z.object({ baseURL: z.string(), key: z.string(), model: z.string(), effort: z.string() }).partial()
const SAVED = z.object({ use: z.enum(PROTOCOLS), openai: PART, anthropic: PART }).partial()
type Saved = z.infer<typeof SAVED>

const short = (max: number) => z.string().trim().max(max)
/** A key ends up in a request header, so it has to be plain characters. */
const KEY = short(500).regex(/^[\x21-\x7e]*$/, 'badKey')
const ADDRESS = short(500).regex(/^https?:\/\/\S+$/, 'badAddress')
const FORM = z.object({
  use: z.enum(PROTOCOLS),
  key: KEY.optional(),
  /** Drop the key that was saved here. */
  forget: z.boolean().optional(),
  model: short(200).optional(),
  effort: short(20).optional(),
  baseURL: z.union([z.literal(''), ADDRESS]).optional(),
})
type Form = z.infer<typeof FORM>

export class Settings {
  private readonly env: ModelSettings
  private readonly file: string | undefined
  private readonly searching: Config['search']
  private saved: Saved = {}
  /** A writer and a search that take the place of everything set up here. For tests. */
  private readonly own: { write?: Writer; search?: Search }

  private constructor(
    config: Pick<Config, 'model' | 'settingsFile' | 'search'>,
    own: { write?: Writer; search?: Search },
  ) {
    this.own = own
    this.env = config.model
    this.file = config.settingsFile
    this.searching = config.search
  }

  static async open(
    config: Pick<Config, 'model' | 'settingsFile' | 'search'>,
    own: { write?: Writer; search?: Search } = {},
  ): Promise<Settings> {
    const s = new Settings(config, own)
    if (s.file) {
      try {
        s.saved = SAVED.parse(JSON.parse(await readFile(s.file, 'utf8')))
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code !== 'ENOENT')
          console.warn(`[city] ${s.file} cannot be read and is left out: ${err instanceof Error ? err.message : err}`)
      }
    }
    return s
  }

  /** The model in use now. What it says when something goes wrong is in this language. */
  model(language: string): OpenModel | null {
    const { write } = this.own
    return write ? { protocol: 'openai', name: 'custom', write } : openModel(this.all(), language)
  }

  /** Where it looks things up, if it can. */
  search(language: string): Search | undefined {
    return this.own.search ?? openSearch(this.all(), this.searching, language)
  }

  /** The form as it would be if it were saved, without saving it. */
  with(form: Form, language: string): { saved: Saved; model: OpenModel | null; search?: Search; key?: string } {
    const { use, key, forget, ...rest } = form
    const next: ServiceSettings = { ...this.saved[use], ...rest }
    if (key) next.key = key
    else if (forget || addressOf(use, next, this.env) !== this.all()[use].baseURL) delete next.key
    const saved = { ...this.saved, use, [use]: next }
    const all = merge(this.env, saved)
    return {
      saved,
      model: openModel(all, language),
      search: openSearch(all, this.searching, language),
      key: all[use].key,
    }
  }

  async save(form: Form) {
    const { saved } = this.with(form, 'en')
    if (this.file) {
      await mkdir(dirname(this.file), { recursive: true })
      const fresh = `${this.file}.new`
      await writeFile(fresh, JSON.stringify(saved, null, 2), { mode: 0o600 })
      await chmod(fresh, 0o600) // the file may have been there already, with other rights
      await rename(fresh, this.file)
    }
    this.saved = saved
  }

  get editable(): boolean {
    return Boolean(this.file)
  }

  /** For the form on a page. Keys go in and never come out: only their last characters are shown. */
  view() {
    const all = this.all()
    const one = (p: Protocol) => {
      const { key, model, effort, baseURL } = all[p]
      return {
        key: key
          ? {
              end: key.length > 12 ? key.slice(-4) : '',
              from: this.saved[p]?.key ? ('saved' as const) : ('env' as const),
            }
          : null,
        model: model ?? '',
        effort: effort ?? '',
        baseURL: baseURL ?? '',
      }
    }
    const model = this.model('en')
    return {
      use: model?.protocol ?? all.use ?? null,
      model: model?.name ?? null,
      search: this.searching.off ? 'off' : this.search('en') ? 'ready' : 'needs-key',
      file: this.file,
      services: { openai: one('openai'), anthropic: one('anthropic') },
    }
  }

  private all(): ModelSettings {
    return merge(this.env, this.saved)
  }
}

const addressOf = (p: Protocol, own: ServiceSettings, env: ModelSettings) =>
  own.baseURL || env[p].baseURL || ADDRESSES[p]

function merge(env: ModelSettings, saved: Saved): ModelSettings {
  const one = (p: Protocol): ServiceSettings => {
    const own: ServiceSettings = Object.fromEntries(Object.entries(saved[p] ?? {}).filter(([, v]) => v))
    const all = { ...env[p], ...own, baseURL: addressOf(p, own, env) }
    // A key belongs to the address it came with. Sent anywhere else, it would be given away.
    if (all.baseURL !== addressOf(p, {}, env) && !own.key) delete all.key
    return all
  }
  return { use: saved.use ?? env.use, openai: one('openai'), anthropic: one('anthropic') }
}

/**
 * Whoever changes these settings decides where the key is sent, so this is only for someone
 * at the computer the server runs on: not for the network, not through a proxy, and not for
 * another web page that is open on the same computer.
 */
export function atThisComputer(request: IncomingMessage): boolean {
  const { headers, socket, method } = request
  if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(socket.remoteAddress ?? '')) return false
  if (['x-forwarded-for', 'x-real-ip', 'forwarded', 'via'].some((h) => headers[h])) return false
  if (!isHome(headers.host)) return false
  if (method === 'GET')
    return (
      headers['sec-fetch-site'] === undefined || ['same-origin', 'none'].includes(String(headers['sec-fetch-site']))
    )
  return headers.origin === `http://${headers.host}` && /^application\/json\b/.test(headers['content-type'] ?? '')
}

/** The names a computer has for itself. */
export const isHome = (host: string | undefined) => /^(localhost|127\.0\.0\.1|::1|\[::1\])(:\d+)?$/.test(host ?? '')

/** GET /api/settings, POST /api/settings, POST /api/settings/test */
export async function settingsApi(
  path: string,
  request: IncomingMessage,
  settings: Settings,
  changed: () => void,
  language: string,
): Promise<[status: number, body: unknown]> {
  const words = serverWords(language)
  if (!settings.editable) return [404, { error: 'not found' }]
  if (!atThisComputer(request)) return [403, { error: words.onlyHere }]
  if (path === '/api/settings' && request.method === 'GET') return [200, settings.view()]
  if (request.method !== 'POST') return [405, { error: 'GET or POST' }]
  const form = FORM.safeParse(await body(request, 20_000))
  if (!form.success) {
    const what = form.error.issues[0]?.message
    return [400, { error: what === 'badKey' || what === 'badAddress' ? words[what] : words.badForm }]
  }
  if (path === '/api/settings') {
    await settings.save(form.data)
    changed()
    return [200, settings.view()]
  }
  if (path === '/api/settings/test') return [200, await tryOut(settings.with(form.data, language), words)]
  return [404, { error: 'not found' }]
}

/** What was sent along, or null if it is no JSON or longer than anybody needs. */
export async function body(request: IncomingMessage, most: number): Promise<unknown> {
  let raw = ''
  for await (const part of request) if ((raw += part).length > most) return null
  try {
    return JSON.parse(raw)
  } catch {
    return null
  }
}

/** Has the model say one word, and looks something up. That covers address, key, name and balance in one go. */
async function tryOut(
  { model, search, key }: { model: OpenModel | null; search?: Search; key?: string },
  words: ServerWords,
) {
  if (!model) return { ok: false, message: words.incomplete }
  const from = performance.now()
  const signal = AbortSignal.timeout(45_000)
  const wrong = (err: unknown) => {
    if (signal.aborted) return { message: words.tooLong }
    const cause = err instanceof WriterError ? err.cause : err
    const raw = cause instanceof Error ? cause.message : ''
    const reason = (/"message"\s*:\s*"([^"]+)"/.exec(raw)?.[1] ?? raw).slice(0, 300)
    return {
      message: err instanceof WriterError ? err.message : words.notConnected,
      reason: key ? reason.replaceAll(key, '…') : reason,
    }
  }
  const looked = search?.find(words.test.search, signal).then(
    () => 'ok',
    (err) => wrong(err).message,
  )
  try {
    for await (const piece of model.write({
      system: words.test.system,
      turns: [{ role: 'user', content: words.test.ask }],
      signal,
    })) {
      const seconds = Math.round((performance.now() - from) / 100) / 10
      if (typeof piece !== 'string' && 'thought' in piece) continue // people wait for the first word
      if (typeof piece === 'string' ? piece : piece.whole)
        return { ok: true, model: model.name, seconds, search: await looked }
    }
    return { ok: false, message: words.noAnswer }
  } catch (err) {
    return { ok: false, ...wrong(err) }
  }
}
