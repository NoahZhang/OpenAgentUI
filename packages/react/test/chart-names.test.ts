import assert from 'node:assert/strict'
import { test } from 'node:test'
import { counted, namesBelow } from '../src/chart-names.ts'
import { TO_NAMES } from '../src/chart-room.ts'

/** Chinese letters are as wide as they are high, others about half of that. */
const ruler = (letter: number) => (line: string) =>
  [...line].reduce((sum, c) => sum + letter * (/[\u2e80-\uffef]/.test(c) ? 1 : /[a-z0-9]/i.test(c) ? 0.56 : 0.35), 0)

type Type = 'column' | 'line' | 'area'
/** Where the first name stands, in steps: a column in the chart library is 0.64 of a step wide. */
const BESIDE = { column: 0.68, line: 0.5, area: 0 }

/** The names of a chart, and where each of them ends up. */
function below(names: readonly string[], type: Type, width: number, height: number, letter = 12, numbers = 8) {
  const wide = ruler(letter)
  const [left, right, beside] = [numbers + TO_NAMES, width - 8, BESIDE[type]]
  const found = namesBelow(names, { columns: type === 'column', left, right, beside, width, height }, letter, wide)
  const last = names.length - 1
  const step = (right - left) / (last + 2 * beside || 1)
  const places = found.said.flatMap((said, i) => {
    if (!said) return []
    const lines = said.split('\n')
    const long = Math.max(...lines.map(wide)) * (found.letter / letter)
    const thick = ((lines.length - 1) * 1.25 + 1) * found.letter
    const [w, h] = found.upright ? [thick, long] : [long, thick]
    const at = last > 0 ? left + step * (beside + i) : (left + right) / 2
    const from =
      type === 'area' && last > 0 && i === 0 ? at : type === 'area' && last > 0 && i === last ? at - w : at - w / 2
    return [{ i, from, to: from + w, height: h }]
  })
  const whole = found.said.filter(
    (said, i) => said.replaceAll('\n', '').replace(/\s/g, '') === names[i].replace(/\s/g, ''),
  )
  return { ...found, places, whole: whole.length, step }
}

const DISTRICTS = ['Harbour district', 'Eastern bay', 'Upper valley', 'Western ridge', 'Southern plain', 'Old town']
const MORE = ['Northern hills', 'River island', 'Airport quarter', 'Garden city', 'Market square', 'Lake side']
const COMPANIES = ['China International Economic Cooperation', 'East Cape Marine Engineering', 'Blue Bay Materials']
const WORDS = ['Infrastructure', 'Pharmaceuticals', 'Electronics', 'Telecommunications', 'Agriculture']
const AREAS = ['临港区', '东湾区', '禾丰区', '西岭区', '南坪区', '老城区', '北山区', '江心洲', '空港新区', '花园城']
const FIGURES = ['固定资产投资', '社会消费品零售总额', '工业增加值', '进出口总额', '一般公共预算收入', '城镇登记失业率']
const PHONES = ['iPhone 16 Pro', 'Galaxy S26 Ultra', 'Pixel 10', 'Mate 80 Pro', 'Xiaomi 17', 'OnePlus 15']
const LINES = [2, 10, 1, 4, 7, 13, 3, 9, 6, 11, 8, 5].map((n) => `Line ${n}`)
const list = <T>(n: number, of: (i: number) => T) => Array.from({ length: n }, (_, i) => of(i))
const dates = (n: number) => list(n, (i) => new Date(Date.UTC(2026, 0, 15 + i)).toISOString().slice(0, 10))
const quarters = (n: number) => list(n, (i) => `${2024 + (i >> 2)} Q${(i % 4) + 1}`)

test('a name has the room that is there, also when the chart is low', () => {
  const four = DISTRICTS.slice(0, 4)
  // The library allowed 68 pixels in a chart of 136, and wrote "Harbou…".
  assert.deepEqual(below(four, 'column', 712, 136).said, four)
  assert.deepEqual(below(four, 'column', 712, 136), below(four, 'column', 712, 500))
  const half = below(four, 'column', 346, 136)
  assert.deepEqual(half.said, ['Harbour\ndistrict', 'Eastern\nbay', 'Upper\nvalley', 'Western\nridge'])
  assert.equal(half.letter, 12)
  assert.equal(half.upright, false)
  // Beside short names, a long one may have more than its share.
  const one = ['Port', 'Harbour district', 'Vale', 'West']
  assert.deepEqual(below(one, 'column', 420, 136).said, one)
})

