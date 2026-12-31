import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { OntologyType } from '../../../examples/city/shared/ontology.ts'
import { sampleCity } from '../../../examples/city/shared/sample/data.ts'
import { drawsWell, play, walk } from '../../../examples/city/test/play.ts'
import { FLIGHTS } from '../flights/kind.ts'
import { type Choice, type Facts, firstChoice, open, panelFor, type Row, SUMS, study } from '../shared/new-panel.ts'
import type { Subject } from '../shared/subject.ts'
import { ARRANGING_WORDS } from '../src/arranging-words.ts'
import { SUBJECTS } from '../subjects.ts'

const WORDS = { en: ARRANGING_WORDS.en.panel, 'zh-CN': ARRANGING_WORDS['zh-CN'].panel }
type Language = keyof typeof WORDS

const typesOf = (subject: Subject, language: string): Map<string, Facts> => {
  const { ontology, query } = (subject.sample ?? sampleCity)(language)
  return new Map(ontology.types.map((type) => [type.name, study(type, query(type.name, { limit: 500 }) as Row[])]))
}
const page = (panel: string) => `## One more\n\n<Left>\n${panel}</Left>\n`
/** The one thing in the panel, drawn on the sample data. */
const inside = (subject: Subject, language: Language, facts: Facts, choice: Choice) => {
  const drawn = play(language, page(panelFor(facts, choice, WORDS[language])), undefined, subject)
  drawsWell(drawn)
  const [panel, what] = [...walk(drawn.store)].slice(4)
  assert.equal(panel.type, 'Panel')
  return { ...what.props, type: what.type, kind: what.props.type, title: panel.props.title } as Record<string, any>
}

for (const [name, subject] of Object.entries<Subject>(SUBJECTS))
  test(`${name}: whatever is chosen, there is something to see`, () => {
    for (const language of ['en', 'zh-CN'] as const)
      for (const facts of typesOf(subject, language).values()) {
        const [field] = facts.numbers
        assert.ok(facts.hows.length > 1, facts.type.label)
        for (const how of facts.hows)
          for (const by of how === 'ranking' ? facts.bys : how === 'curve' ? facts.times : [undefined])
            for (const sum of open(facts, { how, field, by: by?.key }).sums.length ? SUMS : [undefined]) {
              const what = inside(subject, language, facts, { how, field, by: by?.key, sum })
              const rows = what.data ?? what.items ?? what.rows ?? [what.value]
              const says = `${facts.type.label}, ${how} ${by?.label ?? ''} ${sum ?? ''}: ${JSON.stringify(rows)}`
              assert.ok(rows.length > 0 && !/null|NaN|undefined/.test(says), says)
            }
      }
  })

test('what comes first suits the data', () => {
  const first = (types: Map<string, Facts>, name: string) => firstChoice(types.get(name)!)
  const flights = typesOf(FLIGHTS, 'en')
  // The largest cities, a day hour by hour, and what has happened
  assert.deepEqual(first(flights, 'Airport'), { how: 'ranking', field: 'departures', by: 'name', sum: 'total' })
  assert.deepEqual(first(flights, 'Hour'), { how: 'curve', field: 'departures', by: 'hour', sum: 'total' })
  assert.equal(first(flights, 'Event')?.how, 'list')
  assert.equal(first(flights, 'Route')?.by, 'source target')
  const city = typesOf(SUBJECTS.city, 'en')
  assert.deepEqual(first(city, 'DistrictTrend'), { how: 'curve', field: 'gdpGrowth', by: 'quarter', sum: 'mean' })
  assert.equal(first(city, 'Event')?.how, 'list')
})

test('a choice is only there where there is something to choose', () => {
  const flights = typesOf(FLIGHTS, 'en')
  const airport = flights.get('Airport')!
  assert.ok(!airport.numbers.some((name) => ['lng', 'lat'].includes(name)), 'nobody compares longitudes')
  assert.ok(!airport.hows.includes('curve'), 'nothing in it says when')
  const lines = (type: string, choice: Choice) => {
    const { fields, bys, sums } = open(flights.get(type)!, choice)
    return [fields.length, bys.length, sums.length]
  }
  assert.deepEqual(lines('Airport', { how: 'ranking', field: 'delay', by: 'name' }), [5, 2, 0])
  assert.deepEqual(lines('Airport', { how: 'ranking', field: 'delay', by: 'region' }), [5, 2, 4], 'several in each')
  assert.deepEqual(lines('Hour', { how: 'curve', field: 'departures', by: 'hour' }), [0, 0, 4])
  assert.deepEqual(lines('Event', { how: 'list', field: 'wait' }), [0, 0, 0], 'on the right it says when')
})

