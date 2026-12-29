import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { createRequire } from 'node:module'
import { beforeEach, test } from 'node:test'
import { setImmediate } from 'node:timers/promises'
import { keepOff, type Off, someOff } from '../src/chart-legend.ts'

// The legend of the library itself, because it says what a press means. Node.js 22 cannot import it.
const { LegendFilter } = createRequire(import.meta.url)('@antv/g2/lib/interaction/legendFilter')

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
