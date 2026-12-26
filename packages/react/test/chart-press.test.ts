import assert from 'node:assert/strict'
import { test } from 'node:test'
import { boxInPlace, boxOnColumns, type Drawn, type Picture, pressedRow } from '../src/chart-press.ts'

/** Pictures the way the engine builds them: a view with a plot, which holds shapes and letters, and with what stands beside it. */
const node = (className: string, parentNode: Drawn | null, more: Partial<Drawn> = {}): Drawn => ({
  className,
  parentNode,
  ...more,
})
const MIDDLE = [100, 50]
const view = node('view', null, { __data__: { coordinate: { getCenter: () => MIDDLE } } })
const plot = node('plot', view, { getPosition: () => [30, 10, 0] })
const inPlot = (className: string, more: Partial<Drawn>) => node(className, node('main-layer', plot), more)
const shape = (markType: string, data: unknown) => inPlot('element', { markType, __data__: { data } })
const beside = (scale: string) => node('component', view, { __data__: { scales: [{ name: scale }] } })
/** A word of an axis lies in a group of its own, which knows what it says. */
const axisWord = (scale: string, label: string) =>
  node('axis-label-item g2-axis-label-item', node('axis-label', beside(scale), { __data__: { label } }))

const press = (target: Drawn | null, picture: Partial<Picture> = {}, x = 0, y = 0) =>
  pressedRow({ target, offsetX: x, offsetY: y }, { data: [], shapes: [], ...picture })

test('letters mean the same row as the shape under them', () => {
  const datum = { category: '手冲', value: 28, $row: 2 }
  assert.equal(press(shape('interval', datum)), 2)
  assert.equal(press(node('text', inPlot('label', { attributes: { datum } }))), 2)
  // The first row is a row as well.
  assert.equal(press(node('text', inPlot('label', { attributes: { datum: { ...datum, $row: 0 } } }))), 0)
})

const box = (left: number, top: number, right: number, bottom: number) => ({ min: [left, top], max: [right, bottom] })
/** Words that let the mouse through. With a note comes a line to its point, which is not part of its paper. */
const word = (datum: unknown, paper: ReturnType<typeof box>, whole = paper, pointerEvents = 'none') =>
  inPlot('label', {
    attributes: { datum, pointerEvents },
    getBounds: () => whole,
    getElementById: (id) => (id === 'background' ? { getBounds: () => paper } : null),
  })

test('a note means its row, whatever lies below it', () => {
  const [first, second] = [0, 1].map(($row) => ({ category: `${$row}`, value: 9, $row }))
  const letters = [word(first, box(40, 20, 60, 30)), word(second, box(50, 25, 90, 40), box(50, 25, 90, 80))]
  const below = shape('interval', { category: '5', $row: 5 })
  assert.equal(press(below, { letters }, 45, 22), 0)
  assert.equal(press(plot, { letters }, 45, 22), 0, 'nothing below it')
  assert.equal(press(below, { letters }, 55, 28), 1, 'the last one lies on top')
  assert.equal(press(below, { letters }, 70, 60), 5, 'on its line')
  for (const [x, y] of [
    [39, 22],
    [91, 30],
    [45, 19],
    [70, 41],
  ])
    assert.equal(press(below, { letters }, x, y), 5, 'just beside it')
  // Neighbours in a chart with lines are nearer, but the note is what was hit.
  const picture = lines()
  const last = word(picture.data[4], box(40, 20, 60, 30))
  assert.equal(press(plot, { ...picture, letters: [last] }, 50, 25), 4)
  assert.equal(press(plot, { ...picture, letters: [last] }, 50, 31), 0)
})

test('the note of a mean has no row, so what is below it counts', () => {
  const mean = word({ value: 23.5 }, box(40, 20, 60, 30))
  const number = word({ category: '手冲', value: 0, $row: 0 }, box(45, 22, 55, 28))
  const below = shape('interval', { category: '美式', $row: 1 })
  assert.equal(press(below, { letters: [mean] }, 50, 25), 1)
  assert.equal(press(below, { letters: [number, mean] }, 50, 25), 0)
  assert.equal(press(plot, { ...lines(), letters: [mean] }, 50, 25), 0)
})

