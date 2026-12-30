import assert from 'node:assert/strict'
import { test } from 'node:test'
import { CHAT, cityPrompt } from '../shared/catalog.ts'
import { sampleCity } from '../shared/sample/data.ts'
import { chatExamples } from '../shared/sample/examples.ts'
import { MORE } from './more-answers.ts'
import { drawsWell, play, tooEarly } from './play.ts'

const chat = (language: string, id: string) => chatExamples(language).find((e) => e.id === id)!.answer

for (const [language, answers] of [
  ['en', chatExamples('en')],
  ['zh-CN', [...chatExamples('zh-CN'), ...MORE]],
] as const)
  for (const { ask, answer } of answers)
    test(`"${ask}" draws without a single problem`, () => drawsWell(play(language, answer)))

test('both languages have the same examples', () => {
  const about = (language: string) => chatExamples(language).map((e) => [e.id, e.base, e.teach])
  assert.deepEqual(about('en'), about('zh-CN'))
  assert.doesNotMatch(JSON.stringify([chatExamples('en'), sampleCity('en').ontology]), /[\u4e00-\u9fff]/)
})

test('an example works out nothing before it is needed, as nothing new can be seen meanwhile', () => {
  for (const language of ['en', 'zh-CN'])
    for (const { ask, answer } of chatExamples(language)) assert.deepEqual(tooEarly(play(language, answer)), [], ask)
})

test('what a chat says is computed from the data, not written by the model', () => {
  assert.match(play('en', chat('en', 'fastest')).store.text(), /Harbourside, with 5\.8% in the last quarter/)
  assert.match(
    play('zh-CN', chat('zh-CN', 'depend')).store.text(),
    /首先是东岬海工：它在本市的采购有 39% 来自蓝湾复材。海岬医疗是 30%。/,
  )
  assert.match(play('zh-CN', chat('zh-CN', 'plan')).store.text(), /一共 4 家/)
})

test('the prompt stays a reasonable size, and speaks one language', () => {
  for (const language of ['en', 'zh-CN']) {
    const prompt = cityPrompt(CHAT, sampleCity(language).ontology, language)
    assert.ok(prompt.length < (language === 'en' ? 30_000 : 20_000), `${language}: ${prompt.length} characters`)
    assert.ok(prompt.includes('CityMap') && prompt.includes('gdpGrowth'))
    if (language === 'en') assert.doesNotMatch(prompt, /[\u4e00-\u9fff]/)
  }
})
