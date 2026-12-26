import assert from 'node:assert/strict'
import { test } from 'node:test'
import { areYears, dayOf, digitsOf, firstDayOfWeek, formatIn, isYear } from '../src/format.ts'

test('numbers follow their size unless digits are given, in the way of the language', () => {
  const zh = formatIn('zh-CN')
  assert.deepEqual(
    [0, 7, 0.256, 12.345, 123.456, 1234.56, -9876].map((n) => zh.number(n)),
    ['0', '7', '0.26', '12.35', '123.5', '1,235', '-9,876'],
  )
  assert.deepEqual(
    [0, 1, 3].map((digits) => zh.number(2.5, digits)),
    ['3', '2.5', '2.500'],
  )
  assert.equal(formatIn('de').number(1234.5, 2), '1.234,50')
  assert.deepEqual(
    [null, undefined, '', Number.NaN, 'n/a', '12.5'].map((v) => zh.number(v)),
    ['—', '—', '—', '—', 'n/a', '12.5'],
  )
  assert.deepEqual(
    [zh.unit(12, '%'), zh.unit(12, '杯'), zh.unit(-4.8, '$', 2), zh.unit(null, '杯')],
    ['12%', '12 杯', '-$4.80', '—'],
  )
})

test('a small number does not become nothing, but what a computer leaves over does', () => {
  const zh = formatIn('zh-CN')
  assert.deepEqual(
    [0.004, 0.0012, 0.00042, 0.0256, 0.05, 0.0999, -0.004, 0.000001].map((n) => zh.number(n)),
    ['0.004', '0.0012', '0.00042', '0.026', '0.05', '0.1', '-0.004', '0.000001'],
  )
  assert.deepEqual(
    [0.1 + 0.2 - 0.3, 0.3 - 0.2 - 0.1, -0.0000001, -0].map((n) => zh.number(n)),
    ['0', '0', '0', '0'],
  )
  assert.equal(zh.compact(0.004), '0.004')
  assert.deepEqual([zh.unit(0.004, '%'), zh.unit(-0.0042, '$')], ['0.004%', '-$0.0042'])
})

test('digits that are given count, as far as there are any', () => {
  const zh = formatIn('zh-CN')
  assert.deepEqual(
    [0.004, -0.004, -0.006].map((n) => zh.number(n, 2)),
    ['0.00', '0.00', '-0.01'],
  )
  assert.equal(zh.number(0.5, null as never), '0.5')
  // An interface can ask for more than a formatter is able to do, and should still be drawn.
  assert.deepEqual([zh.number(1 / 3, 12), zh.number(1 / 3, -1)], ['0.33333333', '0'])
})

test('numbers beside each other can have the same digits, but none more than its size asks for', () => {
  const f = formatIn('en')
  const alike = (...list: number[]) => list.map((v) => f.compact(v, Math.max(...list.map(digitsOf))))
  assert.deepEqual(alike(5, 5.1, 4.95, 0, -3), ['5.00', '5.10', '4.95', '0.00', '-3.00'])
  assert.deepEqual(alike(5, 5.1, 0.1 + 0.2), ['5.0', '5.1', '0.3'])
  assert.deepEqual(alike(5, 12, 1200), ['5', '12', '1,200'])
  assert.deepEqual(alike(0.5, 120, 1234.5, 23456), ['0.5', '120.0', '1,235', '23.5K'])
  assert.deepEqual([digitsOf(0.004), digitsOf(1e-9), digitsOf(Number.NaN)], [3, 0, 0])
})

test('years are told from amounts', () => {
  assert.equal(areYears([2018, 2020, 2022]), true)
  assert.equal(areYears([1900, null, undefined, 2099]), true)
  for (const others of [[], [null], [2018, 2020.5], [1899, 2018], [2018, 2100], [2018, '2020'], [2018, Number.NaN]])
    assert.equal(areYears(others), false, String(others))
  assert.deepEqual(
    ['年', 'year', '人', 'km', '千年', 'years'].map((unit) => areYears([2018, 2020], unit)),
    [true, true, false, false, false, false],
  )
  // A single number says too little about itself.
  for (const label of ['成立年份', 'Year', 'Founding year']) assert.equal(isYear(1998, label), true, label)
  for (const label of [
    '新增企业',
    '每年',
    'Visitors',
    'Visitors per year',
    'Last year',
    'New this year',
    'Years',
    undefined,
  ])
    assert.equal(isYear(1998, label), false, label)
  assert.deepEqual(
    [isYear(1998, '建成', '年'), isYear(1998, '建成年份', '人'), isYear(98, '建成年份')],
    [true, false, false],
  )
})

