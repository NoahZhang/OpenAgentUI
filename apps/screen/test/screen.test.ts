import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { cityPrompt } from '../../../examples/city/shared/catalog.ts'
import { sampleCity } from '../../../examples/city/shared/sample/data.ts'
import { drawsWell, play, walk } from '../../../examples/city/test/play.ts'
import { SCREEN } from '../city/kind.ts'
import { checkPlaces, PLACES } from '../shared/places.ts'

const answer = (language: string, id: string) => SCREEN.examples(language).find((e) => e.id === id)!.answer
const draw = (language: string, id: string, base?: string) =>
  play(language, answer(language, id), base && answer(language, base), SCREEN)

for (const language of ['en', 'zh-CN'])
  for (const e of SCREEN.examples(language))
    test(`"${e.ask}" fills the screen without a single problem`, () => {
      const drawn = draw(language, e.id, e.base)
      drawsWell(drawn)
      assert.deepEqual(checkPlaces(drawn.program), [])
      const top = [...walk(drawn.store)][0].kids.map((id) => drawn.store.get(id)!.type)
      assert.equal(top[0], 'h2')
      assert.deepEqual([...top.slice(1)].sort(), PLACES.filter((p) => top.includes(p)).sort())
    })

for (const [language, folder] of [
  ['en', 'docs'],
  ['zh-CN', 'docs/zh-CN'],
])
  test(`the document about big screens shows one that works (${language})`, () => {
    const text = readFileSync(join(import.meta.dirname, '../../..', folder, 'big-screen.md'), 'utf8')
    const drawn = play(language, /^```jsx\n([\s\S]*?)^```$/m.exec(text)![1], undefined, SCREEN)
    drawsWell(drawn)
    assert.deepEqual(checkPlaces(drawn.program), [])
  })

test('headlines are computed from the data, not written by the model', () => {
  const says = (language: string, id: string) => draw(language, id).store.text()
  assert.match(says('zh-CN', 'overview'), /四个区合计 3,595 亿元，临港区最高/)
  assert.match(says('zh-CN', 'compare'), /东湾区总量和增速都领先/)
  assert.match(says('zh-CN', 'whatif'), /全市多出 13\.3 亿元/)
  assert.match(says('zh-CN', 'chain'), /东岬海工的 4 家上下游里，3 家近期有负向消息/)
  assert.match(says('en', 'overview'), /\$3,595m from 4 districts, most of it from Harbourside/)
  assert.match(says('en', 'compare'), /Eastbay is larger and grows faster, too/)
  assert.match(says('en', 'chain'), /3 of the 4 partners of Eastpoint Offshore had bad news lately/)
  assert.match(says('en', 'network'), /depends on 4 others, and 3 of them had bad news lately/)
})

test('dragging the what-if slider moves every dependent number and marks them as estimates', () => {
  const { store, runtime, settle } = draw('en', 'whatif')
  const slider = [...walk(store)].find((n) => n.type === 'Slider')!
  runtime.event((slider.props.onChange as { $h: string }).$h, [2])
  settle()
  const stat = [...walk(store)].find((n) => n.type === 'Stat')!
  assert.ok(Math.abs((stat.props.value as number) - 26.557) < 0.001)
  assert.deepEqual((stat.props.$meta as any).value, { origin: 'estimate', from: ['District?{"sort":"-gdp"}'] })
})

test('two edits can be stacked on the same document', () => {
  const one = draw('en', 'overview-bad', 'overview').result.source
  const two = play('en', answer('en', 'overview-goals'), one, SCREEN)
  assert.deepEqual(two.result.failed, [])
  const drawn = [...walk(two.store)]
  assert.ok(drawn.some((n) => n.props.title === 'Bad news'))
  assert.equal(drawn.filter((n) => n.type === 'Meter').length, 10)
})

test('both languages have the same prepared answers, and speak only one', () => {
  const about = (language: string) => SCREEN.examples(language).map((e) => [e.id, e.base, e.teach])
  assert.deepEqual(about('en'), about('zh-CN'))
  assert.doesNotMatch(JSON.stringify(SCREEN.examples('en')), /[\u4e00-\u9fff]/)
})

test('the prompt names the four places and stays a reasonable size', () => {
  for (const language of ['en', 'zh-CN']) {
    const prompt = cityPrompt(SCREEN, sampleCity(language).ontology, language)
    assert.ok(prompt.length < (language === 'en' ? 32_000 : 21_000), `${language}: ${prompt.length} characters`)
    for (const place of PLACES) assert.ok(prompt.includes(`<${place}>`), place)
    if (language === 'en') assert.doesNotMatch(prompt, /[\u4e00-\u9fff]/)
  }
})