test('more lines come first, then smaller letters, then upright names, and half a name comes last', () => {
  const six = below(DISTRICTS, 'column', 390, 136)
  assert.deepEqual([six.whole, six.letter < 12, six.letter >= 10, six.upright], [6, true, true, false])
  assert.match(six.said[0], /^Harbour\ndistrict$/)
  // On two lines, upright names leave more of the height to the columns.
  const eight = below([...DISTRICTS, ...MORE.slice(0, 2)], 'column', 346, 136)
  assert.deepEqual([eight.whole, eight.upright, eight.letter, eight.said[0]], [8, true, 12, 'Harbour\ndistrict'])
  // A high chart has room for them on one line.
  const high = below([...DISTRICTS, ...MORE], 'column', 346, 300)
  assert.deepEqual(high, { ...high, whole: 12, upright: true, letter: 12, said: [...DISTRICTS, ...MORE] })
  const none = below([...DISTRICTS, ...MORE], 'column', 346, 120)
  assert.ok(
    none.said.every((name) => name.length > 3),
    'every column has a name',
  )
  assert.match(none.said[0], /^Harbour.*…$/)
})

test('for one long name, not all of them have to stand upright', () => {
  const names = [
    'Port',
    'China International Economic and Technical Cooperation',
    'Vale',
    'West',
    'High-Tech zone',
    'Lake',
  ]
  const { said, upright, whole } = below(names, 'column', 400, 136)
  assert.deepEqual([upright, whole], [false, 5])
  assert.match(said[1], /^China\nInternational\nEconomic and\n.*…$/)
  assert.equal(said[4], 'High-Tech zone')
  // Upright there would be a little more of it, but seven others would have to be read from the side.
  const eight = ['Port', COMPANIES[0], 'Vale', 'West', 'Hill', 'Lake', 'Farm', 'Wood']
  assert.equal(below(eight, 'column', 346, 136).upright, false)
})

test('dates and hours stay on one line, and some of them are left out', () => {
  for (const type of ['column', 'line', 'area'] as const)
    for (const height of [136, 240, 500])
      for (const names of [dates(5), dates(31), dates(400), quarters(12), list(24, (i) => `${i}:00`)]) {
        const { said, whole, letter, upright } = below(names, type, 346, height)
        const shown = said.flatMap((name, i) => (name ? [i] : []))
        assert.equal(whole, shown.length, 'none is cut')
        assert.deepEqual([letter > 9.9, upright], [true, false])
        assert.ok(shown.length > 1, `${shown.length} of ${names.length} in the ${type}`)
        assert.equal(new Set(shown.slice(1).map((i, n) => i - shown[n])).size, 1, 'all the same distance apart')
      }
  // In columns, all of them in somewhat smaller letters are better than every second one.
  const months = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ')
  assert.deepEqual(below(months, 'column', 346, 136).said, months)
})

test('names count when they run in order, and only then some may be left out', () => {
  const months = 'January February March April May June July August September October November December'.split(' ')
  const turned = <T>(all: T[], by: number) => [...all.slice(by), ...all.slice(0, by)]
  const week = list(7, (i) => `周${'一二三四五六日'[i]}`)
  for (const names of [
    ...[dates(40), quarters(9), months, turned(months, 9), week, turned(week, 4)],
    list(12, (i) => `Q${(i % 4) + 1} ${2023 + (i >> 2)}`),
    list(24, (i) => `${((i + 11) % 12) + 1} ${i < 12 ? 'AM' : 'PM'}`),
    list(10, (i) => `${(i + 19) % 24}:00`),
    list(8, (i) => `${2026 - i}`),
    list(20, (i) => `${(i + 20) % 31 || 31} ${i < 11 ? 'Dec' : 'Jan'}`),
    '一月 二月 三月 四月 五月 六月 七月 八月 九月 十月 十一月 十二月'.split(' '),
    list(8, (i) => `${2024 + (i >> 2)} 年第${'一二三四'[i % 4]}季度`),
    ['0–6 岁', '7–17 岁', '18–24 岁', '25–44 岁', '45–64 岁', '65 岁以上'],
    list(12, (i) => `Week ${i + 1}`),
  ])
    assert.ok(counted(names), names.join(', '))
  const ranked = ['December', 'July', 'November', 'August', 'March', 'October', 'January', 'June']
  for (const names of [
    DISTRICTS,
    AREAS,
    FIGURES,
    PHONES,
    LINES,
    ranked,
    ['Sun Valley', 'March Street', 'May Garden', 'Old town'],
  ])
    assert.ok(!counted(names), names.join(', '))
  // So every line of a ranking has its name.
  assert.equal(below(LINES, 'column', 346, 136).whole, 12)
  assert.equal(below(PHONES, 'column', 346, 240).whole, 6)
})

