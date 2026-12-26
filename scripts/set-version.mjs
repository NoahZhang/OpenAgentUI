// Gives all packages the same new version, and dates the changelog.
//
//   npm run set-version -- 0.2.0
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const version = process.argv[2]
if (!/^\d+\.\d+\.\d+(-[\w.]+)?$/.test(version ?? '')) throw new Error('Say which version, such as 0.2.0')
const root = join(import.meta.dirname, '..')

for (const group of ['packages', 'examples', 'apps'])
  for (const name of readdirSync(join(root, group))) {
    const path = join(root, group, name, 'package.json')
    // Not everything in there is a package. The Finder of a Mac leaves a file of its own.
    if (!existsSync(path)) continue
    const manifest = JSON.parse(readFileSync(path, 'utf8'))
    if (group === 'packages') manifest.version = version
    for (const other of Object.keys(manifest.dependencies ?? {}))
      if (other.startsWith('@openagentui/')) manifest.dependencies[other] = version
    writeFileSync(path, `${JSON.stringify(manifest, null, 2)}\n`)
  }

const changelog = join(root, 'CHANGELOG.md')
const text = readFileSync(changelog, 'utf8')
if (!text.includes('## Unreleased'))
  throw new Error('CHANGELOG.md has no "## Unreleased" section to turn into this version')
const today = new Date().toISOString().slice(0, 10)
writeFileSync(changelog, text.replace('## Unreleased', `## Unreleased\n\n## ${version} (${today})`))
console.log(`Everything is ${version} now. Run npm install to update package-lock.json.`)
