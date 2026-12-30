// Uses what would go to npm the way a stranger would: builds the packages, looks them over,
// installs them into an empty project, type-checks the code in the documents against them,
// builds the minimal example there, starts its server and asks it something.
//
//   npm run check:packages
//   npm run check:packages -- --keep      leaves the project where it is, to look at it
import { execFileSync, spawn } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const root = join(import.meta.dirname, '..')
const json = (path) => JSON.parse(readFileSync(join(root, path), 'utf8'))
const shell = process.platform === 'win32'
const run = (command, args, cwd = root) => {
  console.log(`\n> ${command} ${args.join(' ')}`)
  execFileSync(command, args, { cwd, stdio: 'inherit', shell })
}

run(process.execPath, [join(root, 'scripts/build-packages.mjs'), '--pack'])
const { version } = json('packages/core/package.json')
const names = ['core', 'react', 'server']
const packed = (name) => join(root, 'release', `openagentui-${name}-${version}.tgz`)
for (const name of names) {
  run('npx', ['publint', join('release', name), '--strict'])
  run('npx', ['attw', packed(name), '--profile', 'esm-only', '--format', 'ascii', '--exclude-entrypoints', 'style.css'])
}

const dir = mkdtempSync(join(tmpdir(), 'openagentui-check-'))
// Also when a step fails: with its libraries the project takes hundreds of megabytes.
process.on('exit', () => {
  if (process.argv.includes('--keep')) console.log(`\nThe project is in ${dir}`)
  else rmSync(dir, { recursive: true, force: true, maxRetries: 5 })
})
process.on('SIGINT', () => process.exit(130)) // Ctrl+C would end it without the above
const dev = json('package.json').devDependencies
const {
  '@openagentui/core': _c,
  '@openagentui/react': _r,
  '@openagentui/server': _s,
  ...libraries
} = json('examples/minimal/package.json').dependencies
writeFileSync(
  join(dir, 'package.json'),
  JSON.stringify({
    name: 'check',
    private: true,
    type: 'module',
    dependencies: { ...libraries, ...Object.fromEntries(names.map((n) => [`@openagentui/${n}`, `file:${packed(n)}`])) },
    devDependencies: Object.fromEntries(
      ['typescript', 'vite', '@types/node', '@types/react', '@types/react-dom'].map((n) => [n, dev[n]]),
    ),
  }),
)
for (const file of ['catalog.ts', 'server.ts', 'main.tsx', 'index.html'])
  cpSync(join(root, 'examples/minimal', file), join(dir, file))

// Every piece of TypeScript in the documents, next to the files it talks about.
const documents = [
  'README.md',
  'README.zh-CN.md',
  ...readdirSync(join(root, 'docs'), { recursive: true })
    .filter((f) => f.endsWith('.md'))
    .map((f) => join('docs', f)),
]
let pieces = 0
for (const document of documents) {
  const text = readFileSync(join(root, document), 'utf8')
  const folder = join(dir, 'pieces', document.replace(/\W+/g, '-'))
  mkdirSync(folder, { recursive: true })
  cpSync(join(root, 'examples/minimal/catalog.ts'), join(folder, 'catalog.ts'))
  writeFileSync(
    join(folder, 'data.ts'),
    'export const readBooks = async (_source: string, _params: unknown): Promise<unknown> => []\n',
  )
  for (const [, language, code] of text.matchAll(/^```(tsx?)[^\n]*\n([\s\S]*?)^```/gm))
    writeFileSync(join(folder, `piece${++pieces}.${language}`), `${code}\nexport {}\n`)
}
writeFileSync(
  join(dir, 'tsconfig.json'),
  JSON.stringify({
    compilerOptions: {
      target: 'ES2023',
      module: 'ESNext',
      moduleResolution: 'Bundler',
      lib: ['ES2023', 'DOM', 'DOM.Iterable'],
      jsx: 'react-jsx',
      strict: true,
      noEmit: true,
      allowImportingTsExtensions: true,
      skipLibCheck: true,
      types: ['node', 'vite/client'],
    },
    include: ['*.ts', '*.tsx', 'pieces'],
  }),
)

run('npm', ['install', '--no-audit', '--no-fund'], dir)
console.log(`\n${pieces} pieces of code from ${documents.length} documents`)
run('npx', ['tsc'], dir)
run('npx', ['vite', 'build', '--logLevel', 'error'], dir) // Astryx marks its files for frameworks, and Vite warns about each

// The thread is a file that nothing imports, so only running it tells whether it is there. What a server is started
// with stays outside of it.
writeFileSync(
  join(dir, 'outside.mjs'),
  `import { isMainThread } from 'node:worker_threads'\nif (!isMainThread) throw new Error('This is for the server')\n`,
)
writeFileSync(
  join(dir, 'try.mjs'),
  `
import { defineCatalog } from '@openagentui/core'
import { standardCatalog } from '@openagentui/react/catalog'
import { checkInThread } from '@openagentui/server'
const options = { catalog: defineCatalog(standardCatalog), read: async () => [] }
const slow = 'let list = Array.from({ length: 10000 }, (_, i) => ({ i })); for (;;) list = JSON.parse(JSON.stringify(list))'
const [fine, endless] = await Promise.all(['{6 * 7}', '{(() => { ' + slow + ' })()}'].map((d) => checkInThread(d, options)))
console.log('Tried out in a thread:', fine.problems, endless.problems)
if (fine.problems.length || !/did not come to an end/.test(endless.problems)) process.exit(1)
`,
)
run(process.execPath, ['--import', './outside.mjs', 'try.mjs'], dir)

console.log('\n> node server.ts')
const server = spawn(process.execPath, ['server.ts'], {
  cwd: dir,
  env: { ...process.env, PORT: '5189' },
  stdio: ['ignore', 'pipe', 'inherit'],
})
try {
  await new Promise((done, fail) => {
    server.stdout.once('data', done)
    server.once('exit', (code) => fail(new Error(`The server ended with ${code}`)))
  })
  const ask = `
import { RemoteConversation } from '@openagentui/core'
const talk = new RemoteConversation('ws://127.0.0.1:5189/ws')
const late = setTimeout(() => process.exit(1), 20_000)
talk.join((e) => {
  if (e.t !== 'finish') return
  clearTimeout(late)
  console.log('It answered:', e.last.source.length, 'characters')
  talk.close()
})
talk.ask('Which book sells best?')
`
  writeFileSync(join(dir, 'ask.mjs'), ask)
  run(process.execPath, ['ask.mjs'], dir)
} finally {
  server.kill()
}
console.log('\nEverything works with what would be published.')