test('Chinese breaks between words, and in narrow columns has one letter below the other', () => {
  const wide = below(FIGURES.slice(0, 4), 'column', 346, 136)
  assert.deepEqual(wide.said, ['固定资产\n投资', '社会消费品\n零售总额', '工业增加值', '进出口总额'])
  const narrow = below(AREAS, 'column', 240, 240)
  assert.deepEqual([narrow.said[0], narrow.said[8], narrow.upright], ['临\n港\n区', '空\n港\n新\n区', false])
  // Not "图书 / 馆", while somewhat smaller letters have room.
  const places = ['图书馆', '体育场', '音乐厅', '停车场', '火车站', '电影院']
  const small = below(places, 'column', 280, 136)
  assert.deepEqual([small.said, small.letter < 12], [places, true])
  // "临港 / 区" is only for columns in which three letters have no room, not even in the smallest size.
  const smallest = ruler(10)('临港区') + 6
  for (let width = 200; width < 900; width += 7) {
    const { said, step } = below(AREAS, 'column', width, 240)
    if (said.includes('临港\n区')) assert.ok(step < smallest, `${width}: ${said.join(', ').replaceAll('\n', '/')}`)
  }
})

test('along time there are rather fewer names than upright ones', () => {
  const { said, upright, whole } = below([...DISTRICTS, ...MORE], 'line', 346, 240)
  assert.equal(upright, false)
  assert.ok(whole > 1 && said.filter(Boolean).length === whole, said.join(', '))
  // Where some would be missing, all of them with two cut ones say more.
  const words = below(WORDS.slice(0, 4), 'line', 346, 136)
  assert.equal(words.said.filter(Boolean).length, 4)
  // But the rest of a name has to say something: not "L…".
  for (const names of [LINES.slice(0, 8), [...DISTRICTS, ...MORE], COMPANIES])
    for (let width = 200; width < 800; width += 13)
      for (const name of below(names, 'area', width, 136).said)
        assert.ok(!name || name.replace(/[…\s]/g, '').length >= 4, `${width}: ${name}`)
})

test('no two names touch, and none leaves the picture', () => {
  const kinds = {
    DISTRICTS: [...DISTRICTS, ...MORE],
    COMPANIES,
    WORDS,
    AREAS,
    FIGURES,
    PHONES,
    LINES,
    dates: dates(60),
    quarters: quarters(12),
  }
  const mixed = ['Port', COMPANIES[0], 'Vale', '高新区', FIGURES[1], 'Lake', PHONES[1], '2026-01-15', 'R&D', 'Dock']
  for (const [kind, all] of Object.entries({ ...kinds, mixed }))
    for (const type of ['column', 'line', 'area'] as const)
      for (const letter of [12, 14.6, 28])
        for (const n of [1, 2, 3, 5, 8, 12, 60].filter((n) => n <= all.length))
          for (let width = 90; width < 2000; width = width * 1.35 + 7)
            for (const height of [90, 136, 240, 420]) {
              const names = all.slice(0, n)
              const k = letter / 12
              const { places, said, upright, letter: size } = below(names, type, width * k, height * k, letter, 30 * k)
              const where = `${kind}, ${n} in a ${type} of ${Math.round(width * k)}x${Math.round(height * k)}: ${said.join(' | ').replaceAll('\n', '/')}`
              assert.ok(places.length, `${where}: no name at all`)
              assert.ok(size >= letter * 0.8 && size <= letter, where)
              places.forEach(({ from, to, height: tall }, i) => {
                assert.ok(from > -1 && to < width * k + 1, `${where}: beyond the edge`)
                assert.ok(i === 0 || from - places[i - 1].to > (upright ? 0.15 : 0.4) * size, `${where}: too close`)
                assert.ok(tall <= Math.max(height * k * 0.5, letter * 1.4) + 1, `${where}: too high`)
              })
              if (type === 'column' && !counted(names) && !upright)
                assert.equal(places.length, n, `${where}: one is missing`)
            }
})

test('there is an answer for a chart without names, and for one without room', () => {
  for (const type of ['column', 'line', 'area'] as const) {
    assert.deepEqual(below([], type, 346, 136).said, [])
    assert.equal(below([''], type, 346, 136).said.length, 1)
    for (const width of [0, 20, 40]) assert.equal(below(DISTRICTS, type, width, 10).said.length, 6)
  }
})
