import assert from 'node:assert/strict'
import { test } from 'node:test'
import { funnelRoom, LINE, legendRows, radarRoom, ringRoom, type Stage, TO_SLICE, tileName } from '../src/chart-room.ts'

type Words = { text: string; left: number; right: number; top: number; bottom: number }

/** Chinese letters are as wide as they are high, others about half of that, and a 1 is narrow. */
const ruler = (letter: number) => (line: string) =>
  [...line].reduce((sum, c) => sum + letter * (/[\u2e80-\uffef]/.test(c) ? 1 : /[a-z02-9]/i.test(c) ? 0.56 : 0.35), 0)

const over = (a: Words, b: Words) =>
  Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1

function apart(words: Words[], box: { width: number; height: number }, where: string) {
  for (const w of words) {
    assert.ok(w.left >= -1 && w.right <= box.width + 1, `${where}: "${w.text}" runs out at the side`)
    assert.ok(w.top >= -1 && w.bottom <= box.height + 1, `${where}: "${w.text}" runs out at the top or the bottom`)
  }
  words.forEach((a, i) => {
    for (const b of words.slice(i + 1)) assert.ok(!over(a, b), `${where}: "${a.text}" on "${b.text}"`)
  })
}

const SHORT = ['味道', '价格', '速度', '环境', '服务', '品种', '位置', '停车']
const LONG = ['固定资产投资增速', '社会消费品零售总额', '工业增加值', '进出口总额', '一般公共预算收入']
const ENGLISH = ['Fixed asset investment', 'Retail sales of goods', 'Output', 'Imports and exports', 'Public revenue']

/** Where the names of a radar end up: the top one centred, the lowest hanging, the others beginning or ending at their corner. */
function namesOf(
  names: string[],
  legend: { width: number; height: number },
  width: number,
  height: number,
  letter = 12,
) {
  const wide = ruler(letter)
  const room = radarRoom(names, legend, { width, height }, letter, wide)
  assert.ok(Math.abs(room.top + 2 * room.radius + room.bottom - height) < 1e-6)
  assert.ok(Math.abs(2 * (room.side + room.radius) - width) < 1e-6)
  const words = room.names.map((text, i): Words => {
    const turn = (2 * Math.PI * i) / names.length - Math.PI / 2
    const x = width / 2 + (room.radius + room.gaps[i]) * Math.cos(turn)
    const y = room.top + room.radius + (room.radius + room.gaps[i]) * Math.sin(turn)
    const w = Math.max(...text.split('\n').map(wide))
    const h = text.split('\n').length * letter * LINE
    const left = Math.abs(Math.cos(turn)) < 0.01 ? x - w / 2 : Math.cos(turn) > 0 ? x : x - w
    const top = i > 0 && Math.abs(Math.cos(turn)) < 0.01 ? y : y - h / 2
    return { text, left, right: left + w, top, bottom: top + h }
  })
  return { ...room, words }
}

test('a name in a legend goes to the next row when it has no room beside the others', () => {
  const wide = (line: string) => 6 * line.length
  const rows = (names: string[], width: number, letter = 12) => legendRows(names, width, letter, wide)
  // The marker and the air beside it are 20, and between two names are 22.
  assert.deepEqual(rows(['Rome', 'Oslo'], 200), [44 + 22 + 44])
  assert.deepEqual([rows(['Rome', 'Oslo'], 110).length, rows(['Rome', 'Oslo'], 109)], [1, [44, 44]])
  assert.deepEqual(rows(['Rome', 'Oslo', 'Lima'], 120), [110, 44])
  // One that is too long for any row has one of its own.
  assert.deepEqual(rows(['A very long name', 'Rome'], 60), [116, 44])
  assert.deepEqual(rows([], 200), [0])
  // With larger letters, markers and gaps grow too.
  assert.deepEqual(rows(['Rome', 'Oslo'], 200, 26), [30 + 24 + 44 + 30 + 24])
})

