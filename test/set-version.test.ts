import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'

const SCRIPT = readFileSync(join(import.meta.dirname, '../scripts/set-version.mjs'), 'utf8')
const manifest = (name: string, version: string, dependencies?: Record<string, string>) =>
  `${JSON.stringify({ name, version, dependencies }, null, 2)}\n`

test('a new version goes into every package, whatever else lies beside them', (t) => {
  // A small repository of its own, so that this one stays as it is.
  const root = mkdtempSync(join(tmpdir(), 'set-version-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const read = (path: string) => readFileSync(join(root, path), 'utf8')
  const write = (path: string, text: string) => {
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), text)
  }
  write('scripts/set-version.mjs', SCRIPT)
  write('packages/core/package.json', manifest('@openagentui/core', '0.1.0'))
  write(
    'packages/react/package.json',
    manifest('@openagentui/react', '0.1.0', { '@openagentui/core': '0.1.0', clsx: '^2.1.1' }),
  )
  write('examples/city/package.json', manifest('city', '0.1.0', { '@openagentui/react': '0.1.0' }))
  write('apps/screen/package.json', manifest('screen', '0.1.0', { city: '*', '@openagentui/core': '0.1.0' }))
  write('CHANGELOG.md', '# Changelog\n\n## Unreleased\n\n- Something new\n')
  // The Finder of a Mac leaves such a file wherever somebody looked. An app that was removed leaves what was built of it.
  for (const group of ['packages', 'examples', 'apps']) write(`${group}/.DS_Store`, 'Bud1')
  write('apps/removed/dist/index.html', '<p>')

  const script = join(root, 'scripts/set-version.mjs')
  const { status, stderr } = spawnSync(process.execPath, [script, '0.2.0'], { encoding: 'utf8' })
  assert.equal(status, 0, stderr)
  assert.equal(read('packages/core/package.json'), manifest('@openagentui/core', '0.2.0'))
  assert.equal(
    read('packages/react/package.json'),
    manifest('@openagentui/react', '0.2.0', { '@openagentui/core': '0.2.0', clsx: '^2.1.1' }),
  )
  // Nobody publishes these. They only use the packages.
  assert.equal(read('examples/city/package.json'), manifest('city', '0.1.0', { '@openagentui/react': '0.2.0' }))
  assert.equal(
    read('apps/screen/package.json'),
    manifest('screen', '0.1.0', { city: '*', '@openagentui/core': '0.2.0' }),
  )
  assert.match(
    read('CHANGELOG.md'),
    /^# Changelog\n\n## Unreleased\n\n## 0\.2\.0 \(\d{4}-\d\d-\d\d\)\n\n- Something new\n$/,
  )
  assert.equal(read('packages/.DS_Store'), 'Bud1')
})
