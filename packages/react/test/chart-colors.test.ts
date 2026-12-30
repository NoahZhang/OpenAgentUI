import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { colorByName, colorsFor, paletteOf, rgb, type Worn } from '../src/chart-colors.ts'

// What the library itself makes of a scale. Node.js 22 cannot import it.
const { inferScale } = createRequire(import.meta.url)('@antv/g2/lib/runtime/scale')

/** The colours of the theme by day and by night, as a browser computes them. */
const THEMES = [
  {
    colors: [
      'rgb(30, 129, 240)',
      'rgb(217, 112, 0)',
      'rgb(0, 153, 134)',
      'rgb(158, 85, 0)',
      'rgb(226, 87, 150)',
      'rgb(74, 152, 76)',
      'rgb(159, 60, 181)',
      'rgb(237, 87, 83)',
    ],
    paper: 'rgb(255, 255, 255)',
    ink: 'rgb(10, 10, 10)',
  },
  {
    colors: [
      'rgb(90, 160, 248)',
      'rgb(235, 147, 82)',
      'rgb(79, 177, 160)',
      'rgb(198, 126, 53)',
      'rgb(253, 146, 189)',
      'rgb(133, 187, 133)',
      'rgb(184, 112, 201)',
      'rgb(238, 115, 108)',
    ],
    paper: 'rgb(31, 31, 31)',
    ink: 'rgb(245, 245, 245)',
  },
]

/** How different two colours look: their distance in OKLab, times a hundred. From about ten on, nobody takes one for the other. */
function distance(a: string, b: string): number {
  const [p, q] = [a, b].map((color) => {
    const [r, g, b] = rgb(color).map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4))
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
    return [
      0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
      1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
      0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
    ]
  })
  return 100 * Math.hypot(...p.map((v, i) => v - q[i]))
}

test('up to eight groups have the colours of the theme, then come their pale and their deep ones', () => {
  for (const { colors, paper, ink } of THEMES) {
    const palette = paletteOf(colors, paper, ink)
    assert.deepEqual(palette.slice(0, 8), colors)
    const contrast = (i: number) => distance(palette[i], paper)
    for (const i of colors.keys()) assert.ok(contrast(i + 8) < contrast(i) && contrast(i) < contrast(i + 16), colors[i])
    assert.equal(new Set(palette).size, 24)
    for (const color of palette) assert.match(color, /^rgb\(\d+, \d+, \d+\)$/)
  }
})

test('a pale and a deep colour are not taken for the one they are made of, nor for their neighbours', () => {
  for (const { colors, paper, ink } of THEMES) {
    const palette = paletteOf(colors, paper, ink)
    const least = (pairs: [number, number][]) => Math.min(...pairs.map(([i, j]) => distance(palette[i], palette[j])))
    const eight = [...colors.keys()]
    assert.ok(
      least(
        eight.flatMap((i) => [
          [i, i + 8],
          [i, i + 16],
          [i + 8, i + 16],
        ]),
      ) > 9,
    )
    // In a pie each slice has two neighbours, and the last one stands beside the first.
    for (let n = 9; n <= 24; n++) {
      const ring = Array.from({ length: n }, (_, i): [number, number] => [i, (i + 1) % n])
      assert.ok(least(ring) > 9, `${n} slices: ${least(ring)}`)
    }
    // And all of them can be told from the page.
    for (const color of palette) assert.ok(distance(color, paper) > 9, color)
  }
})

/** A palette whose colours are called by their number. */
const NUMBERS = Array.from({ length: 24 }, (_, i) => String(i))
/** One chart: its names, one letter each, and the colours that they get, one drawing after the other. */
function chart(palette = NUMBERS) {
  const worn: Worn = new Map()
  return { worn, draw: (names: string) => colorsFor([...names], worn, palette).join(' ') }
}

test('a name keeps its colour when others overtake it, leave or join', () => {
  const { draw } = chart()
  assert.equal(draw('ABCD'), '0 1 2 3')
  assert.equal(draw('DBAC'), '3 1 0 2')
  assert.equal(draw('BCD'), '1 2 3')
  assert.equal(draw('BXCD'), '1 0 2 3')
  assert.equal(draw('YBXCD'), '4 1 0 2 3')
})