test('a word that was left out catches no press', () => {
  const below = shape('interval', { category: '拿铁', $row: 0 })
  const [first, second] = [1, 2].map(($row) => word({ category: `${$row}`, $row }, box(40, 20, 60, 30)))
  assert.equal(press(below, { letters: [first, second] }, 50, 25), 2)
  Object.assign(second.attributes ?? {}, { visibility: 'hidden' })
  assert.equal(press(below, { letters: [first, second] }, 50, 25), 1)
  assert.equal(press(below, { letters: [second] }, 50, 25), 0)
})

test('words that the engine sees itself are left to it', () => {
  const hidden = word({ category: '美式', $row: 1 }, box(40, 20, 60, 30), undefined, 'auto')
  assert.equal(press(shape('interval', { category: '拿铁', $row: 0 }), { letters: [hidden] }, 50, 25), 0)
  // Words without any letters have no size.
  const empty = { ...word({ $row: 1 }, box(0, 0, 0, 0)), getElementById: () => null, getBounds: () => null }
  assert.equal(press(shape('interval', { $row: 0 }), { letters: [empty] }, 0, 0), 0)
})

test('a total means no single row, unless there is only one', () => {
  const total = (whole: boolean) => inPlot('label', { attributes: { datum: { category: '手冲', $row: 1 }, whole } })
  assert.equal(press(node('text', total(true))), undefined)
  assert.equal(press(node('text', total(false))), 1)
})

test('in stacked columns, a number leads to its own part, and other charts stay as they are', () => {
  const columns = (...transform: string[]) => ({
    type: 'interval',
    transform: transform.map((type) => ({ type })),
    labels: [{ text: 'value', transform: [{ type: 'theirs' }] }] as any[],
  })
  /** The engine asks for `parent`, and gets that from here. Nobody can write to it. */
  const inLayer = {
    get parent() {
      return plot
    },
  }
  const stacked = columns('stackY')
  // With a mean the columns are part of a view.
  const inView = { type: 'view', children: [columns('stackY', 'annotationSource'), { type: 'text', labels: [{}] }] }
  for (const [chart, part] of [
    [stacked, stacked],
    [inView, inView.children[0]],
  ] as const) {
    boxOnColumns(chart)
    const [theirs, ours, ...more] = part.labels[0].transform
    assert.deepEqual([theirs, more], [{ type: 'theirs' }, []])
    const numbers = [Object.create(inLayer), Object.create(inLayer)]
    // A chart that changes paints the same numbers again, for other columns.
    for (const rows of [
      [0, 1],
      [3, 2],
    ]) {
      const parts = rows.map(($row) => shape('interval', { $row }))
      for (const [i, number] of numbers.entries()) number.attributes = { dependentElement: parts[i] }
      assert.equal(ours.type()(numbers), numbers)
      assert.deepEqual(
        numbers.map((n) => n.parent),
        parts,
      )
    }
  }
  assert.deepEqual(inView.children[1].labels, [{}])
  // Elsewhere the engine goes by where the mouse is.
  const silent = { type: 'interval', transform: [{ type: 'stackY' }] }
  for (const chart of [columns('dodgeX'), columns(), { type: 'interval' }, silent]) {
    const before = structuredClone(chart)
    boxOnColumns(chart)
    assert.deepEqual(chart, before)
  }
})

