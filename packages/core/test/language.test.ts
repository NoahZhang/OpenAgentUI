import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  addWords,
  type CatalogInput,
  Conversation,
  type ConversationEvent,
  checkDocument,
  defineCatalog,
  inLanguage,
  systemPrompt,
  wordsIn,
} from '../src/index.ts'
import { claimsIn, unfounded } from '../src/pages.ts'

const CATALOG: CatalogInput = {
  components: {
    Stat: {
      props: 'label: string; value: number',
      desc: { en: 'One number.', 'zh-CN': '一个数字。' },
      example: { en: '<Stat label="Output" value={x} />', 'zh-CN': '<Stat label="产值" value={x} />' },
      children: 'none',
    },
  },
  sources: {
    Plant: {
      desc: { en: 'Plants', 'zh-CN': '工厂' },
      label: { en: 'Plants', 'zh-CN': '工厂' },
      fields: {
        output: { type: 'number', label: { en: 'Output', 'zh-CN': '产值' }, unit: { en: 't', 'zh-CN': '吨' } },
      },
    },
  },
  actions: { open: { desc: { en: 'Open it', 'zh-CN': '打开' } } },
}

test('a text is taken in the language asked for, or the nearest one', () => {
  const text = { en: 'Hello', 'zh-CN': '你好' }
  assert.equal(inLanguage(text, 'zh-CN'), '你好')
  assert.equal(inLanguage(text, 'zh'), '你好')
  assert.equal(inLanguage(text, 'en-GB'), 'Hello')
  assert.equal(inLanguage(text, 'fr'), 'Hello')
  assert.equal(inLanguage('Always', 'fr'), 'Always')
  assert.equal(inLanguage({ ja: 'こんにちは' }, 'fr'), 'こんにちは')
})

test('the prompt speaks one language from beginning to end', () => {
  const en = systemPrompt({ catalog: defineCatalog(CATALOG) })
  assert.doesNotMatch(en, /[\u4e00-\u9fff]/)
  assert.match(en, /<Stat> \{ label: string; value: number \}\n {2}One number\./)
  assert.match(en, /output: number \(Output, in t\)/)
  const zh = systemPrompt({ catalog: defineCatalog({ ...CATALOG, language: 'zh-CN' }) })
  assert.match(zh, /一个数字。\n {2}例: <Stat label="产值"/)
  assert.match(zh, /output: number \(产值, 单位 吨\)/)
  assert.doesNotMatch(zh, /One number|Only these/)
  // A chat answers in words first, and changes nothing that was said before.
  const chat = systemPrompt({ catalog: defineCatalog(CATALOG), mode: 'chat' })
  assert.match(chat, /You answer in a chat/)
  assert.match(chat, /<<<<<<< SEARCH/)
  assert.doesNotMatch(en, /<<<<<<< SEARCH/)
})

test('people are told things in their language, and numbers look the way they write them', async () => {
  const say = async (language?: string) => {
    const events: ConversationEvent[] = []
    const talk = new Conversation({ catalog: { ...CATALOG, language }, system: '', read: async () => [] })
    talk.join((e) => events.push(e))
    talk.ask('?')
    const last = events.at(-1)
    return last?.t === 'fail' && last.message
  }
  assert.equal(await say(), wordsIn('en').talk.closed)
  assert.equal(await say('zh-CN'), wordsIn('zh-CN').talk.closed)
  assert.notEqual(await say(), await say('zh-CN'))
  const date = async (language: string) => {
    const catalog = defineCatalog({ ...CATALOG, language })
    const { store } = await checkDocument(
      "{new Date('2026-03-05T10:20:30').toLocaleDateString()} {(1234.5).toLocaleString()}",
      {
        catalog,
        read: async () => [],
      },
    )
    return store.text()
  }
  assert.equal(await date('en'), '3/5/2026 1,234.5')
  assert.equal(await date('zh-CN'), '2026/3/5 1,234.5')
  assert.equal(await date('de'), '5.3.2026 1.234,5')
})

test('a language can be added, and the rest stays as it was', () => {
  addWords('eo', { talk: { failed: 'Tio ne funkciis.' } })
  assert.equal(wordsIn('eo').talk.failed, 'Tio ne funkciis.')
  assert.equal(wordsIn('eo').talk.closed, wordsIn('en').talk.closed)
  assert.notEqual(wordsIn('en').talk.failed, 'Tio ne funkciis.')
})

test('saying when something was is not a claim, in English either', () => {
  const claims = (text: string) => [...claimsIn(text)]
  assert.deepEqual(claims('Visitors rose 8% in 2026'), [8])
  assert.deepEqual(claims('In Q3 2026 there were 52 million, from 2020 to 2026'), [52])
  assert.deepEqual(claims('On October 28, 2026 and 3 November 2026: 12 projects'), [12])
  assert.deepEqual(claims('the first half of 2025 brought 2000 people'), [2000])
  const page = { n: 1, url: 'https://a.example', title: 'Parks', text: 'Three parks had the most visitors.' }
  assert.equal(unfounded([page], 1, '3 parks'), null)
  assert.equal(unfounded([page], 1, '4 parks'), 'Page [1] does not say 4')
})