test('who comes back gets the old colour, unless somebody wears it by then', () => {
  const { draw } = chart()
  draw('ABC')
  draw('B')
  assert.equal(draw('CAB'), '2 0 1')
  // Somebody new takes the colour of A, and keeps it when A is back.
  draw('BC')
  assert.equal(draw('BCX'), '1 2 0')
  assert.equal(draw('ABCX'), '3 1 2 0')
  // Two that were never there together have worn the same. It belongs to the one who wore it last.
  for (const [before, both] of [
    ['A X', '1 0'],
    ['A X A', '0 1'],
  ]) {
    const { draw } = chart()
    for (const names of before.split(' ')) draw(names)
    assert.equal(draw('AX'), both, before)
  }
})

test('another subject begins with the first colour, and so does a name with another number in it', () => {
  const { worn } = chart()
  const draw = (...names: string[]) => colorsFor(names, worn, NUMBERS).join(' ')
  assert.equal(draw('London 62%', 'Paris 30%', 'Rome 8%'), '0 1 2')
  assert.equal(draw('London 63%', 'Paris 29%', 'Rome 8%'), '0 1 2')
  assert.equal(draw('Apples', 'Pears'), '0 1')
  assert.equal(draw('London 64%', 'Paris 28%', 'Rome 8%'), '0 1 2')
})

test('where there are more names than colours, they share them evenly, and no longer than they have to', () => {
  const { draw } = chart(['0', '1', '2'])
  assert.equal(draw('ABCDEFGH'), '0 1 2 0 1 2 0 1')
  assert.equal(draw('HGFEDCBA'), '1 0 2 1 0 2 1 0')
  assert.equal(draw('BEH').split(' ').sort().join(' '), '0 1 2')
  assert.equal(draw('AD').split(' ').sort().join(' '), '0 1') // both had the first one
})

test('a wall that runs for weeks does not collect the names that it has shown', () => {
  const { worn, draw } = chart()
  draw('AB')
  for (let i = 0; i < 5000; i++) colorsFor(['A', `B ${i}`, `C ${i}`], worn, NUMBERS)
  assert.ok(worn.size < 200, `${worn.size} names`)
  assert.equal(worn.get('A'), 0)
  // As many as are there are never too many.
  const many = Array.from({ length: 400 }, (_, i) => `n${i}`)
  const first = colorsFor(many, worn, NUMBERS)
  assert.deepEqual(colorsFor([...many].reverse(), worn, NUMBERS).reverse(), first)
})

test('every kind of chart gives its colours to names, and not to places', () => {
  const kinds: [type: string, row: (name: string) => Record<string, unknown>, also?: string][] = [
    ...['line', 'area', 'column', 'bar', 'scatter', 'radar'].map((type): (typeof kinds)[number] => [
      type,
      (name) => ({ category: 'Monday', group: name }),
    ]),
    ['pie', (name) => ({ category: name })],
    ['funnel', (name) => ({ category: name })],
    ['treemap', (name) => ({ name })],
    ['sankey', (name) => ({ source: name, target: 'World' }), 'World'],
  ]
  for (const [type, row, also] of kinds) {
    const worn: Worn = new Map()
    /** Which colour the library gives to a name, whatever the order in which it finds them. */
    const drawn = (names: string) => {
      const options = {
        scale: { x: { nice: true } },
        children: [{ scale: { y: 1, color: { range: NUMBERS, nice: 1 } } }, { type: 'text' }] as any[],
      }
      colorByName(options, { type, data: [...names, ...names].map(row) }, worn, NUMBERS)
      assert.deepEqual([options.scale, options.children[1]], [{ x: { nice: true } }, { type: 'text' }], type)
      const { y, color } = options.children[0].scale
      assert.deepEqual([y, color.nice], [1, 1])
      const all = [...names, ...(also ? [also] : [])]
      assert.deepEqual(color.domain, all, `${type}: the legend keeps the order of the rows`)
      const { domain, range } = inferScale('color', [[...names].sort()], color, [], {}, {})
      return Object.fromEntries([...names].map((name) => [name, range[domain.indexOf(name)]]))
    }
    const first = drawn('ABCD')
    assert.deepEqual(first, { A: '0', B: '1', C: '2', D: '3' }, type)
    assert.deepEqual(drawn('CDBA'), first, type)
    assert.deepEqual(drawn('DB'), { B: '1', D: '3' }, type)
  }
})

test('a chart in which colours tell nothing apart is left alone', () => {
  const options = { scale: { color: { range: NUMBERS } } }
  colorByName(options, { type: 'column', data: [{ category: 'Monday', value: 1 }] }, new Map(), NUMBERS)
  assert.deepEqual(options, { scale: { color: { range: NUMBERS } } })
})
