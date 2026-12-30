import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { checkDocument, compile, defineCatalog, type Page, toJavaScript } from '@openagentui/core'
import { cityCatalog } from '../examples/city/shared/catalog.ts'
import { sampleCity } from '../examples/city/shared/sample/data.ts'
import { SAMPLES } from '../examples/playground/src/samples/index.ts'
import { timeByWork } from '../packages/core/test/clock.ts'

timeByWork()

const ROOT = join(import.meta.dirname, '..')
const read = (file: string) => readFileSync(join(ROOT, file), 'utf8')
const markdown = (folder: string, deep = false) =>
  readdirSync(join(ROOT, folder), { recursive: deep })
    .map((f) => join(folder, String(f)))
    .filter((f) => f.endsWith('.md'))
const DOCS = markdown('docs', true)
const ALL = [
  ...markdown('.'),
  ...DOCS,
  // The Finder of a Mac leaves a file of its own in there.
  ...readdirSync(join(ROOT, 'packages'), { withFileTypes: true })
    .filter((f) => f.isDirectory())
    .map((f) => join('packages', f.name, 'README.md')),
]

const blocks = (text: string, language: string) =>
  [...text.matchAll(/^```(\w+)[^\n]*\n([\s\S]*?)^```$/gm)].filter((m) => m[1] === language).map((m) => m[2])
/** What the text says without its code, where a # is not a heading and a bracket not a link. */
const prose = (text: string) => text.replace(/^(`{3,})[\s\S]*?^\1$/gm, '').replace(/`[^`\n]*`/g, '``')

/** Web pages for the examples that quote some. */
const page = (n: number, text: string): Page => ({ n, url: `https://example.com/${n}`, title: `Page ${n}`, text })
const PAGES = [
  page(3, 'Offshore wind grew by 9.4 GW last year. 去年海上风电新增 9.4 GW。New rules for wind parks at sea.'),
  page(4, 'The year before, it grew by 7.1 GW. 前年新增 7.1 GW。'),
]

for (const [language, folder] of [
  ['en', 'docs'],
  ['zh-CN', 'docs/zh-CN'],
]) {
  const { catalog: input, query } = SAMPLES[language]
  const catalog = defineCatalog(input)

  test(`the documents that show the format run without problems (${language})`, async () => {
    const samples = ['format.md', 'how-it-works.md'].flatMap((name) => blocks(read(join(folder, name)), 'jsx'))
    assert.ok(samples.length >= 5)
    for (const source of samples) {
      const { problems, store } = await checkDocument(source, { catalog, read: query, pages: PAGES })
      assert.deepEqual(problems, [], source)
      assert.ok(store.size >= 2, source)
    }
  })

  test(`the JavaScript in the documents is what the compiler makes (${language})`, () => {
    const text = read(join(folder, 'how-it-works.md'))
    const { ops } = compile(blocks(text, 'jsx')[0], catalog)
    assert.equal(blocks(text, 'js')[0].trimEnd(), toJavaScript(ops).trimEnd())
  })

  test(`the sample in the README runs without problems (${language})`, async () => {
    const { ontology, query } = sampleCity(language)
    const [source] = blocks(read(language === 'en' ? 'README.md' : 'README.zh-CN.md'), 'jsx')
    const { problems, store } = await checkDocument(source, {
      catalog: defineCatalog(cityCatalog(ontology, language)),
      read: async (name, params) => query(name, params as never),
    })
    assert.deepEqual(problems, [])
    assert.match(JSON.stringify(store.tree()), /"Stat":\{[^}]*"value":\d/)
  })
}

test('what is made from the code is up to date: npm run docs', () => {
  const { stdout, status } = spawnSync(process.execPath, [join(ROOT, 'scripts/update-docs.mjs'), '--check'])
  assert.equal(String(stdout), '')
  assert.equal(status, 0)
})

test('both languages have the same documents with the same parts', () => {
  const english = markdown('docs').map((f) => f.split(/[\\/]/).at(-1)!)
  assert.deepEqual(
    markdown(join('docs', 'zh-CN')).map((f) => f.split(/[\\/]/).at(-1)!),
    english,
  )
  const pairs = [
    ...english.map((name) => [join('docs', name), join('docs', 'zh-CN', name)]),
    ['README.md', 'README.zh-CN.md'],
    ['CONTRIBUTING.md', 'CONTRIBUTING.zh-CN.md'],
  ]
  const shape = (file: string) => {
    const text = read(file)
    return {
      headings: [...prose(text).matchAll(/^(#+) /gm)].map((m) => m[1].length),
      code: [...text.matchAll(/^```(\w+)/gm)].map((m) => m[1]),
      rows: prose(text).match(/^\|/gm)?.length,
    }
  }
  for (const [a, b] of pairs) assert.deepEqual(shape(b), shape(a), `${b} and ${a} differ`)
})

/** The name GitHub gives a heading. */
const anchor = (heading: string) =>
  heading
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\p{M}\- _]/gu, '')
    .replaceAll(' ', '-')

test('every link inside the repository leads somewhere', () => {
  for (const file of ALL) {
    const text = read(file)
    for (const [, to] of prose(text).matchAll(/\]\(([^)\s]+)\)/g)) {
      if (/^[a-z]+:/i.test(to)) continue
      const [path, name] = decodeURI(to).split('#')
      const target = path ? join(dirname(file), path) : file
      assert.ok(existsSync(join(ROOT, target)), `${file}: ${to} does not exist`)
      if (name === undefined) continue
      const names = [...prose(read(target)).matchAll(/^#+ (.+)$/gm)].map((m) => anchor(m[1]))
      assert.ok(names.includes(name), `${file}: there is no ${to}, only ${names.join(', ')}`)
    }
  }
})