/** Where the names of a pie go, after checking that every one has room there, whatever its share is. */
function pie(names: string[], width: number, height: number, letter = 12) {
  const wide = ruler(letter)
  const { around, legend } = ringRoom(names, { width, height }, letter, wide)
  const where = `${names[0]} and ${names.length - 1} more, ${width}x${height}, letters of ${letter}`
  const longest = (name: string) => Math.max(...['0%', '7.1%', '88.8%', '100%'].map((s) => wide(`${name} ${s}`)))
  if (around) {
    const { side, above, line } = around
    const way = TO_SLICE.reduce((a, b) => a + b)
    assert.ok(above >= letter * LINE, `${where}: a name at the top or the bottom runs out`)
    for (const name of names) assert.ok(way + longest(name) <= side, `${where}: "${name}" runs out at the side`)
    assert.ok(line >= letter * 1.2 && (names.length - 1) * line <= height - above, `${where}: one name on the other`)
    return { ring: Math.min(width - 2 * side, height - 2 * above), names }
  }
  const marker = 10 * Math.max(1, letter / 13) + 8
  let [rows, at] = [1, 0]
  legend.items.forEach((item, i) => {
    const name = legend.names[i]
    assert.ok(marker + longest(name) + name.length / 10 <= item, `${where}: "${name}" is wider than its room`)
    const next = at ? at + legend.between + item : item
    if (at && next > width) rows++
    at = next > width ? item : next
    assert.ok(at <= width, `${where}: "${name}" runs out at the side`)
  })
  const shown = (legend.height + 8) / (Math.round(letter * LINE) + 8)
  return { ring: Math.min(width, height - 16 - legend.height), names: legend.names, rows, shown }
}

test('every name of a pie has room beside the ring or below it, whatever the shares are', () => {
  for (const letter of [12, 21])
    for (const width of [220, 260, 300, 340, 400, 520, 760])
      for (const height of [136, 240, 384])
        for (const names of [SHORT.slice(0, 2), SHORT.slice(0, 5), SHORT, LONG, ENGLISH, ['Only one']]) {
          const k = letter / 12
          const { ring, rows, shown } = pie(names, width * k, height * k, letter)
          const where = `${names[0]} and ${names.length - 1} more, ${width}x${height}`
          assert.ok(ring >= 0.4 * Math.min(width, height) * k, `${where}: a ring of ${ring}`)
          // Only a low card has names on a second page.
          if (rows && height > 136) assert.equal(shown, rows, where)
        }
})

test('names stand around a ring, unless a legend leaves it much more room', () => {
  const five = SHORT.slice(0, 5)
  const place = (names: string[], width: number, height: number, letter?: number) => {
    const { rows, ring } = pie(names, width, height, letter)
    return `${rows ? `${rows} rows below` : 'around'} ${Math.round(ring)}`
  }
  assert.deepEqual(
    [280, 300, 340].map((width) => place(five, width, 240)),
    ['2 rows below 184', 'around 146', 'around 186'],
  )
  assert.deepEqual([place(five, 340, 384), place(five, 400, 384)], ['2 rows below 328', 'around 246'])
  // In a low card, a legend would take more than the names at the sides, unless it is a single row.
  assert.deepEqual([place(five, 220, 136), place(LONG, 330, 136)], ['around 66', '3 rows below 56'])
  assert.equal(place(SHORT.slice(0, 2), 700, 136, 24), '1 rows below 88')
  // All but one of the names may come to stand on the same side. Eight have room there, but not with large letters.
  assert.equal(place(SHORT, 300, 136), 'around 92')
  assert.match(place(SHORT, 700, 200, 24), /below/)
})

test('all names of a pie are there at once, closer to each other if need be', () => {
  const legend = (names: string[], width: number, height: number, letter = 12) =>
    ringRoom(names, { width, height }, letter, ruler(letter)).legend
  // Three rows are usual. A fourth and a fifth come before a second page, but not in a low card.
  const rows = (width: number, height: number) => (legend(ENGLISH, width, height).height + 8) / 24
  assert.deepEqual([rows(420, 240), rows(300, 240), rows(260, 240), rows(260, 136)], [3, 4, 5, 3])
  const apart = [260, 300].map((width) => legend(SHORT.slice(0, 5), width, 240).between)
  assert.deepEqual([...apart, legend(SHORT.slice(0, 5), 650, 520, 26).between], [11, 22, 44])
})

test('a name in the legend of a pie that is too long gives way to its share', () => {
  const [long, short] = pie(['Passengers who changed planes at least twice', 'All others'], 240, 240).names
  assert.deepEqual([long, short], ['Passengers who changed plan…', 'All others'])
  // The arrows to the next page need some of the width too.
  assert.ok(pie(ENGLISH, 220, 136).names[0].length < ENGLISH[0].length)
  assert.equal(pie(ENGLISH, 220, 240).names[0], ENGLISH[0])
})

