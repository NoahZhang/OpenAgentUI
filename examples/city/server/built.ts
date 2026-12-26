import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import type { Plugin } from 'vite'

const REPO = join(import.meta.dirname, '../../..')
/** Everything the page of the city is made from. */
export const CITY_SOURCES = [
  'package-lock.json',
  'packages/core/src',
  'packages/react/src',
  ...['index.html', 'shared', 'src', 'vite.config.ts'].map((name) => `examples/city/${name}`),
]
/** The build leaves it beside the page. */
export const MARKER = 'built-from.txt'

/** The same for the same sources, wherever they are and whenever they were written. */
export function fingerprint(sources = CITY_SOURCES, repo = REPO): string {
  const hash = createHash('sha256')
  const add = (path: string) => {
    const full = join(repo, path)
    if (statSync(full).isDirectory()) {
      for (const name of readdirSync(full).sort()) if (!name.startsWith('.')) add(`${path}/${name}`)
    } else hash.update(`${path}\0`).update(readFileSync(full))
  }
  sources.forEach(add)
  return hash.digest('hex').slice(0, 16)
}

/** Whether the built page belongs to the code beside it. After an update, or a change, it does not. */
export function isCurrent(dist: string, sources = CITY_SOURCES, repo = REPO): boolean {
  try {
    return readFileSync(join(dist, MARKER), 'utf8') === fingerprint(sources, repo)
  } catch {
    return false
  }
}

/** For Vite: has the build say what it was made from. */
export const builtFrom = (sources = CITY_SOURCES): Plugin => ({
  name: 'built-from',
  generateBundle() {
    this.emitFile({ type: 'asset', fileName: MARKER, source: fingerprint(sources) })
  },
})