test('numbers are what they say they are', () => {
  const flights = typesOf(FLIGHTS, 'en')
  const [airport, hour] = [flights.get('Airport')!, flights.get('Hour')!]
  const number = (choice: Partial<Choice>) => inside(FLIGHTS, 'en', airport, { how: 'number', ...choice })
  assert.equal(number({ field: 'departures' }).value, 12122)
  assert.equal(number({ field: 'departures' }).note, 'Cities, total')
  assert.equal(number({ field: 'delay' }).value, 14.85, 'minutes are averaged, unless somebody wants them added up')
  assert.equal(number({ field: 'delay', sum: 'total' }).value, 297)
  const worst = number({ field: 'delay', sum: 'most' })
  assert.deepEqual([worst.value, worst.note], [27, 'Delhi'])

  const ranking = inside(FLIGHTS, 'en', airport, { how: 'ranking', field: 'departures', by: 'region' })
  assert.equal(ranking.title, 'Departures today, by continent')
  assert.equal(ranking.data.length, 6, 'all of them, as one that is missing would be missed')
  const cities = inside(FLIGHTS, 'en', airport, { how: 'ranking', field: 'departures', by: 'name' })
  assert.deepEqual([cities.title, cities.data.length], ['Departures today, by city, top 5', 5])
  const values = ranking.data.map((row: { departures: number }) => row.departures)
  assert.deepEqual(
    values,
    values.toSorted((a: number, b: number) => b - a),
  )

  const day = inside(FLIGHTS, 'en', hour, { how: 'curve', field: 'departures' })
  assert.deepEqual([day.data.length, day.data[0].name, day.data.at(-1).name], [24, '00', '23'])
  assert.equal(
    day.data.reduce((sum: number, row: { departures: number }) => sum + row.departures, 0),
    12122,
  )
})

test('rows of the same time get a line each, as long as there are few of them', () => {
  const city = typesOf(SUBJECTS.city, 'zh-CN')
  const what = inside(SUBJECTS.city, 'zh-CN', city.get('DistrictTrend')!, { how: 'curve', field: 'gdpGrowth' })
  assert.deepEqual([what.kind, what.group, what.title], ['line', 'district', 'GDP 增速，按季度'])
  assert.equal(typesOf(FLIGHTS, 'en').get('Hour')!.lines, undefined, 'twenty cities are too many')
})

test('names that are no names in a program, and labels with anything in them, do no harm', () => {
  const type: OntologyType = {
    name: 'District',
    label: 'Areas "A" & <B>',
    desc: '',
    properties: {
      "it's a name": { type: 'string', label: 'The "name"' },
      'in %': { type: 'number', label: 'Share\\ of {it}', unit: '`$%' },
    },
  }
  const facts = study(type, [
    { "it's a name": 'x', 'in %': 1 },
    { "it's a name": 'y', 'in %': 2 },
  ])
  for (const how of facts.hows)
    for (const sum of SUMS) {
      const { result } = play('en', page(panelFor(facts, { how, sum }, WORDS.en)), undefined, SUBJECTS.city)
      assert.deepEqual(result.diagnostics, [], how)
      assert.ok(/it\\?'s a name/.test(result.source) || how === 'number', how)
    }
})

test('digits are only a time where they look like one', () => {
  const about = (...values: string[]) =>
    study(
      { name: 'T', label: 'T', desc: '', properties: { a: { type: 'string' }, n: { type: 'number' } } },
      values.map((a, n) => ({ a, n })),
    ).times.length
  for (const times of [
    ['00', '23'],
    ['2024', '2025'],
    ['08:15', '9:30'],
    ['12-30', '1-2'],
    ['2024 Q4'],
    ['3月', '12月'],
  ])
    assert.equal(about(...times), 1, times.join())
  for (const others of [['1024', '7788'], ['A1', 'B2'], ['1', '2'], ['3.14159'], ['Monday']])
    assert.equal(about(...others), 0, others.join())
  assert.equal(about('2026-12-30T08:15:00Z', '2026-12-31'), 1)
})
