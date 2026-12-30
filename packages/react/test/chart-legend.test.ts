import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { beforeEach, test } from 'node:test'
import { setImmediate } from 'node:timers/promises'
import { keepOff, legendAbove, legendOfRing, type Off, someOff } from '../src/chart-legend.ts'
import { legendGoes } from '../src/chart-note-places.ts'
import { legendRows, ringRoom } from '../src/chart-room.ts'
import { drawn, ruler } from './draw.ts'

// The legend of the library itself, because it says what a press means. Node.js 22 cannot import it.
const require = createRequire(import.meta.url)
const { LegendFilter } = require('@antv/g2/lib/interaction/legendFilter')

const legend = { color: { position: 'top' } }
/** Lines with these names, one letter each. */
const linesOf = (names: string): any => ({
  legend,
  data: [...names, ...names].map((name, i) => ({ name, value: i })),
  encode: { x: 'time', y: 'value', color: 'name' },
})

/** The square or the name in an item of the legend. */
function part() {
  const style: Record<string, string> = { fill: 'black' }
  return { style, setAttribute: (name: string, value: string) => (style[name] = value) }
}

/** One drawing of the chart. The library makes a new one each time, and its legend knows nothing of the one before. */
function draw(names: string, off: Off) {
  const chart = new EventEmitter()
  const options = linesOf(names)
  keepOff(chart, options, off)
  let on = [...names]
  const presses: ((e: object) => void)[] = []
  const items = on.map((_, index) => {
    const [marker, label] = [part(), part()]
    return {
      __data__: { index },
      label,
      getElementsByClassName: (name: string) =>
        name.endsWith('-marker') ? [marker] : name.endsWith('-label') ? [label] : [],
      addEventListener: (type: string, heard: (e: object) => void) => type === 'click' && (presses[index] = heard),
    }
  })
  const scales = [{ name: 'color', domain: on }]
  const root = {
    className: 'legend-category',
    attributes: { ...options.legend.color, scales },
    parentNode: { __data__: { scales } },
    getElementsByClassName: () => items,
  }
  const context = {
    container: { getElementsByClassName: (name: string) => (name === root.className ? [root] : []) },
    view: { scale: { color: { getOptions: () => scales[0] } } },
    setState(_: unknown, change: (options: object) => any) {
      const [{ transform }] = change({ marks: [{ type: 'line', scale: { color: {} }, data: [{}] }] }).marks
      on = [...transform[0].color.value]
    },
    update: async () => {},
  }
  LegendFilter()(context, [context], chart)
  return {
    /** What is seen, without any press. */
    on: on.join(''),
    press: async (name: string) => {
      presses[names.indexOf(name)]({ nativeEvent: {} })
      await setImmediate()
    },
    grey: () => [...names].filter((_, i) => items[i].label.style.fill !== 'black').join(''),
  }
}

let off: Off
beforeEach(() => {
  off = { names: new Set() }
})

test('what somebody switches off in the legend stays off in the next drawing', async () => {
  const first = draw('abc', off)
  assert.equal(first.on, 'abc')
  await first.press('b')
  const second = draw('abc', off)
  await setImmediate()
  assert.deepEqual([second.on, second.grey()], ['ac', 'b'])
  // It can go on from there.
  await second.press('a')
  assert.equal(draw('abc', off).on, 'c')
  await second.press('b')
  assert.equal(draw('abc', off).on, 'bc')
  await second.press('a')
  assert.equal(draw('abc', off).on, 'abc')
})

test('what is not in the data for a while stays as it was', async () => {
  await draw('abc', off).press('b')
  const without = draw('ac', off)
  assert.equal(without.on, 'ac')
  await without.press('c')
  assert.equal(draw('abcd', off).on, 'ad')
  // Then all that are there are on again, but not the other one.
  await without.press('c')
  assert.equal(draw('abcd', off).on, 'acd')
})

