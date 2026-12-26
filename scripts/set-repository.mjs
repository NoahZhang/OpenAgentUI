// Tells npm, the documents and the issue forms where this repository lives. Once is enough.
//
//   node scripts/set-repository.mjs your-organisation/OpenAgentUI
//
// npm checks that the address in a package is the repository it was built in, so this has to be
// right before the first release.
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const slug = process.argv[2]
if (!/^[\w.-]+\/[\w.-]+$/.test(slug ?? '')) throw new Error('Say where it lives, such as your-organisation/OpenAgentUI')
const root = join(import.meta.dirname, '..')
const home = `https://github.com/${slug}`
const change = (path, edit) => writeFileSync(join(root, path), edit(readFileSync(join(root, path), 'utf8')))

for (const name of ['core', 'react', 'server'])
  change(`packages/${name}/package.json`, (text) => {
    const { homepage: _h, repository: _r, bugs: _b, ...manifest } = JSON.parse(text)
    const out = {}
    for (const [key, value] of Object.entries(manifest)) {
      out[key] = value
      if (key === 'author')
        Object.assign(out, {
          homepage: `${home}#readme`,
          repository: { type: 'git', url: `git+${home}.git`, directory: `packages/${name}` },
          bugs: `${home}/issues`,
        })
    }
    return `${JSON.stringify(out, null, 2)}\n`
  })

const badges = [
  `[![CI](${home}/actions/workflows/ci.yml/badge.svg)](${home}/actions/workflows/ci.yml)`,
  `[![npm](https://img.shields.io/npm/v/@openagentui/core)](https://www.npmjs.com/package/@openagentui/core)`,
].join('\n')
for (const path of ['README.md', 'README.zh-CN.md'])
  change(path, (text) =>
    text
      .replace(/<!-- badges -->[\s\S]*?<!-- \/badges -->/, `<!-- badges -->\n${badges}\n<!-- /badges -->`)
      .replace(
        /^git clone .*$/m,
        `git clone ${home}.git ${slug.split('/')[1] === 'OpenAgentUI' ? '' : 'OpenAgentUI'}`.trim(),
      ),
  )
change('.github/ISSUE_TEMPLATE/config.yml', (text) => text.replace(/url: \S+/, `url: ${home}/security/advisories/new`))
console.log(`Everything points at ${home} now.`)
