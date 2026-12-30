import assert from 'node:assert/strict'
import { test } from 'node:test'
import { asFields, cornersIn, nameLines, openAround, wayAround } from '../src/chart-around.ts'
import { drawn, radarOf } from './draw.ts'

/** The corners of a line, and the first one again, the way the engine hands them over. */
const around = (corners: number) => [...Array.from({ length: corners }, (_, i) => i), 0].map((i) => [10 * i, i])
/** Which corners a line has, such as 'x.xx' for all but the second one. */
const has = (corners: string) => [...corners].map((c) => c === 'x')
const wayOf = (corners: string) => wayAround(around(corners.length), has(corners), 2)

test('a line around a radar is open where its group has no number', () => {
  assert.equal(wayOf('xxxx'), 'M0,0L10,1L20,2L30,3Z')
  assert.equal(wayOf('xx'), 'M0,0L10,1Z')
  assert.equal(wayOf('x.xx'), 'M20,2L30,3L0,0')
  // It closes at the first corner. That one is no end, unless it is the one that is missing.
  assert.equal(wayOf('.xxx'), 'M10,1L20,2L30,3')
  assert.equal(wayOf('xxx.'), 'M0,0L10,1L20,2')
  assert.equal(wayOf('x..xxx'), 'M30,3L40,4L50,5L0,0')
  assert.equal(wayOf('x.xx.x'), 'M20,2L30,3M50,5L0,0')
})

test('a corner without a neighbour is a dot', () => {
  const pen = 2.5
  const way = wayAround(around(4), has('x.x.'), pen)
  const rings = [...way.matchAll(/M([-\d.]+),([-\d.]+)a([\d.]+),\3 0 1 0 ([\d.]+),0a\3,\3 0 1 0 -\4,0Z/g)].map(
    (ring) => {
      const [x, y, r, across] = ring.slice(1).map(Number)
      assert.equal(across, 2 * r)
      return { at: `${x + r} ${y}`, from: r - pen / 2, to: r + pen / 2 }
    },
  )
  assert.equal(rings.length, 4)
  assert.ok(!way.includes('L'), 'and there is no line')
  for (const at of ['20 2', '0 0']) {
    const [inner, outer] = rings.filter((ring) => ring.at === at).sort((a, b) => a.to - b.to)
    // There is no hole in it, and it is as large as the dots in other charts.
    assert.ok(inner.from <= 0 && outer.from <= inner.to, at)
    assert.equal(outer.to, 3.5)
  }
  // One that is alone in its group, or in the whole picture.
  assert.match(wayOf('..x'), /^M18\.2,2a1\.8,1\.8 /)
  assert.match(wayOf('x'), /^M-1\.8,0a1\.8,1\.8 /)
  // Beside a line, which begins after the last gap.
  assert.match(wayOf('xx.x.'), /^M28\.2,3a.*ZM0,0L10,1$/)
})

test('the engine has a number for every corner, and the line only goes to those of the data', () => {
  const position = ['#Taste', '#Price', '#Speed', '#Room']
  const mark: any = { encode: { position, color: 'group' }, style: { lineWidth: 2.5, lineCap: 'round' } }
  const data = ['Bay Taste', 'Bay Speed', 'Bay Room', 'River Price', 'River Speed'].map((d) => {
    const [group, name] = d.split(' ')
    return { group, name, value: 7 }
  })
  openAround({ children: [mark] }, data)
  const line = { '#Taste': 7, '#Price': 7, '#Speed': 7, '#Room': 7 }
  assert.deepEqual(mark.style.has({ ...line, group: 'Bay' }), has('x.xx'))
  assert.deepEqual(mark.style.has({ ...line, group: 'River' }), has('.xx.'))
  const single: any = { encode: { position: ['#Taste'], color: 'group' } }
  openAround({ children: [single] }, [{ name: 'Taste', value: 7 }])
  assert.deepEqual(single.style.has({ '#Taste': 7, group: '' }), [true])
  // The engine asks for the looks of every line first. What it draws is a path that has them.
  const document = { createElement: (kind: string, { style }: any) => ({ kind, ...style }) }
  const draw = mark.style.shape({ ...mark.style, has: has('x.xx') }, { document })
  assert.deepEqual(draw(around(4), { color: 'red' }), {
    kind: 'path',
    lineWidth: 2.5,
    lineCap: 'round',
    stroke: 'red',
    d: 'M20,2L30,3L0,0',
  })
})

test('a radar has all corners and lines, whatever they are called', async () => {
  const size = { width: 400, height: 300 }
  /** Where the lines go, when the library draws it. */
  const linesOf = async (corners: string[], groups: (string | undefined)[]) => {
    const rows = groups.flatMap((group, j) => corners.map((name, i) => ({ name, group, value: 9 - i + 2 * j })))
    const options: any = radarOf(asFields(rows), size)
    nameLines(options)
    const [mark] = options.children
    assert.deepEqual(cornersIn(mark), corners)
    assert.deepEqual(
      mark.data.map((line: any) => line.group),
      groups.map((group) => group ?? ''),
    )
    const [lines] = await drawn(options, 'element')
    assert.equal(lines.length, groups.length)
    return lines.map(({ shape }) => shape.__data__.points)
  }
  const usual = await linesOf(['Taste', 'Price', 'Speed'], ['Bay', 'River'])
  // What the library calls the lines, what every object has, formulas, a number, which would come first, our sign, and nothing.
  for (const name of ['group', 'constructor', '__proto__', '{1 + 1}', '{name}', '7', '#', '']) {
    assert.deepEqual(await linesOf(['Taste', name, 'Speed'], ['Bay', 'River']), usual, `a corner called "${name}"`)
    assert.deepEqual(await linesOf(['Taste', 'Price', 'Speed'], ['Bay', name]), usual, `a line called "${name}"`)
  }
  // A line that is the only one has no name.
  const alone = await linesOf(['Taste', 'Price', 'Speed'], [undefined])
  assert.deepEqual(await linesOf(['Taste', 'group', 'Speed'], [undefined]), alone)
})