test('a chart is only empty if somebody has switched off all that it shows', async () => {
  await draw('ab', off).press('a')
  const alone = draw('a', off)
  assert.equal(alone.on, 'a')
  assert.equal(draw('ab', off).on, 'b')
  await alone.press('a')
  assert.equal(draw('a', off).on, '')
  // Something new is seen. That does not bring back the other one.
  assert.equal(draw('ac', off).on, 'c')
  assert.equal(draw('a', off).on, '')
  await alone.press('a')
  assert.equal(draw('a', off).on, 'a')
})

test('a legend may belong to the chart, to a mark in it, or to both', () => {
  off.names.add('b')
  const { data, encode } = linesOf('abc')
  const note = { type: () => {}, data: [{ name: 'c', value: 1 }], encode: { x: 'time', y: 'value' } }
  for (const options of [
    { legend, children: [{ data, encode }, note] },
    { children: [{ legend, data, encode }, note] },
    { legend, children: [{ legend, data, encode }] },
  ] as any[]) {
    keepOff(new EventEmitter(), options, off)
    for (const part of [options, ...options.children])
      if (part.legend) assert.deepEqual(part.legend.color, { position: 'top', defaultSelect: ['a', 'c'] })
  }
  assert.deepEqual(legend, { color: { position: 'top' } })
})

test('nothing moves while something is off, because it would end where it was with all of them', () => {
  const moving = (names: string) => ({ ...linesOf(names), animate: { enter: { type: 'fadeIn' } } })
  const [all, some] = [moving('abc'), moving('abc')]
  keepOff(new EventEmitter(), all, off)
  assert.deepEqual(all, moving('abc'))
  off.names.add('b')
  keepOff(new EventEmitter(), some, off)
  assert.equal(some.animate, false)
})

test('a chart without a legend, or without names, is as it was', () => {
  off.names.add('a')
  const chart = new EventEmitter()
  for (const options of [
    { ...linesOf('ab'), legend: false },
    { legend, data: [{ value: 1 }], encode: { y: 'value' } },
    { legend, encode: { color: 'name' } },
  ]) {
    const before = structuredClone(options)
    keepOff(chart, options, off)
    assert.deepEqual(options, before)
  }
  assert.deepEqual(chart.eventNames(), [])
})

test('some of these are off', () => {
  off.names.add('b')
  assert.deepEqual([someOff('abc', off), someOff('ac', off), someOff([], off)], [true, false, false])
})

/** What the theme of the library has for letters of a usual size. */
const THEME = {
  itemMarkerSize: 10,
  itemLabelLineHeight: 16,
  itemLabelLetterSpacing: 0.1,
  rowPadding: 8,
  colPadding: 22,
  navButtonSize: 9,
  navPageNumFontSize: 11,
  navControllerPadding: 4,
  navControllerSpacing: 14,
}

/** How much larger marks and distances are next to large letters. */
const scaleOf = (letter: number) => Math.max(1, letter / 13)
const lineOf = (letter: number) => Math.round(letter * 1.3)

/** The library lays out a chart with a legend. Where are the names on all of its pages, and the arrows? */
async function legendIn(letter: number, { legend: color, ...mark }: any, options: any) {
  const k = scaleOf(letter)
  // As our theme does it for large letters. The arrows are not among the things that a theme can change.
  const large = { itemMarkerSize: 10 * k, colPadding: 22 * k, itemLabelLineHeight: lineOf(letter) }
  const own = { itemSpacing: [8, 0, 0], itemLabelFontSize: letter, itemLabelFontFamily: 'Figtree' }
  const theme = { legendCategory: { ...THEME, ...own, ...(k > 1 && large) } }
  const [items, [back], [number], [on], [plot], numbers] = await drawn(
    { ...options, margin: 0, theme, children: [{ ...mark, legend: { color } }] },
    'g2-legend-item',
    'g2-legend-prev-btn',
    'g2-legend-page-info',
    'g2-legend-next-btn',
    'plot',
    'axis-label-item',
  )
  const names = items.map(({ shape, ...at }) => {
    const { page, row, x, width } = shape.__layout__ as { page: number; row: number; x: number; width: number }
    const text: string = shape.getElementsByClassName('legend-category-item-label')[0].style.text
    return { ...at, page, row, x, text, ends: x + width }
  })
  const left = Math.min(...names.map((name) => name.left))
  return {
    names,
    left,
    right: left + Math.max(...names.map(({ ends }) => ends)),
    rows: new Set(names.filter(({ page }) => page === 0).map(({ row }) => row)).size,
    pages: Math.max(...names.map(({ page }) => page)) + 1,
    arrows: back && {
      left: Math.min(back.left, number.left),
      right: Math.max(on.right, number.right),
      top: Math.min(back.top, number.top),
      bottom: Math.max(on.bottom, number.bottom),
      between: Math.max(number.left - back.right, number.top - back.bottom),
      size: on.bottom - on.top,
      letters: number.shape.style.fontSize as number,
      font: number.shape.style.fontFamily as string,
      says: number.shape.style.text as string,
    },
    plot,
    numbers,
  }
}