test('notes do not count as shapes, so columns are still found by where the mouse is', () => {
  const note = () => () => []
  const theirs = { type: () => (words: Drawn[]) => words }
  const options: any = { type: 'view', labelTransform: [theirs], children: [{ type: 'interval' }, { type: note }] }
  boxOnColumns(options)
  assert.equal(options.labelTransform.length, 2)
  assert.equal(options.labelTransform[0], theirs, 'the library puts its notes in their places first')
  const about = (markType: unknown): Drawn => ({ attributes: { dependentElement: { markType } } })
  const words = [about('interval'), about(note), {}]
  assert.equal(options.labelTransform[1].type()(words), words)
  assert.deepEqual(
    words.map((w) => w.attributes?.dependentElement?.markType),
    ['interval', 'connector', undefined],
  )
  const alone: any = { type: 'view', children: [{ type: note }] }
  boxOnColumns(alone)
  assert.equal(alone.labelTransform.length, 1)
  const plain: any = { type: 'view', children: [{ type: 'interval' }, { type: 'text' }] }
  boxOnColumns(plain)
  assert.equal(plain.labelTransform, undefined)
})

test('rows are found where a treemap and a flow chart keep them', () => {
  const box = { data: { name: '美式', value: 45, $row: 1 }, value: 45, depth: 1 }
  assert.equal(press(shape('rect', box)), 1)
  assert.equal(press(node('text', inPlot('label', { attributes: { datum: box } }))), 1)
  const flow = { source: { key: '牛奶', index: 1 }, target: { key: '咖啡', index: 2 }, value: 4, index: 3 }
  assert.equal(press(shape('polygon', flow)), 3)
  // Where flows meet is no row.
  assert.equal(press(shape('polygon', { key: '咖啡', index: 2, sourceLinks: [], targetLinks: [flow] })), undefined)
})

test('a name along an axis means its row, unless several share it', () => {
  const data = [
    { category: '2023', value: 5, $row: 0 },
    { category: '2024', value: 2023, $row: 1 },
  ]
  assert.equal(press(axisWord('x', '2024'), { data }), 1)
  assert.equal(press(axisWord('y', '2023'), { data }), undefined, 'a number that reads like a name')
  assert.equal(press(node('axis-line', beside('x')), { data: data.slice(0, 1) }), undefined, 'the axis itself')
  assert.equal(press(node('legend-label', beside('color')), { data }), undefined, 'a legend')
  // Two fields of one row are still one row. Two rows are not.
  const twice = (second: number) => [0, second].map(($row, i) => ({ time: '1 月', value: i, group: `${i}`, $row }))
  assert.equal(press(axisWord('x', '1 月'), { data: twice(0) }), 0)
  assert.equal(press(axisWord('x', '1 月'), { data: twice(1) }), undefined)
  // A layer of a stack that leaves out this month is drawn there as well, without a row.
  assert.equal(press(axisWord('x', '1 月'), { data: [{ time: '1 月', value: 0, group: '2' }, ...twice(0)] }), 0)
})

/** Two lines through January to March. The engine has one shape for each, and says which items it goes through. */
const lines = () => {
  const data = ['1 月', '2 月', '3 月'].flatMap((time, i) =>
    ['河滨店', '车站店'].map((group, k) => ({ time, group, value: 0, $row: 2 * i + k })),
  )
  const line = (seriesIndex: number[], heights: number[]) =>
    inPlot('element', {
      markType: 'line',
      __data__: { seriesIndex, points: heights.map((y, i) => [20 + 60 * i, y]), data: data[seriesIndex[0]] },
    })
  return { data, shapes: [line([0, 2, 4], [10, 20, 60]), line([1, 3, 5], [70, 65, 80])] }
}

test('anywhere in a chart of lines the nearest point is meant, first along the axis', () => {
  const picture = lines()
  // The plot begins at 30, 10.
  assert.equal(press(plot, picture, 30 + 82, 10 + 25), 2)
  assert.equal(press(plot, picture, 30 + 82, 10 + 60), 3)
  // Between two months the nearer one counts, even where a point of the other is closer by.
  assert.equal(press(plot, picture, 30 + 108, 10 + 20), 2)
  assert.equal(press(plot, picture, 30 + 112, 10 + 20), 4)
  // Left of the first and right of the last.
  assert.equal(press(plot, picture, 30, 10 + 10), 0)
  assert.equal(press(plot, picture, 30 + 170, 10 + 90), 5)
  // The crosshair lies on top of the dots and belongs to nothing.
  assert.equal(press(node('line', plot), picture, 30 + 20, 10 + 70), 1)
  // Out of the plot there is only blank paper.
  assert.equal(press(node('area', view), picture, 5, 10), undefined)
  assert.equal(press(null, picture, 5, 10), undefined)
})

