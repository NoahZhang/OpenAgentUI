import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { Conversation, type ConversationEvent, defineCatalog, nearest, type ProgramOp } from '@openagentui/core'
import { checkInThread } from '@openagentui/server'
import { cityCatalog, cityPrompt, type Kind } from '../shared/catalog.ts'
import type { ObjectQuery } from '../shared/ontology.ts'
import { openPlatform } from './city.ts'
import type { Config } from './config.ts'
import { Settings } from './settings.ts'
import { LANGUAGES } from './words.ts'

/** What is not in the data of the city. */
export const ONLINE: Record<string, string[]> = {
  en: [
    'What is new in offshore wind this week?',
    'How large is the GDP of Portland, Oregon and of Portland, Maine? Put them next to ours',
  ],
  'zh-CN': ['山东省今年的海洋经济有哪些新政策', '青岛和烟台最近公布的 GDP 是多少，和我们放在一起比'],
}

export interface Trial {
  /** What to try, by name: a sort of page, and what to ask it. --about=… chooses one, or else it is the first. */
  kinds: Record<string, Asked>
  config: Config
  /** The app this is for. What the model wrote goes into its data/tries. */
  folder: string
  /** What is wrong with a whole document that only this sort of page can tell. */
  check?: (program: readonly ProgramOp[]) => string[]
}
export interface Asked {
  kind: Kind
  /** What to ask in each language, unless the command says something else. A leading + continues the one before. */
  asks: Record<string, string[]>
  /** Asked as well where the model can search the web. */
  online?: Record<string, string[]>
}

/**
 * Asks the model a list of things and reports how it went: whether each answer ran without
 * problems, whether every number has a source and is found there, and how long people would
 * have waited. It uses the server's own settings, so it also tries the real ontology platform
 * when there is an address for it.
 */
export async function tryModel({ kinds, config, folder, check = () => [] }: Trial): Promise<never> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { lang: { type: 'string' }, about: { type: 'string', default: Object.keys(kinds)[0] } },
  })
  if (!Object.hasOwn(kinds, values.about)) {
    console.error(`--about can be ${Object.keys(kinds).join(' or ')}, not ${values.about}`)
    process.exit(1)
  }
  const { kind, asks: usual, online } = kinds[values.about]
  const language = nearest(LANGUAGES, values.lang ?? config.language)!
  const settings = await Settings.open(config)
  const model = settings.model(language)
  const search = settings.search(language)
  if (!model) {
    console.error(
      `There is no model yet. Start the server and fill in "Settings" on a page, or put MODEL_NAME and the rest into ${join(folder, '.env')}`,
    )
    process.exit(1)
  }
  const asks = positionals.length ? positionals : [...usual[language], ...((search && online?.[language]) || [])]

  const { platform, ontology, sample } = await openPlatform(config, language, kind)
  const catalog = cityCatalog(ontology, language, kind)
  const compiled = defineCatalog(catalog)
  const read = (type: string, q: unknown) => platform.query(type, q as ObjectQuery)
  const dir = join(folder, 'data/tries', new Date().toISOString().slice(0, 19).replaceAll(':', '-'))
  await mkdir(dir, { recursive: true })

  const fresh = () =>
    new Conversation({
      mode: kind.mode,
      catalog,
      system: cityPrompt(kind, ontology, language, sample),
      read,
      write: model.write,
      search,
      check: checkInThread,
      onError: (err) => console.error(`            ${err instanceof Error ? err.message : err}`),
    })
  const seconds = (ms: number | undefined) => (ms === undefined ? '    —' : `${(ms / 1000).toFixed(1)}s`.padStart(5))

  console.log(`${model.name}, web search ${search ? 'on' : 'off'}, ${ontology.name}, ${kind.mode}\n`)
  console.log('result     drawn  done  chars  looked up  asked')
  let talk = fresh()
  let good = 0
  for (const [i, line] of asks.entries()) {
    const follow = line.startsWith('+') && i > 0
    const ask = line.replace(/^\+/, '')
    if (!follow) talk = fresh()
    const r = await one(talk, ask, check)
    const step = r.failed ? undefined : talk.steps.at(-1)
    const source = step?.source ?? ''
    const checked = await checkInThread(source, {
      catalog: compiled,
      read,
      pages: step?.pages,
      asked: talk.steps.map((s) => s.ask).join('\n'),
    })
    const problems = r.failed ? [r.failed] : [...checked.problems, ...check(r.program)]
    if (problems.length === 0) good++
    const result = r.failed ? '✗ failed' : problems.length ? '✗ problems' : r.repaired ? '✓ repaired' : '✓ fine'
    console.log(
      `${result.padEnd(10)} ${seconds(r.first)} ${seconds(r.total)} ${String(r.chars).padStart(6)} ${String(r.lookups.length || '').padStart(10)}  ${follow ? '└ ' : ''}${ask}`,
    )
    for (const note of [...r.lookups, ...problems]) console.log(`            ${note}`)
    const pages = (step?.pages ?? []).map((p) => `[^${p.n}]: ${p.title} ${p.url}\n${p.text ?? ''}\n`).join('\n')
    if (source || r.text)
      await writeFile(
        join(dir, `${String(i + 1).padStart(2, '0')}.md`),
        (source || r.text) + (pages && `\n\n---\n\n${pages}`),
      )
  }
  console.log(`\n${good} of ${asks.length} without problems. What was written is in ${dir}`)
  await platform.close()
  process.exit(good === asks.length ? 0 : 1)
}

interface Run {
  /** Milliseconds until there was something to see. */
  first?: number
  /** Milliseconds until all of it was written. */
  total?: number
  chars: number
  text: string
  program: ProgramOp[]
  /** What it looked up on the web. */
  lookups: string[]
  repaired: boolean
  failed?: string
}

async function one(talk: Conversation, ask: string, check: NonNullable<Trial['check']>): Promise<Run> {
  const from = performance.now()
  const run: Run = { chars: 0, text: '', program: [], lookups: [], repaired: false }
  const leave = talk.join((e: ConversationEvent) => {
    if (e.t === 'text') run.chars = (run.text += e.delta).length
    else if (e.t === 'doing' && e.what) run.lookups.push(e.what)
    else if (e.t === 'program') {
      run.program = e.fresh ? [...e.ops] : [...run.program, ...e.ops]
      if (e.ops.some((op) => op.op === 'node')) run.first ??= performance.now() - from
      // A page says this once the document is whole, and then the model gets to repair it.
      if (e.ops.some((op) => op.op === 'end')) talk.problems(check(run.program), e.version)
    } else if (e.t === 'fail') run.failed = e.message
    else if (e.t === 'finish') {
      run.repaired = run.total !== undefined // a second time: the first answer had problems
      run.total = performance.now() - from
      run.failed = e.failed
    }
  })
  // Joining shows what is there already. Only what comes now counts.
  Object.assign(run, { first: undefined, total: undefined, chars: 0, text: '' })
  talk.ask(ask)
  await talk.settled()
  leave()
  return run
}