const look = (letter: number) => ({ fontSize: letter, fontFamily: 'Figtree' })
const HEIGHT = 400

/** Lines with their names above them. */
async function above(names: string[], width: number, letter = 12, more: object = {}, axis = false, height = HEIGHT) {
  const data = names.flatMap((name, i) => ['a', 'b'].map((time) => ({ time, name, value: i })))
  const { color, rows } = legendAbove(names, width, look(letter), ruler(letter))
  const encode = { x: 'time', y: 'value', color: 'name' }
  const words = axis && { labelFontSize: letter, labelFontFamily: 'Figtree', title: false }
  const line = { type: 'line', data, encode, axis: { x: words, y: words }, legend: { ...color, ...more } }
  const legend = await legendIn(letter, line, { width, height })
  assert.equal(legend.rows, rows, 'as many rows as we say')
  return legend
}

/** A ring with its names below it or beside it. */
async function ring(names: string[], width: number, height: number, letter = 12) {
  const { free, legend } = ringRoom(names, { width, height }, letter, ruler(letter), true)
  const said = new Map(names.map((name, i) => [name, `${legend!.names[i]} 88.8%`]))
  const slices = {
    type: 'interval',
    data: names.map((name) => ({ name, value: 1 })),
    encode: { y: 'value', color: 'name' },
    transform: [{ type: 'stackY' }],
    coordinate: { type: 'theta' },
    legend: legendOfRing(legend!, said, { width, height }, look(letter)),
  }
  const { top: paddingTop, right: paddingRight, bottom: paddingBottom, left: paddingLeft } = free
  const room = { width, height, paddingTop, paddingRight, paddingBottom, paddingLeft }
  return { ...(await legendIn(letter, slices, room)), beside: legend!.position === 'right', free, size: legend!.size }
}

type Legend = Awaited<ReturnType<typeof legendIn>>

/** Names and arrows are inside of the picture, and none is on the other. */
function clear(
  { names, left, right, arrows, pages }: Legend,
  [width, height]: number[],
  letter: number,
  where: string,
) {
  assert.ok(left >= -0.01 && right <= width, `${where}: the names go from ${left} to ${right}`)
  for (const [i, name] of names.entries()) {
    assert.ok(name.top >= -0.01 && name.bottom <= height, `${where}: "${name.text}" ends at ${name.bottom}`)
    const next = names[i + 1]
    if (next?.page === name.page && next.row === name.row)
      assert.ok(next.left > name.right + 5, `${where}: "${name.text}" touches "${next.text}"`)
  }
  assert.equal(arrows !== undefined, pages > 1, where)
  if (!arrows) return
  assert.equal(arrows.says, `1/${pages}`, where)
  const away = arrows.left - right
  assert.ok(Math.abs(away - 9.5 * scaleOf(letter)) < 1, `${where}: the arrows are ${away} away from the names`)
  assert.ok(arrows.right <= width, `${where}: the arrows end at ${arrows.right}`)
  assert.ok(arrows.top >= 0 && arrows.bottom <= height, `${where}: from ${arrows.top} to ${arrows.bottom}`)
}

