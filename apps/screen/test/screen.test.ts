import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { cityPrompt } from '../../../examples/city/shared/catalog.ts'
import { sampleCity } from '../../../examples/city/shared/sample/data.ts'
import { drawsWell, play, tooEarly, walk } from '../../../examples/city/test/play.ts'
import { CITY } from '../city/kind.ts'
import { FLIGHTS } from '../flights/kind.ts'
import { checkPlaces, PLACES } from '../shared/places.ts'
import type { Subject } from '../shared/subject.ts'
import { SUBJECTS, subjectIn } from '../subjects.ts'

const subjects = Object.entries<Subject>(SUBJECTS)
const answer = (subject: Subject, language: string, id: string) =>
  subject.examples(language).find((e) => e.id === id)!.answer
const draw = (subject: Subject, language: string, id: string, base?: string) =>
  play(language, answer(subject, language, id), base && answer(subject, language, base), subject)
const says = (subject: Subject, language: string, id: string, base?: string) =>
  draw(subject, language, id, base).store.text()

for (const [name, subject] of subjects)
  for (const language of ['en', 'zh-CN'])
    for (const e of subject.examples(language))
      test(`${name}: "${e.ask}" fills the screen without a single problem`, () => {
        const drawn = draw(subject, language, e.id, e.base)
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
    const drawn = play(language, /^```jsx\n([\s\S]*?)^```$/m.exec(text)![1], undefined, FLIGHTS)
    drawsWell(drawn)
    assert.deepEqual(checkPlaces(drawn.program), [])
    assert.deepEqual(tooEarly(drawn), [])
  })

for (const [name, subject] of subjects)
  test(`${name}: the scene waits for nothing that only the panels need`, () => {
    for (const language of ['en', 'zh-CN'])
      for (const { ask, id, base } of subject.examples(language)) {
        const { source } = draw(subject, language, id, base).result
        assert.deepEqual(tooEarly(play(language, source, undefined, subject)), [], ask)
      }
  })

test('headlines are computed from the data, not written by the model', () => {
  assert.match(says(FLIGHTS, 'zh-CN', 'overview'), /此刻飞往纽约的飞机最多，有 312 架/)
  assert.match(says(FLIGHTS, 'zh-CN', 'paris', 'overview'), /214 架飞机正飞往巴黎，来自纽约的最多/)
  assert.match(says(FLIGHTS, 'zh-CN', 'route'), /伦敦飞纽约要 7\.5 小时，回来能快 48 分钟/)
  assert.match(says(FLIGHTS, 'en', 'airport'), /5\.2% more flights than last week, 88% on time/)
  assert.match(says(FLIGHTS, 'en', 'ontime'), /Tokyo is the most punctual, 6 minutes late/)
  assert.match(says(FLIGHTS, 'en', 'curve'), /Flying the curve to Tokyo saves 1,660 km/)
  assert.match(says(CITY, 'zh-CN', 'overview'), /四个区合计 3,595 亿元，临港区最高/)
  assert.match(says(CITY, 'zh-CN', 'compare'), /东湾区总量和增速都领先/)
  assert.match(says(CITY, 'zh-CN', 'whatif'), /全市多出 13\.3 亿元/)
  assert.match(says(CITY, 'zh-CN', 'chain'), /东岬海工的 4 家上下游里，3 家近期有负向消息/)
  assert.match(says(CITY, 'en', 'overview'), /\$3,595m from 4 districts, most of it from Harbourside/)
  assert.match(says(CITY, 'en', 'compare'), /Eastbay is larger and grows faster, too/)
  assert.match(says(CITY, 'en', 'chain'), /3 of the 4 partners of Eastpoint Offshore had bad news lately/)
  assert.match(says(CITY, 'en', 'network'), /depends on 4 others, and 3 of them had bad news lately/)
})

test('picking a city on the globe turns everything around it to that city', () => {
  const { store, runtime, settle } = draw(FLIGHTS, 'en', 'overview')
  const find = (type: string) => [...walk(store)].find((n) => n.type === type)!
  const routes = () => find('Globe').props.links as { source: string; target: string }[]
  const ofMoscow = () => routes().filter((r) => [r.source, r.target].includes('Moscow')).length
  assert.equal(routes().length, 40)
  const before = ofMoscow()

  const pick = (name: string | null) => {
    runtime.event((find('Globe').props.onPick as { $h: string }).$h, [{ kind: 'Place', name }])
    settle()
  }
  pick('Moscow')
  assert.equal(find('Globe').props.focus, 'Moscow')
  assert.deepEqual([find('Stat').props.label, find('Stat').props.value], ['Heading for Moscow', 118])
  assert.ok(ofMoscow() > before, 'with all of its routes, also the quiet ones')
  pick(null)
  assert.deepEqual([find('Stat').props.label, routes().length], ['In the air now', 40])
})