test('the names around a radar are whole, inside of the box and clear of the legend', () => {
  for (const letter of [12, 21])
    for (const width of [220, 330, 520, 1100])
      for (const height of [132, 236, 380])
        for (const legend of [
          { width: 0, height: 0 },
          { width: 131, height: 23 },
        ])
          for (const names of [SHORT.slice(0, 3), SHORT.slice(0, 5), SHORT, LONG, ENGLISH]) {
            const k = letter / 12
            const size = { width: width * k, height: height * k }
            const key = { width: legend.width * k, height: legend.height * k }
            const where = `${names[0]} and ${names.length - 1} more, ${size.width}x${size.height}`
            const { words } = namesOf(names, key, size.width, size.height, letter)
            apart(words, size, where)
            for (const w of words)
              assert.ok(w.left >= key.width || w.top >= key.height - 1, `${where}: "${w.text}" in the legend`)
            // Only in a box as narrow as eighteen letters is there no room for ten of them at both sides.
            if (width > 220)
              assert.deepEqual(
                words.map((w) => w.text.replace(/\s/g, '')),
                names.map((n) => n.replace(/ /g, '')),
              )
          }
})

test('a radar in a low box is as large as the box lets it be', () => {
  const legend = { width: 131, height: 23 }
  const low = namesOf(SHORT.slice(0, 5), legend, 326, 132)
  assert.ok(low.radius > 50, `${low.radius}`)
  // Two names of that length do not leave the legend its place. Rather a smaller radar than one name on the other.
  assert.ok(low.radius > namesOf(LONG, legend, 326, 132).radius)
  // Nothing at the bottom of a triangle but two corners: its circle ends below the box.
  const triangle = namesOf(SHORT.slice(0, 3), legend, 326, 132)
  assert.ok(triangle.bottom < 0 && triangle.radius > low.radius)
})

test('only a long name goes on two lines, and then at a space', () => {
  const names = (list: string[], width: number) => namesOf(list, { width: 0, height: 0 }, width, 236).names
  assert.deepEqual(names(SHORT.slice(0, 5), 150), SHORT.slice(0, 5))
  assert.deepEqual(names(LONG, 330).slice(0, 3), ['固定资产投资增速', '社会消费品\n零售总额', '工业增加值'])
  assert.equal(names(ENGLISH, 330)[1], 'Retail sales\nof goods')
  assert.match(names(LONG, 180)[1], /^社.+…\n零售总额$/)
})

const FOUR: [string, number][] = [
  ['进店', 820],
  ['看菜单', 610],
  ['下单', 430],
  ['办会员', 90],
]
const SEVEN: [string, number][] = [
  ['Visited', 820],
  ['Read the menu', 610],
  ['Ordered', 430],
  ['Paid', 390],
  ['Reviewed', 160],
  ['Joined', 90],
  ['Told a friend', 12],
]

/** The words of a funnel, after checking that those in a stage are really in it. */
function funnel(
  data: [string, number][],
  width: number,
  height: number,
  letter = 12,
  says = ['转化率：', '整体转化率：'],
) {
  const wide = ruler(letter)
  const grows = data[0][1] < data.at(-1)![1]
  const stages = data.map(([name, value], i): Stage => {
    const from = data[grows ? i : i - 1]
    const to = data[grows ? i + 1 : i]
    return {
      name,
      value,
      number: `${value}`,
      rate: from && to ? `${says[0]}${((to[1] / from[1]) * 100).toFixed(1)}%` : '',
    }
  })
  const room = funnelRoom(stages, `${says[1]}11.0%`, { width, height }, letter, wide)
  const plot = width - room.left - room.right
  const most = Math.max(...data.map((d) => d[1]))
  const tall = height / data.length
  const words = data.flatMap(([, value], i): Words[] => {
    const next = data[i + 1]?.[1] ?? value
    const half = (at: number) => (((value + (next - value) * at) / most) * plot) / 2
    const middle = room.left + plot / 2
    const edge = Math.max(half(0), half(1))
    const place = (text: string, x: number, y: number, side: number): Words => {
      const w = Math.max(...text.split('\n').map(wide))
      const left = side < 0 ? x - w : side > 0 ? x : x - w / 2
      return { text, left, right: left + w, top: y, bottom: y + text.split('\n').length * letter * LINE }
    }
    const said = room.said[i]
    const h = said.split('\n').length * letter * LINE
    const y = tall * i + (tall - h) / 2
    const name = room.inside[i] ? place(said, middle, y, 0) : place(said, middle - edge - room.gap, y, -1)
    if (room.inside[i] && said) {
      const share = Math.min(0.5, h / tall / 2)
      assert.ok(
        name.right - middle <= Math.min(half(0.5 - share), half(0.5 + share)),
        `"${said}" runs out of its stage`,
      )
    }
    const line = letter * LINE
    const beside = middle + edge + room.gap
    const rate = place(room.rates[i], beside, grows ? tall * (i + 1) - line : tall * i, 1)
    const last = i === (grows ? 0 : data.length - 1)
    const overall = place(last ? room.overall : '', beside, grows ? tall * i : tall * (i + 1) - line, 1)
    return [name, rate, overall].filter((w) => w.text)
  })
  return { ...room, plot, words }
}