const lines = (count: number) => Array.from({ length: count }, (_, i) => `第${i + 1}号线`)
/** Of very different lengths, in no order. */
const uneven = (count: number) =>
  Array.from({ length: count }, (_, i) =>
    i % 3
      ? `经济技术合作开发区营业部服务中心`.slice(0, [2, 9, 4, 14, 3, 6, 11][(i * 5) % 7]) + i
      : `Northern Terminal Company`.slice(0, [6, 25, 13, 8][i % 4]) + i,
  )
const THREE = ['Johnson & Johnson', 'Procter & Gamble', 'SAP']

test('names and arrows of a legend have their room, whatever the size of the letters', async () => {
  for (const letter of [12, 24, 40])
    for (const width of [260, 400, 700])
      for (const names of [THREE, lines(6), lines(30), lines(120), uneven(9), uneven(40)]) {
        const wide = Math.round((width * letter) / 12)
        const where = `${names[0]} and ${names.length - 1} more, ${width}, letters of ${letter}`
        const legend = await above(names, wide, letter)
        clear(legend, [wide, HEIGHT], letter, where)
        assert.equal(legend.rows, legend.pages > 1 ? 3 : Math.min(3, legend.rows), where)
        // No row stays empty above the plot.
        const free = legend.plot.top - Math.max(...legend.names.map(({ bottom }) => bottom))
        assert.ok(Math.abs(free - 12 * scaleOf(letter)) < 0.01, `${where}: ${free} are free below the names`)
        // A radar tells the library how high its legend is.
        const known = { size: legend.rows * letter * 1.9, crossPadding: 0 }
        const radar = await above(names, wide, letter, known)
        assert.deepEqual([radar.pages, radar.right], [legend.pages, legend.right], where)
      }
})

test('a legend has other pages only when there is no room for all names', async () => {
  // Three names on two rows. The library took the first row for the widest one, and then the second was too long for it.
  const three = await above(THREE, 280)
  assert.deepEqual([three.pages, three.rows], [1, 2])
  // Two names of 140 pixels, with 22 between them.
  const four = ['上海第一分公司营业部', '北京第二分公司营业部', '广州第三分公司营业部', '深圳第四分公司营业部']
  const [two, one] = [await above(four, 301), await above(four, 303)]
  assert.deepEqual([two.pages, one.pages, one.rows, one.plot.top], [2, 1, 2, 2 * 24 - 8 + 12])
  // The same with larger letters: two names of 290 pixels, with 44 between them.
  const large = await above(four, 626, 26)
  assert.deepEqual([large.pages, large.rows, large.plot.top], [1, 2, 2 * 42 - 8 + 24])
})

test('the highest number along an axis stands clear of the legend, whatever the size of the letters', async () => {
  for (const letter of [10, 12, 13, 21, 28, 56])
    for (const count of [3, 8, 60]) {
      const { names, numbers } = await above(lines(count), 30 * letter, letter, {}, true, 20 * letter)
      const highest = Math.min(...numbers.map(({ top }) => top))
      const free = highest - Math.max(...names.map(({ bottom }) => bottom))
      assert.ok(free > letter / 4, `${count} names, letters of ${letter}: ${free} are free above the number`)
    }
})

test('a legend takes as much from the notes in the plot as we count', async () => {
  for (const letter of [12, 28, 56])
    for (const count of [3, 8, 60]) {
      const [names, width] = [lines(count), 30 * letter]
      const { rows } = legendRows(names, width, letter, ruler(letter))
      const goes = (height: number) => legendGoes([1, 8], rows, { x: 2 * width, height, long: false }, letter)
      // Just high enough for eight notes below the legend, with letters one step smaller.
      let height = 40 * letter
      while (height > 0 && !goes(height - 1)) height--
      const { plot } = await above(names, width, letter, {}, true, height)
      const there = plot.bottom - plot.top - Math.max(8, letter / 2) // the air above everything
      const needed = 8 * 1.1 * 0.92 * letter
      assert.ok(Math.abs(there - needed) < 3, `${count} names, letters of ${letter}: ${there} instead of ${needed}`)
    }
})