test('numbers along an axis are short, but none of them is rounded', () => {
  const zh = formatIn('zh-CN')
  const en = formatIn('en')
  assert.deepEqual(en.ticks([0, 1000, 2000, 3000]), ['0', '1,000', '2,000', '3,000'])
  assert.deepEqual(zh.ticks([0, 5000, 10_000, 15_000]), ['0', '5,000', '1万', '1.5万'])
  assert.deepEqual(en.ticks([0, 5000, 10_000, 15_000]), ['0', '5,000', '10K', '15K'])
  // An axis that does not begin at zero: in short, some of these would be the same.
  assert.deepEqual(zh.ticks([36_500, 36_550, 36_600]), ['36,500', '36,550', '36,600'])
  assert.deepEqual(en.ticks([36_500, 36_550, 36_600]), ['36,500', '36,550', '36,600'])
  assert.deepEqual(en.ticks([1000, 1000.5, 1001]), ['1,000', '1,000.5', '1,001'])
  assert.deepEqual(en.ticks([0, 0.001, 0.002]), ['0', '0.001', '0.002'])
  // In full these would be longer than with one more digit.
  assert.deepEqual(en.ticks([0, 750_000, 1_000_000, 1_250_000]), ['0', '750K', '1M', '1.25M'])
  assert.deepEqual(zh.ticks([1_231_000_000, 1_232_000_000]), ['12.31亿', '12.32亿'])
  // What computers make of 0.1 + 0.2.
  assert.deepEqual(en.ticks([0.1, 0.2, 0.1 + 0.2, 0.7000000000000001]), ['0.1', '0.2', '0.3', '0.7'])
  assert.deepEqual(en.ticks([-1500, 0, 1500]), ['-1,500', '0', '1,500'])
  assert.deepEqual(en.ticks([36_512]), ['36,512'])
  // Names stay names, also the ones that look like numbers.
  assert.deepEqual(en.ticks(['2024', '1 月', null]), ['2024', '1 月', ''])
  assert.deepEqual(en.ticks([]), [])
})

test('times are the same as the built-in ones, around midnight too', () => {
  for (const language of ['zh-CN', 'en', 'en-GB', 'de', 'ar'])
    for (const [h, m, s] of [
      [0, 0, 0],
      [0, 5, 9],
      [12, 0, 0],
      [23, 59, 59],
    ]) {
      const at = new Date(2026, 9, 28, h, m, s)
      assert.equal(formatIn(language).time(at.getTime()), at.toLocaleTimeString(language, { hour12: false }))
    }
  // Not every number is a time. That is no reason for a component to break.
  assert.deepEqual(
    [undefined, 0, Number.NaN, Number.POSITIVE_INFINITY].map((t) => formatIn('en').time(t)),
    ['—', '—', '—', '—'],
  )
})

test('a day is read out of a date, and nothing else is one', () => {
  for (const text of ['2026-12-25', '2026-12-25T08:00:00Z', '2026-12-25 08:00']) assert.equal(dayOf(text), '2026-12-25')
  assert.equal(dayOf('2028-02-29'), '2028-02-29')
  for (const text of [
    '2026-02-29',
    '2026-13-01',
    '2026-1-5',
    '2026-12-255',
    '12/25/2026',
    'today',
    '',
    null,
    undefined,
    5,
  ])
    assert.equal(dayOf(text), undefined, String(text))
})

test('a week begins where people expect it to', () => {
  assert.equal(firstDayOfWeek('en-US'), 0)
  assert.equal(firstDayOfWeek('zh-CN'), 1)
  assert.equal(firstDayOfWeek('de'), 1)
})