test('the words of a funnel stand in their stage or beside it, never on top of each other', () => {
  const grown = [...FOUR].reverse()
  const same = FOUR.map(([name]): [string, number] => [name, 500])
  const empty = FOUR.map(([name, value], i): [string, number] => [name, i === 3 ? 0 : value])
  const uneven: [string, number][] = [
    ['一', 300],
    ['二', 700],
    ['三', 200],
  ]
  for (const letter of [12, 21])
    for (const width of [326, 516, 1096])
      for (const height of [132, 236, 380])
        for (const data of [FOUR, SEVEN, grown, same, empty, uneven, FOUR.slice(0, 2), FOUR.slice(0, 1)]) {
          const k = letter / 12
          const { words, plot } = funnel(data, width * k, height * k, letter)
          apart(words, { width: width * k, height: height * k }, `${data.length} stages, ${width}x${height}`)
          assert.ok(plot >= (width * k) / 2, `${data.length} stages, ${width}x${height}: a thin funnel`)
        }
})

test('where words would leave a thin funnel, the rates are only numbers', () => {
  assert.deepEqual(funnel(FOUR, 516, 132).rates, ['', '转化率：74.4%', '转化率：70.5%', '转化率：20.9%'])
  assert.equal(funnel(FOUR, 516, 132).overall, '整体转化率：11.0%')
  const english = funnel(SEVEN.slice(0, 4), 280, 132, 12, ['Conversion Rate: ', 'Overall conversion: '])
  assert.deepEqual(english.rates, ['', '74.4%', '70.5%', '90.7%'])
  // A second number without words would be a riddle.
  assert.equal(funnel(FOUR, 216, 236, 12, ['Conversion Rate: ', 'Overall conversion: ']).overall, '')
  // Large letters in a narrow box. A tooltip says the rates as well, so whole names are worth more.
  const narrow = funnel(FOUR, 214, 200, 18)
  apart(narrow.words, { width: 214, height: 200 }, 'a narrow box')
  assert.deepEqual(narrow.said, ['进店 820', '看菜单 610', '下单 430', '办会员 90'])
  assert.deepEqual(narrow.rates, ['', '', '', ''])
})

test('a stage says its name on as many lines as it is high, and many low ones take turns', () => {
  assert.deepEqual(funnel(FOUR, 326, 236).said, ['进店\n820', '看菜单\n610', '下单\n430', '办会员\n90'])
  assert.deepEqual(funnel(FOUR, 326, 132).said, ['进店 820', '看菜单 610', '下单 430', '办会员 90'])
  const many = Array.from({ length: 18 }, (_, i): [string, number] => [`第${i}步`, 1000 - i * 50])
  const low = funnel(many, 326, 132)
  assert.deepEqual(low.said.slice(0, 5), ['第0步 1000', '', '第2步 900', '', '第4步 800'])
  assert.ok(!low.inside.includes(true), 'letters across stripes that are lower than they are')
  assert.deepEqual(funnel(many, 326, 380).said.slice(0, 2), ['第0步 1000', '第1步 950'])
})

