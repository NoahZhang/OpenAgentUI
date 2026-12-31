import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { UiStore } from '@openagentui/core'
import { cityCatalog } from '../../../examples/city/shared/catalog.ts'
import { sampleCity } from '../../../examples/city/shared/sample/data.ts'
import { play, walk } from '../../../examples/city/test/play.ts'
import { FLIGHTS } from '../flights/kind.ts'
import { type Limits, limited } from '../shared/limits.ts'
import type { Subject } from '../shared/subject.ts'
import { SUBJECTS } from '../subjects.ts'

const numbers = (store: UiStore) =>
  [...walk(store)]
    .filter(({ type }) => type === 'Stat')
    .map(({ props: { $meta, ...props } }) => props as Record<string, unknown>)
const catalogOf = (subject: Subject, language: string) =>
  cityCatalog((subject.sample ?? sampleCity)(language).ontology, language, subject)

for (const [name, subject] of Object.entries<Subject>(SUBJECTS))
  test(`${name}: a limit can be set for the key numbers of every prepared picture, and taken away again`, () => {
    let [set, all] = [0, 0]
    for (const language of ['en', 'zh-CN']) {
      const catalog = catalogOf(subject, language)
      const examples = subject.examples(language)
      for (const { id, base, answer } of examples) {
        const before = play(language, answer, examples.find((e) => e.id === base)?.answer, subject)
        const { source } = before.result
        const stats = numbers(before.store)
        const labels = stats.map((stat) => String(stat.label))
        stats.forEach((_, at) => {
          all++
          const change = (source: string, limits: Limits) => limited(source, catalog, labels, at, limits)
          const next = change(source, { below: 5, above: 12.5 })
          if (next === undefined) return
          set++
          const where = `${language} ${id}: ${labels[at]}`
          const after = play(language, next, undefined, subject)
          assert.deepEqual(after.problems(), before.problems(), where)
          assert.deepEqual(
            numbers(after.store),
            stats.map((stat, i) => (i === at ? { ...stat, warnBelow: 5, warnAbove: 12.5 } : stat)),
            where,
          )
          assert.equal(change(next, { below: -3 }), change(source, { below: -3 }), `${where}: other ones instead`)
          assert.equal(change(next, {}), source, `${where}: none any more`)
        })
      }
    }
    assert.ok(set / all > 0.8, `${set} of ${all}`)
  })

const catalog = catalogOf(FLIGHTS, 'en')
const setIn = (source: string, labels: string[], at: number, limits: Limits = { below: 80 }) =>
  limited(source, catalog, labels, at, limits)

test('it is written where nothing else of the text changes', () => {
  assert.equal(
    setIn('<Top>\n  <Stat\n    label="On time"\n    value={84}\n  />\n</Top>\n', ['On time'], 0),
    '<Top>\n  <Stat\n    label="On time"\n    value={84} warnBelow={80}\n  />\n</Top>\n',
  )
  assert.equal(
    setIn('<Stat label="a" value={1}></Stat>\n', ['a'], 0),
    '<Stat label="a" value={1} warnBelow={80}></Stat>\n',
  )
  assert.equal(
    setIn('<Stat warnBelow={limit} label="a" warnAbove="9" value={1} />\n', ['a'], 0, { above: 0 }),
    '<Stat label="a" value={1} warnAbove={0} />\n',
  )
})

test('it finds the number that is meant, or says that it cannot', () => {
  const at = (source: string, labels: string[], i: number) => {
    const next = setIn(source, labels, i)
    return next && /<Stat label=([^ ]+)[^>]* warnBelow=\{80\}/.exec(next)?.[1]
  }
  const named = '<Stat label={`To ${place}`} value={1} />\n\n<Stat label="On time" value={2} />\n'
  assert.equal(at(named, ['To Rome', 'On time'], 0), '{`To', 'by its order, as its name is worked out')
  assert.equal(at(named, ['To Rome', 'On time'], 1), '"On')

  const either = `{busy ? <Stat label="Late" value={1} /> : <Stat label={'Early'} value={2} />}\n\n${named}`
  assert.equal(at(either, ['Early', 'To Rome', 'On time'], 0), "{'Early'}", 'one of several that may be there')
  assert.equal(at(either, ['Early', 'To Rome', 'On time'], 2), '"On')
  assert.equal(at(either, ['Early', 'To Rome', 'On time'], 1), undefined)

  const twice = '<Stat label="On-time" value={1} />\n\n<Stat label="On-time" value={2} />\n'
  assert.match(setIn(twice, ['On-time', 'On-time'], 1)!, /value=\{2\} warnBelow/)
  const many = '{places.map(p => <Stat key={p.name} label="On-time" value={p.onTime} />)}\n'
  assert.equal(setIn(many, ['On-time', 'On-time'], 1), undefined, 'it would be a limit for all of them')
})