test('a line that was hit counts more than one that is closer to the place', () => {
  const picture = lines()
  // It rises steeply towards March: half way, its height is nearer to what the other line has in February.
  assert.equal(press(picture.shapes[0], picture, 30 + 108, 10 + 50), 2)
  assert.equal(press(plot, picture, 30 + 108, 10 + 50), 3)
  // A dot is a shape with a row of its own, and so is a note about one point.
  assert.equal(press(shape('point', picture.data[4]), picture, 30 + 82, 10 + 25), 4)
  const note = inPlot('element', { __data__: { seriesIndex: [0], points: [[140, 60]], data: picture.data[4] } })
  assert.equal(press(node('text', note), picture, 30 + 82, 10 + 25), 4)
})

test('where a layer of a stack has no row, one of the others is meant', () => {
  const { data, shapes } = lines()
  // In February, the first one is as thin as nothing.
  const picture = { data: data.map((d, i) => (i === 2 ? { ...d, $row: undefined } : d)), shapes }
  assert.equal(press(plot, picture, 30 + 82, 10 + 20), 3)
  // Whoever hits it there means the nearest day that it has.
  assert.equal(press(shapes[0], picture, 30 + 75, 10 + 20), 0)
  assert.equal(press(shapes[0], picture, 30 + 85, 10 + 20), 4)
})

test('around a radar the nearest corner is meant', () => {
  const corners = ['味道', '价格', '速度', '环境']
  const data = corners.flatMap((name, i) => ['', 'b'].map((group, k) => ({ name, group, value: 0, $row: 2 * i + k })))
  // For the engine it is one row with a field for every corner, and the line comes back to the first.
  const around = (group: string, far: number[]) =>
    inPlot('element', {
      markType: 'line',
      __data__: {
        data: { group },
        points: [0, 1, 2, 3, 0].map((i) => {
          const turn = (i / 4) * 2 * Math.PI
          return [MIDDLE[0] + far[i] * Math.sin(turn), MIDDLE[1] - far[i] * Math.cos(turn)]
        }),
      },
    })
  const picture = { data, corners, shapes: [around('', [40, 0, 30, 30]), around('b', [20, 35, 10, 30])] }
  const at = (target: Drawn, x: number, y: number) => press(target, picture, 30 + 100 + x, 10 + 50 + y)
  assert.equal(at(plot, 2, -39), 0)
  assert.equal(at(plot, -2, -39), 0, 'just before the line closes')
  assert.equal(at(plot, 2, -18), 1)
  assert.equal(at(plot, 4, 28), 4)
  // Something in the very middle still has its direction.
  assert.equal(at(plot, 8, 1), 2)
  assert.equal(at(plot, 30, 1), 3)
  // The first name lies on top of the plot, the others below it.
  assert.equal(at(node('axis-title', beside('position')), 0, -55), 0)
  assert.equal(at(node('axis-title', beside('position1')), 60, 0), 3)
  assert.equal(at(node('legend-label', beside('color')), -90, -45), undefined)
})

test('the box at the mouse looks for its place again once there is something in it', () => {
  const seen: string[] = []
  const box = {
    timestamp: 1234,
    closeTransition(move: () => void) {
      seen.push('without a transition')
      move()
    },
    updatePosition: () => seen.push(box.timestamp < 0 ? 'moved' : 'too soon'),
  }
  const placed = new WeakSet()
  for (const now of [undefined, box, box]) boxInPlace(now, placed)
  assert.deepEqual(seen, ['without a transition', 'moved'])
})
