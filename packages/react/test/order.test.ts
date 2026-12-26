import assert from 'node:assert/strict'
import test from 'node:test'
import { isMeasured, nextOrder, numbersOf, sorted } from '../src/order.ts'

const by = (rows: Record<string, unknown>[], key: string, down: boolean, language = 'zh-CN') =>
  sorted(rows, { key, down }, language).map((r) => r[key])
const of = (...values: unknown[]) => values.map((v) => ({ v }))

test('numbers and amounts sort by size, words by the rules of the language', () => {
  assert.deepEqual(by(of(3, 12, 7), 'v', true), [12, 7, 3])
  assert.deepEqual(by(of('5.8%', '12%', '-3%', '5.12%'), 'v', false), ['-3%', '5.12%', '5.8%', '12%'])
  assert.deepEqual(by(of('¥3,200', '¥900', '¥12,000', '-¥80'), 'v', true), ['¥12,000', '¥3,200', '¥900', '-¥80'])
  assert.deepEqual(by(of('−2 km', '1.5 km', '−10 km'), 'v', false), ['−10 km', '−2 km', '1.5 km'])
  assert.deepEqual(by(of('第10片区', '第2片区', '第1片区'), 'v', false), ['第1片区', '第2片区', '第10片区'])
  assert.deepEqual(by(of('Shop 10', 'Shop 9', 'annex'), 'v', false, 'en'), ['annex', 'Shop 9', 'Shop 10'])
  assert.deepEqual(by(of('2026-01-09', '2025-12-31', '2026-01-10'), 'v', true), [
    '2026-01-10',
    '2026-01-09',
    '2025-12-31',
  ])
  // By their sound, not by their number in Unicode.
  assert.deepEqual(by(of('张江', '北站', '东湾'), 'v', false), ['北站', '东湾', '张江'])
})

test('what is empty comes last either way, and what is equal keeps its order', () => {
  for (const down of [true, false]) {
    assert.deepEqual(by(of(null, 2, '', 1, undefined), 'v', down).slice(0, 2), down ? [2, 1] : [1, 2])
    assert.deepEqual(by(of(null, '北', 'a'), 'v', down).at(-1), null)
  }
  const rows = [
    { id: 1, v: 5 },
    { id: 2, v: 5 },
    { id: 3, v: 9 },
  ]
  assert.deepEqual(
    sorted(rows, { key: 'v', down: true }, 'en').map((r) => r.id),
    [3, 1, 2],
  )
  assert.deepEqual(rows[0], { id: 1, v: 5 }, 'the data itself stays as it is')
})

test('amounts are only compared when they have the same unit', () => {
  assert.deepEqual(numbersOf([1, '2 km', null]), [1, 2, undefined])
  assert.equal(numbersOf(['1 km', '900 m']), undefined)
  assert.equal(numbersOf(['¥5', '$4']), undefined)
  assert.equal(numbersOf(['2026-12-25']), undefined)
  assert.equal(numbersOf(['about ten']), undefined)
  assert.equal(numbersOf([['a']]), undefined)
})

test('amounts line up like numbers, names and codes with digits do not', () => {
  for (const values of [
    [1, null, 2],
    ['5.8%', '12%'],
    ['¥3,200', ''],
    ['1.2万元', '3万元'],
    ['3,200', '95'],
    ['12 km/h', '9 km/h'],
    ['US$ 40', 'US$ 7'],
  ])
    assert.equal(isMeasured(values), true, values.join())
  for (const values of [
    ['第10片区', '第2片区'],
    ['8 号线', '2 号线'],
    ['600519', '000001'],
    ['1 km', '900 m'],
    ['北站', '1%'],
  ])
    assert.equal(isMeasured(values), false, values.join())
})

test('pressing a title three times is back where it began', () => {
  const numbers = [1, 2]
  const first = nextOrder(undefined, 'v', numbers)
  assert.deepEqual(first, { key: 'v', down: true })
  const second = nextOrder(first, 'v', numbers)
  assert.deepEqual(second, { key: 'v', down: false })
  assert.equal(nextOrder(second, 'v', numbers), undefined)
  // Words begin with the first, and another column begins anew.
  assert.deepEqual(nextOrder(second, 'name', ['a', 'b']), { key: 'name', down: false })
})