test('the drawing of why planes fly in a curve can be rolled up by hand, and is about any city', () => {
  const { store, runtime, settle } = draw(FLIGHTS, 'en', 'curve')
  const find = (type: string) => [...walk(store)].find((n) => n.type === type)!
  const use = (type: string, name: string, value: unknown) => {
    runtime.event((find(type).props[name] as { $h: string }).$h, [value])
    settle()
  }
  /** How far the orange line is from a straight one, in units of the drawing. */
  const bulge = () => {
    const line = [...walk(store)].find((n) => n.type === 'polyline' && n.props.stroke === 'orange')!
    const all = String(line.props.points).split(/[ ,]+/).map(Number)
    const [x1, y1, x2, y2] = [...all.slice(0, 2), ...all.slice(-2)]
    const far = Math.hypot(x2 - x1, y2 - y1)
    const off = all.flatMap((x, i) => (i % 2 ? [] : ((x2 - x1) * (all[i + 1] - y1) - (y2 - y1) * (x - x1)) / far))
    return Math.max(...off.map(Math.abs))
  }
  use('Slider', 'onChange', 0)
  assert.ok(bulge() > 30, `a curve on the flat map: ${bulge()}`)
  use('Slider', 'onChange', 100)
  assert.ok(bulge() < 1, `and a straight line on the ball: ${bulge()}`)
  use('Chart', 'onPick', { name: 'San Francisco' })
  assert.match(store.text(), /Flying the curve to San Francisco saves 1,200 km/)
})

test('dragging the what-if slider moves every dependent number and marks them as estimates', () => {
  const { store, runtime, settle } = draw(CITY, 'en', 'whatif')
  const slider = [...walk(store)].find((n) => n.type === 'Slider')!
  runtime.event((slider.props.onChange as { $h: string }).$h, [2])
  settle()
  const stat = [...walk(store)].find((n) => n.type === 'Stat')!
  assert.ok(Math.abs((stat.props.value as number) - 26.557) < 0.001)
  assert.deepEqual((stat.props.$meta as any).value, { origin: 'estimate', from: ['District?{"sort":"-gdp"}'] })
})

test('two edits can be stacked on the same document', () => {
  const one = draw(CITY, 'en', 'overview-bad', 'overview').result.source
  const two = play('en', answer(CITY, 'en', 'overview-goals'), one, CITY)
  assert.deepEqual(two.result.failed, [])
  const drawn = [...walk(two.store)]
  assert.ok(drawn.some((n) => n.props.title === 'Bad news'))
  assert.equal(drawn.filter((n) => n.type === 'Meter').length, 10)
})

for (const [name, subject] of subjects)
  test(`${name}: both languages have the same prepared answers, and speak only one`, () => {
    const about = (language: string) => subject.examples(language).map((e) => [e.id, e.base, e.teach])
    assert.deepEqual(about('en'), about('zh-CN'))
    assert.doesNotMatch(JSON.stringify(subject.examples('en')), /[\u4e00-\u9fff]/)
  })

for (const [name, subject] of subjects)
  test(`${name}: the prompt names the four places and stays a reasonable size`, () => {
    for (const language of ['en', 'zh-CN']) {
      const prompt = cityPrompt(subject, (subject.sample ?? sampleCity)(language).ontology, language)
      assert.ok(prompt.length < (language === 'en' ? 32_000 : 21_000), `${language}: ${prompt.length} characters`)
      for (const place of PLACES) assert.ok(prompt.includes(`<${place}>`), place)
      if (language === 'en') assert.doesNotMatch(prompt, /[\u4e00-\u9fff]/)
    }
  })

test('a model only hears of the scene that goes with the subject', () => {
  const prompt = (subject: Subject) => cityPrompt(subject, (subject.sample ?? sampleCity)('en').ontology, 'en')
  assert.match(prompt(FLIGHTS), /<Globe /)
  assert.doesNotMatch(prompt(FLIGHTS), /CityMap/)
  assert.match(prompt(CITY), /<CityMap/)
  assert.doesNotMatch(prompt(CITY), /Globe/)
})

test('the address of the page says what the screen is about, and anything else means the usual one', () => {
  assert.equal(subjectIn(''), 'flights')
  assert.equal(subjectIn('?screen=lobby&about=city'), 'city')
  for (const other of ['?about=', '?about=weather', '?about=constructor', '?About=city'])
    assert.equal(subjectIn(other), 'flights', other)
})