/** The name on a tile, and that it stays inside of it. */
function onTile(name: string, width: number, height: number, letter = 12) {
  const wide = ruler(letter)
  const { said, letter: size } = tileName(name, { width, height }, letter, wide)
  const lines = said.split('\n')
  const where = `"${said}" for ${name} in ${width}x${height}`
  if (said) {
    assert.ok((Math.max(...lines.map(wide)) * size) / letter <= width, `${where} is too wide`)
    assert.ok(size * (1 + (lines.length - 1) * LINE) <= height, `${where} is too high`)
  }
  assert.ok(size <= letter && (size >= 10 || size === letter), `${where} in letters of ${size}`)
  const whole = said.replace(/\s/g, '') === name.replace(/\s/g, '')
  assert.ok(whole || !said || said.endsWith('…'), `${where} hides that there is more`)
  return { said, size, whole }
}

test('a name on a tile has the letters of the page, and several lines where one is too long', () => {
  assert.deepEqual(onTile('装备制造', 120, 80), { said: '装备制造', size: 12, whole: true })
  assert.deepEqual(onTile('装备制造', 240, 160, 28), { said: '装备制造', size: 28, whole: true })
  assert.equal(onTile('文化旅游', 40, 50).said, '文化\n旅游')
  assert.equal(onTile('East Cape Marine', 80, 100).said, 'East Cape\nMarine')
  // Lines end between words, also in Chinese, and are about as long as each other.
  assert.equal(onTile('国际经济技术合作有限公司', 118, 200).said, '国际经济技术\n合作有限公司')
  assert.equal(onTile('中央厨房连锁餐饮集团', 90, 200).said, '中央厨房连锁\n餐饮集团')
  assert.equal(onTile('High-Tech Start-up Service Centre', 100, 90).said, 'High-Tech\nStart-up\nService Centre')
  assert.equal(onTile('东岬海工（集团）有限公司', 90, 90).said, '东岬海工\n（集团）\n有限公司')
})

test('smaller letters come before half a name, but never very small ones', () => {
  // Cut off, all of these would be 片区2.
  for (const name of ['片区23', '片区26', '片区27', '片区28'])
    assert.deepEqual(onTile(name, 28, 60), { said: name.replace('区', '区\n'), size: 11, whole: true })
  // The same goes for a word that has a hyphen.
  assert.deepEqual(onTile('High-Tech', 52, 60), { said: 'High-Tech', size: 10, whole: true })
  // Two letters below each other are harder to read than two small ones on a line.
  assert.deepEqual(onTile('农业', 25, 40), { said: '农业', size: 10, whole: true })
  // Large letters have further to go.
  assert.deepEqual(onTile('生物医药', 74, 38, 21), { said: '生物医药', size: 15.75, whole: true })
  // Where not even a word has room, Chinese stands upright.
  assert.equal(onTile('新材料', 18, 60).said, '新\n材\n料')
})

test('what remains of a long name says that there is more, or nothing', () => {
  assert.equal(onTile('纺织服装', 33, 15).said, '纺织…')
  assert.equal(onTile('North Bay Electronics', 42, 60).said, 'North\nBay\nElectr…')
  // A high tile may be too narrow for that, and still have room for whole words.
  assert.equal(onTile('East Cape Marine Engineering', 30, 57).said, 'East\nCape\nMari…')
  assert.equal(onTile('中央厨房连锁餐饮集团', 30, 57).said, '中央\n厨房\n连锁\n餐饮…')
  assert.equal(onTile('Textiles', 26, 40).said, '')
  assert.equal(onTile('环保', 25, 8).said, '')
  assert.equal(onTile('', 100, 100).said, '')
  assert.equal(onTile('  Port \n and  logistics ', 200, 100).said, 'Port and logistics')
})

test('names stay inside of tiles of every size', () => {
  const names = [...LONG, ...ENGLISH, ...SHORT, '片区23', 'R&D', '東京 (Tokyo)', 'Supercalifragilisticexpialidocious']
  for (const letter of [9, 12, 14, 28])
    for (const name of names)
      for (let width = 2; width < 400; width = width * 1.3 + 1)
        for (let height = 2; height < 300; height = height * 1.4 + 1) {
          const { whole } = onTile(name, width, height, letter)
          // As before, when all of them had ten pixels, unless they touched the edge.
          if (ruler(10)(name) <= width - 3 && height >= 12 && letter <= 12)
            assert.ok(whole, `${name} in ${width}x${height}`)
        }
})
