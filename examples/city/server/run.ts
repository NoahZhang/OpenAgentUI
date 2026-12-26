import { existsSync } from 'node:fs'
import type { RequestListener, Server } from 'node:http'
import { join } from 'node:path'
import { isCurrent } from './built.ts'
import { type CityOptions, startCity } from './city.ts'
import type { Config } from './config.ts'
import { builtPages } from './pages.ts'
import { serverWords } from './words.ts'

/** Serves the page in a folder. It is built first where it does not belong to the code any more. */
export async function serveBuilt(folder: string, sources: string[], config: Config, options?: CityOptions) {
  const words = serverWords(config.language)
  const root = join(folder, 'dist')
  if (!isCurrent(root, sources)) {
    const page = join(root, 'index.html')
    console.log(existsSync(page) ? words.rebuilding : words.building)
    try {
      const { build } = await import('vite')
      await build({ root: folder, logLevel: 'warn' })
    } catch (err) {
      if (!existsSync(page)) giveUp(config, err as Error)
      console.warn(words.notBuilt((err as Error).message))
    }
  }
  await run(config, () => builtPages(root), options)
}

/** The same server, with the page built on the fly and reloaded as you edit. */
export async function serveFresh(folder: string, config: Config, options?: CityOptions) {
  const { createServer } = await import('vite')
  const pages = async (server: Server): Promise<RequestListener> => {
    const vite = await createServer({
      root: folder,
      server: { middlewareMode: true, hmr: { server } },
      appType: 'mpa',
    })
    return vite.middlewares
  }
  await run(config, pages, options)
}

/** Until it is told to stop. */
async function run(config: Config, pages: Parameters<typeof startCity>[1], options?: CityOptions) {
  const city = await startCity(config, pages, options).catch((err) => giveUp(config, err))
  for (const signal of ['SIGINT', 'SIGTERM'] as const)
    process.once(signal, () => void city.close().finally(() => process.exit(0)))
}

function giveUp(config: Config, err: Error): never {
  console.error(serverWords(config.language).notStarted(err.message))
  process.exit(1)
}
