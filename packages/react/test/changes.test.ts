import assert from 'node:assert/strict'
import { test } from 'node:test'
import { beyond, difference, newsAmong, placesOf } from '../src/changes.ts'

const rolls = (before: string, now: string) =>
  placesOf(before, now)
    .map(({ was, is }) => (was === is ? is : `[${was}>${is}]`))
    .join('')

test('only the places of a number that are different roll over, counted from its end', () => {
  assert.equal(rolls('2,828', '2,831'), '2,8[2>3][8>1]')
  assert.equal(rolls('998', '1,002'), '[>1][>,][9>0][9>0][8>2]')
  assert.equal(rolls('1,002', '998'), '[1>][,>][0>9][0>9][2>8]')
  assert.equal(rolls('84.1', '84.1'), '84.1')
})

test('by how much it is another one is counted as people read it', () => {
  assert.equal(difference(79.6, 80.4, 0), 0, 'both read as 80')
  assert.equal(difference(79.4, 80.4, 0), 1)
  assert.equal(difference(0.1, 0.3), 0.2, 'and not 0.19999999999999998')
  assert.equal(difference(12, 9), -3)
})

test('a number is beyond its limits as it is written', () => {
  assert.equal(beyond(79.6, { digits: 0, below: 80 }), undefined, 'that reads as 80')
  assert.equal(beyond(79.4, { digits: 0, below: 80 }), 'below')
  assert.equal(beyond(80, { below: 80, above: 80 }), undefined, 'the limit itself is still fine')
  assert.equal(beyond(16, { below: 5, above: 15 }), 'above')
  assert.equal(beyond(-3, { below: 0 }), 'below')
  assert.equal(beyond(0, {}), undefined)
  for (const nothing of [undefined, null, '12', Number.NaN]) assert.equal(beyond(nothing, { below: 80 }), undefined)
})

test('in a list, entries are news when they were not there or mean something else, not when time goes by', () => {
  const list = [
    { title: 'Fog', note: '12 minutes', tag: 'open', tone: 'warn' },
    { title: 'Ice', note: '20 minutes', tag: 'open', tone: 'warn' },
  ]
  const news = (now: typeof list) => [...newsAmong(list, now)].map(([i, what]) => `${now[i].title} ${what}`)
  assert.deepEqual(news(list.map((entry) => ({ ...entry, note: '1.5 minutes' }))), [])
  assert.deepEqual(news(list.toReversed()), [])
  assert.deepEqual(news([{ ...list[0], title: 'Storm' }, ...list]), ['Storm new'])
  assert.deepEqual(news([list[0], { ...list[1], tag: 'over', tone: 'good' }]), ['Ice changed'])
  assert.deepEqual(news([]), [])
  // The same happens again, or somewhere else.
  const twice = [list[0], { ...list[0], tag: 'over', tone: 'good' }]
  assert.deepEqual([...newsAmong(twice, twice)], [])
  assert.deepEqual([...newsAmong(twice, [{ ...list[0], note: 'Rome, 3 minutes' }, ...twice]).keys()], [0])
  assert.equal(newsAmong([null], [null]).size, 0, 'a model writes what it wants')
})