test('the arrows and the number of the page grow with the letters', async () => {
  const sizes = []
  for (const letter of [10, 12, 13, 26, 39]) {
    const { size, letters, between, font } = (await above(lines(60), 30 * letter, letter)).arrows!
    sizes.push([size, letters, between].map((size) => Math.round(size * 10) / 10))
    assert.equal(font, 'Figtree') // that is how the number was measured
  }
  const usual = [9, 11, 4]
  assert.deepEqual(sizes, [usual, usual, usual, [18, 22, 8], [27, 33, 12]])
})

test('a name that is longer than its chart says so, and leaves the arrows their room', async () => {
  const long = uneven(12).map((name) => `${name} of a company with a very long name`)
  for (const [letter, width] of [
    [12, 260],
    [24, 420],
  ]) {
    const legend = await above(long, width, letter)
    clear(legend, [width, HEIGHT], letter, `letters of ${letter}`)
    assert.ok(legend.names.every(({ text }) => text.endsWith('…') && text.length > 5))
    assert.ok(legend.pages > 1)
  }
  assert.ok((await above(uneven(12), 600)).names.every(({ text }) => !text.endsWith('…')))
})

test('the names of a pie and their arrows have their room, below the ring and beside it', async () => {
  const places = new Set<string>()
  for (const letter of [12, 24, 40])
    for (const [width, height] of [
      [200, 300],
      [235, 300], // two names beside each other, but only if there were no arrows
      [260, 240],
      [300, 136],
      [460, 136],
      [700, 384],
    ])
      for (const count of [5, 20, 60]) {
        const [w, h] = [width, height].map((size) => Math.round((size * letter) / 12))
        const where = `${count} names, ${width}x${height}, letters of ${letter}`
        const { beside, free, size, ...legend } = await ring(lines(count), w, h, letter)
        clear(legend, [w, h], letter, where)
        places.add([beside ? 'beside' : 'below', legend.arrows && `arrows, ${letter}`].filter(Boolean).join(', '))
        const ends = legend.arrows?.right ?? legend.right
        if (beside) {
          assert.ok(legend.left - (w - free.right) > 23, `${where}: the names begin at ${legend.left}`)
          const taken = ends - legend.left
          assert.ok(size - 55 < taken && taken <= size, `${where}: names and arrows take ${taken} of ${size}`)
          const columns = Math.max(
            ...legend.names.map(({ row }) => legend.names.filter((n) => n.row === row && !n.page).length),
          )
          assert.equal(new Set(legend.names.map(({ x }) => Math.round(x))).size, columns, `${where}: names in columns`)
          // As many rows as there is room for.
          if (legend.arrows) assert.equal(legend.rows, Math.floor((h + 8) / (lineOf(letter) + 8)), where)
        } else {
          // They are in the middle together. The library takes the number for a little wider than it is, or narrower.
          const [before, after] = [legend.left, w - ends]
          assert.ok(
            Math.abs(before - after) < letter / 2,
            `${where}: ${before} are free before them, ${after} after them`,
          )
        }
      }
  const both = ['below', 'beside'].flatMap((place) => [
    place,
    ...[12, 24, 40].map((letter) => `${place}, arrows, ${letter}`),
  ])
  assert.deepEqual([...places].sort(), both.sort())
})

test('the theme of the library still has the sizes that ours are made for', () => {
  const theme = readFileSync(require.resolve('@antv/gpt-vis/dist/esm/theme/g2.js'), 'utf8')
  for (const [name, size] of Object.entries(THEME)) assert.match(theme, new RegExp(`\\b${name}: ${size}\\b`))
  assert.match(theme, /\bitemSpacing: \[8, 0, 0\]/)
})
