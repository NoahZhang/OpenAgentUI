// Turns the packages into what goes to npm: JavaScript, type declarations, the sources for
// debugging, and a manifest that points at them.
//
//   npm run build:packages                         release/core, release/react, release/server
//   npm run build:packages -- --scope @yourco      the same under another name, for a registry of your own
//   npm run build:packages -- --pack               also as .tgz files, to install without a registry
//
// Inside this repository nothing needs building: Node.js and Vite read the TypeScript sources directly.
import { execFileSync } from 'node:child_process'
import { copyFileSync, cpSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { parseArgs } from 'node:util'

const root = join(import.meta.dirname, '..')
const out = join(root, 'release')
const { scope, pack } = parseArgs({
  options: { scope: { type: 'string', default: '@openagentui' }, pack: { type: 'boolean' } },
}).values
if (!/^@[a-z0-9][a-z0-9._-]*$/.test(scope)) throw new Error('--scope wants a name such as @yourco')

const NAMES = ['core', 'react', 'server'] // in the order they depend on each other
const renamed = (text) => text.replaceAll('@openagentui/', `${scope}/`)
const files = (dir) =>
  readdirSync(dir, { recursive: true })
    .map((f) => join(dir, f))
    .filter((f) => statSync(f).isFile())
const js = (path) => path.replace(/^\.\/src\//, './dist/').replace(/\.tsx?$/, '.js')

rmSync(out, { recursive: true, force: true })

for (const name of NAMES) {
  const from = join(root, 'packages', name)
  const to = join(out, name)
  mkdirSync(to, { recursive: true })
  cpSync(join(from, 'src'), join(to, 'src'), { recursive: true })
  for (const file of files(join(to, 'src'))) writeFileSync(file, renamed(readFileSync(file, 'utf8')))

  // The packages built before this one stand in for their sources, so that only this one is compiled.
  const config = join(out, `tsconfig.${name}.json`)
  writeFileSync(
    config,
    JSON.stringify({
      extends: '../tsconfig.json',
      compilerOptions: {
        noEmit: false,
        declaration: true,
        declarationMap: true,
        sourceMap: true,
        allowImportingTsExtensions: false,
        rewriteRelativeImportExtensions: true,
        rootDir: `./${name}/src`,
        outDir: `./${name}/dist`,
        paths: Object.fromEntries(
          NAMES.slice(0, NAMES.indexOf(name)).flatMap((n) => [
            [`${scope}/${n}`, [`./${n}/dist/index.d.ts`]],
            [`${scope}/${n}/*`, [`./${n}/dist/*.d.ts`]],
          ]),
        ),
      },
      include: [`./${name}/src`],
    }),
  )
  execFileSync(process.execPath, [join(root, 'node_modules/typescript/bin/tsc'), '-p', config], { stdio: 'inherit' })
  rmSync(config)

  const dist = join(to, 'dist')
  for (const file of files(join(to, 'src')).filter((f) => f.endsWith('.css')))
    copyFileSync(file, join(dist, relative(join(to, 'src'), file)))
  for (const file of files(dist).filter((f) => /\.(js|d\.ts)$/.test(f))) {
    // The compiler rewrites imports, but not the address of a worker, nor the imports inside declarations.
    const text = readFileSync(file, 'utf8')
      .replace(/(new URL\(['"]\.\/[\w-]+)\.ts(['"],\s*import\.meta\.url)/g, '$1.js$2')
      .replace(/(from\s+['"]\.\.?\/[^'"]+|import\(['"]\.\.?\/[^'"]+)\.tsx?(?=['"])/g, '$1.js')
    writeFileSync(file, text)
  }

  // "private" keeps the sources from being published by mistake.
  const { private: _, ...source } = JSON.parse(readFileSync(join(from, 'package.json'), 'utf8'))
  const manifest = {
    ...source,
    exports: Object.fromEntries(
      Object.entries(source.exports).map(([key, path]) => [
        key,
        /\.tsx?$/.test(path) ? { types: js(path).replace(/\.js$/, '.d.ts'), default: js(path) } : js(path),
      ]),
    ),
    files: ['dist', 'src'],
    ...(Array.isArray(source.sideEffects) ? { sideEffects: source.sideEffects.map(js) } : {}),
  }
  writeFileSync(join(to, 'package.json'), `${renamed(JSON.stringify(manifest, null, 2))}\n`)
  writeFileSync(join(to, 'README.md'), renamed(readFileSync(join(from, 'README.md'), 'utf8')))
  copyFileSync(join(root, 'LICENSE'), join(to, 'LICENSE'))

  if (pack)
    execFileSync('npm', ['pack', '--pack-destination', out, '--silent'], {
      cwd: to,
      stdio: ['ignore', 'ignore', 'inherit'],
      shell: process.platform === 'win32',
    })
  console.log(`release/${name}  ${scope}/${name}@${source.version}`)
}
