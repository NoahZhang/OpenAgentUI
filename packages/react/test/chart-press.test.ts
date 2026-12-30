import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import {
  boxInPlace,
  boxInside,
  boxOnColumns,
  boxOnLines,
  type Drawn,
  type Picture,
  pressedRow,
} from '../src/chart-press.ts'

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
  // Also right below a dot of the other one.
  assert.equal(press(picture.shapes[0], picture, 30 + 82, 10 + 62), 2)
  // A dot is a shape with a row of its own, and so is a note about one point.
  assert.equal(press(shape('point', picture.data[4]), picture, 30 + 82, 10 + 25), 4)
  const note = inPlot('element', { __data__: { seriesIndex: [0], points: [[140, 60]], data: picture.data[4] } })
  assert.equal(press(node('text', note), picture, 30 + 82, 10 + 25), 4)
  // The one of a mean has no row.
  assert.equal(press(shape('lineY', { value: 40 }), picture, 30 + 82, 10 + 25), 2)
})

test('whoever presses on an area means the one that lights up', () => {
  // Both reach down to the bottom, and the second one lies on top.
  const { data, shapes: edges } = lines()
  const shapes = [...edges.map(({ __data__ }) => inPlot('element', { markType: 'area', __data__ })), ...edges]
  const [first, second] = shapes
  const picture = { data, shapes }
  // Far below its own edge, and near the one of the other.
  assert.equal(press(second, picture, 30 + 82, 10 + 90), 3)
  assert.equal(press(first, picture, 30 + 82, 10 + 60), 2)
  assert.equal(press(second, picture, 30 + 142, 10 + 70), 5)
  assert.equal(press(edges[0], picture, 30 + 142, 10 + 70), 4, 'its edge belongs to it')
  // With the box at the mouse comes a dot for each of them, also for one that is covered there.
  for (const [x, y] of [
    [140, 60],
    [143, 64],
    [140, 55],
  ])
    assert.equal(press(second, picture, 30 + x, 10 + y), 4, 'on the dot of the first one')
  for (const [x, y] of [
    [144, 64],
    [140, 65.1],
  ])
    assert.equal(press(second, picture, 30 + x, 10 + y), 5, 'just beside it')
})

test('in a stack, a layer is meant everywhere between its edges', () => {
  // The second one lies on the first. In March it is below zero, so it is drawn in two parts: one closes there, and the
  // other one opens in February. Both do so without a row.
  const made = ['3 月', '2 月'].map((time) => ({ time, group: '车站店', value: 0 }))
  const data: Picture['data'] = [...lines().data, ...made]
  const part = (seriesIndex: number[], heights: number[]) => {
    const points = seriesIndex.map((at, i) => [60 * Number(data[at].time[0]) - 40, heights[i]])
    return inPlot('element', { markType: 'area', __data__: { seriesIndex, points, data: data[seriesIndex[0]] } })
  }
  const [first, above, below] = [part([0, 2, 4], [30, 30, 30]), part([1, 3, 6], [10, 10, 30]), part([7, 5], [50, 90])]
  const picture = { data, shapes: [first, above, below], stacked: true }
  // Its lower edge is the one of the layer below, with the dot of that.
  for (const y of [11, 20, 28, 30]) assert.equal(press(above, picture, 30 + 82, 10 + y), 3)
  assert.equal(press(first, picture, 30 + 82, 10 + 31), 2)
  // On the way from one part to the other, it is still the nearest day of the whole layer.
  assert.equal(press(above, picture, 30 + 115, 10 + 21), 5)
  assert.equal(press(below, picture, 30 + 105, 10 + 55), 3)
  assert.equal(press(plot, picture, 30 + 105, 10 + 95), 2, 'where nothing is, the nearest')
})

test('a line that is only there for the box at the mouse is not meant', () => {
  const { data, shapes } = lines()
  const line = { seriesIndex: [5, 4], points: [80, 140].map((x) => [x, 24]) }
  const unseen = inPlot('element', { markType: 'line', attributes: { pointerEvents: 'none' }, __data__: line })
  assert.equal(press(plot, { data, shapes: [unseen, ...shapes] }, 30 + 82, 10 + 25), 2)
  assert.equal(press(plot, { data, shapes: [unseen] }, 30 + 82, 10 + 25), undefined)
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
  // A corner that a group lacks is no row. Whoever hits its line there means the next one that it has.
  for (const d of data) if (d.name === '价格' && d.group === 'b') Object.assign(d, { $row: undefined })
  assert.equal(at(plot, 30, 1), 2)
  assert.equal(at(picture.shapes[1], 30, 1), 5)
  assert.equal(at(picture.shapes[1], 30, -1), 1)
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

test('the box can be about lines that nobody sees, and what is seen stays as it was', () => {
  type Point = { time: string; value: number; group?: string }
  const number = (d: Point) => ({ name: d.group ?? d.time, value: `${d.value} T`, height: d.value })
  const line = {
    type: 'line',
    encode: { x: 'time', y: 'value', color: 'group' },
    scale: { x: { domain: ['0', '1'] } },
    style: { lineWidth: 2 },
    state: { inactive: { strokeOpacity: 0.2 } },
    animate: { enter: {} },
    tooltip: { title: 'time', items: [number, 'more'] },
  }
  const [area, dots] = [
    { type: 'area', tooltip: false },
    { type: 'point', tooltip: false },
  ]
  const options: any = { children: [area, line, dots], interaction: { tooltip: { crosshairs: true }, other: true } }
  const levels = [{ time: '0', value: 3, level: '0 soft', place: -3 }]
  boxOnLines(options, levels)
  const unseen = options.children.pop()
  // The engine tells marks apart by where they stand.
  assert.deepEqual(options.children, [area, { ...line, tooltip: false }, dots])
  assert.deepEqual([unseen.type, unseen.data, unseen.scale], ['line', levels, line.scale])
  assert.deepEqual(unseen.encode, { ...line.encode, series: 'level' })
  assert.equal(unseen.style.strokeOpacity, 0)
  assert.equal(unseen.style.pointerEvents, 'none')
  assert.ok(unseen.style.annotationIgnoreObstacle, 'notes may lie on it')
  // A line that steps back when the mouse is on another one would be seen then.
  assert.deepEqual([unseen.state, unseen.animate], [undefined, false])
  const [say, more] = unseen.tooltip.items
  assert.deepEqual([unseen.tooltip.title, more], ['time', 'more'])
  const soft = { time: '0', value: 3, group: 'soft', place: 1 }
  assert.deepEqual(say(soft), { name: 'soft', value: '3 T', height: 3, place: 1 })
  // The place stands above all numbers already. But a group may be called like one.
  assert.deepEqual(say({ time: '0', value: 3, place: 1 }), { name: ' ', value: '3 T', height: 3, place: 1 })
  assert.equal(say({ time: '0', value: 3, group: '0' }).name, '0')
  // As they lie in the picture.
  const { sort, crosshairs } = options.interaction.tooltip
  const places = [3, -0.5, 0, -12].map((place) => ({ place }))
  assert.deepEqual(
    places.sort((a, b) => sort(a) - sort(b)).map((d) => d.place),
    [-12, -0.5, 0, 3],
  )
  assert.deepEqual([crosshairs, options.interaction.other], [true, true])
  // Layers are stacked, also those that nobody sees. With notes, that is up to each mark. A note belongs to what is seen.
  const [stack, note] = [{ type: 'stackY', orderBy: () => 0 }, { type: () => {} }]
  const layers: any = { children: [{ ...line, transform: [stack, note] }] }
  boxOnLines(layers, levels)
  assert.deepEqual(layers.children[0].transform, [stack, note])
  assert.deepEqual(layers.children[1].transform, [stack])
})

/** What the engine finds at the mouse, by its own search among lines. The plot is 100 wide, and its places go from 0 to 1. */
const { findSeriesElement } = createRequire(import.meta.url)('@antv/g2/lib/interaction/tooltip')
const foundAt = (offsetX: number, elements: Drawn[]): unknown[] =>
  findSeriesElement({
    root: { tagName: 'g', getRenderBounds: () => box(0, 0, 100, 100) },
    event: { offsetX, offsetY: 50 },
    elements,
    coordinate: {
      getOptions: () => ({ transformations: [] }),
      invert: (place: number[]) => place.map((n) => n / 100),
      map: (place: number[]) => place.map((n) => n * 100),
    },
    scale: { x: {} },
    startX: 0,
    startY: 0,
  }).selectedData.map((d: { title: unknown }) => d.title)

/** A line through some days, each a quarter of the plot. */
const through = (days: string, pointerEvents?: string) =>
  inPlot('element', {
    markType: 'line',
    attributes: { pointerEvents },
    __data__: {
      seriesX: [...days].map((day) => Number(day) / 4),
      seriesTitle: [...days],
      seriesIndex: [...days].map(Number),
      series: 'theirs',
      points: [...days].map((day) => [25 * Number(day), 50]),
    },
    getBounds: () => box(0, 0, 0, 0),
  })
/** What the engine does once it has drawn. */
const drawn = (options: any, shapes: Drawn[]) => {
  const { type } = options.interaction.askLines
  assert.ok(type.props.reapplyWhenUpdate, 'also after a press on the legend, when all lines are new')
  type()({ container: { getElementsByClassName: () => shapes } })() // it may also leave
}

test('every line has its number in the box, also beyond its ends', () => {
  const lines = [through('12'), through('123'), through('23')]
  // The engine passes over a line as soon as the mouse is a little beyond its last day, or before its first one.
  assert.deepEqual(
    [24, 48, 52, 77].map((x) => foundAt(x, lines).join()),
    ['', '2,2', '2,2', ''],
  )
  const options: any = { children: [{ type: 'line' }], interaction: { tooltip: { crosshairs: true }, other: true } }
  const { children } = options
  boxOnLines(options)
  // A note lets the mouse through as well, but it has no places.
  const note = inPlot('element', { attributes: { pointerEvents: 'none' }, __data__: { data: { value: 3 } } })
  drawn(options, [...lines, note])
  const all = ['1,1', '1,1', '2,2,2', '2,2,2', '3,3', '3,3']
  const asked = () => [1, 30, 48, 52, 70, 99].map((x) => foundAt(x, lines).join())
  assert.deepEqual(asked(), all)
  // A press and the letters of a line go by what it really goes through.
  const { seriesIndex, points, series } = lines[0].__data__
  assert.deepEqual([seriesIndex, points.length, series], [[1, 2], 2, 'theirs'])
  // If the engine has not drawn a line again, it is still right.
  drawn(options, lines)
  assert.deepEqual(asked(), all)
  // Nothing else has changed. The order in the box is up to the library.
  const { askLines, ...others } = options.interaction
  assert.deepEqual(others, { tooltip: { crosshairs: true, crosshairsPointerEvents: 'none' }, other: true })
  assert.equal(options.children, children)
  // The library may have set nothing by itself.
  const plain: any = {}
  boxOnLines(plain)
  assert.deepEqual(plain.interaction.tooltip, { crosshairsPointerEvents: 'none' })
})

test('if there are lines for the box alone, the engine asks no others', () => {
  const seen = [through('12'), through('1234')]
  const unseen = [through('13', 'none'), through('123', 'none')]
  const options: any = { children: [{ type: 'line', tooltip: { items: [() => ({})] } }] }
  boxOnLines(options, [])
  drawn(options, [...seen, ...unseen])
  assert.deepEqual(foundAt(52, [...seen, ...unseen]), ['2'])
  assert.deepEqual(foundAt(99, [...seen, ...unseen]), ['3', '3'])
  assert.deepEqual(foundAt(52, seen), [])
  assert.deepEqual(seen[0].__data__.seriesIndex, [1, 2])
  assert.equal(options.interaction.tooltip.crosshairsPointerEvents, 'none')
})

/** A box with a title, and lines that are 16 high with 4 between them. They are called a, b, c. */
function boxOf(count: number, { left = 100, top = 30, width = 120 }) {
  const gone = new Set<number>()
  const all = Array.from({ length: count }, (_, i) => ({
    textContent: String.fromCharCode(97 + i),
    offsetTop: 40 + 20 * i,
    offsetHeight: 16,
    remove: () => gone.add(i),
  }))
  const element = {
    style: { left: `${left}px`, top: `${top}px` },
    offsetWidth: width,
    get offsetHeight() {
      return 50 + 20 * (count - gone.size)
    },
    querySelectorAll: () => all,
  }
  const said = () => all.flatMap((line, i) => (gone.has(i) ? [] : line.textContent)).join('')
  return { HTMLTooltipElement: element, said, place: () => [element.style.left, element.style.top] }
}

test('the box at the mouse is never cut off', () => {
  const placed = (own: { left?: number; top?: number; width?: number }, x = 90, height = 240, count = 4) => {
    const box = boxOf(count, own)
    const shown = { offset: { x, y: 70 }, data: { items: [] } }
    boxInside(box, { width: 340, height }, shown, () => assert.fail('nothing has to be left out'))
    assert.equal(box.said(), 'abcd'.slice(0, count))
    return box.place()
  }
  // Where there is room, it stays where the library has put it.
  assert.deepEqual(placed({ left: 100, top: 80 }), ['100px', '80px'])
  assert.deepEqual(placed({ left: 4, top: 4 }), ['4px', '4px'])
  // It is 130 high. The library puts it above the mouse where it does not fit below.
  assert.deepEqual(placed({ top: -36 }), ['100px', '4px'])
  // Now and then the library leaves it where it was, and writes more into it than before.
  assert.deepEqual(placed({ left: 300, top: 200 }), ['216px', '106px'])
  // Too wide for both sides of the mouse: it goes to the edge that is farther away.
  assert.deepEqual(placed({ left: -40, width: 200 }, 160), ['136px', '30px'])
  assert.deepEqual(placed({ left: -20, width: 200 }, 180), ['4px', '30px'])
  // Less space beside it, or none, is better than a piece that is missing.
  assert.deepEqual(placed({ left: -200, top: -60, width: 336 }, 160, 134), ['2px', '2px'])
  assert.deepEqual(placed({ left: -200, top: -60, width: 340 }, 160, 130), ['0px', '0px'])
  // Three lines always stay. What comes first can be read then.
  assert.deepEqual(placed({ top: -60 }, 90, 100, 3), ['100px', '0px'])
})

test('a box that is higher than the chart keeps the number that a press would pick', () => {
  type Line = { name?: string; about?: string; height?: number }
  const numbers = (count: number): Line[] =>
    Array.from({ length: count }, (_, i) => ({ height: 10 - i, about: 'soft' }))
  const inside = (count: number, at?: object, items: Line[] = numbers(count), height = 240) => {
    const box = boxOf(count, {})
    boxInside(box, { width: 340, height }, { offset: { x: 90, y: 70 }, data: { items } }, () => at)
    return [box.said(), box.place()[1]]
  }
  const soft = (value: number) => ({ group: 'soft', value })
  // Nine lines fit in here, and two of them say that there are more.
  assert.deepEqual(inside(9, soft(10)), ['abcdefghi', '6px'])
  assert.deepEqual(inside(12, soft(10)), ['abcdefgh⋯', '6px'])
  assert.deepEqual(inside(12, soft(5)), ['⋯cdefghi⋯', '6px'])
  assert.deepEqual(inside(12, soft(4)), ['⋯defghij⋯', '6px'])
  assert.deepEqual(inside(12, soft(-1)), ['⋯efghijkl', '6px'])
  // Every line that has room is there, down to the last pixel.
  assert.deepEqual(inside(9, soft(10), numbers(9), 230), ['abcdefghi', '0px'])
  assert.deepEqual(inside(9, soft(10), numbers(9), 229), ['abcdefg⋯', '15px'])
  // Nobody may know which one is meant.
  assert.deepEqual(inside(12), ['abcdefgh⋯', '6px'])
  // Two numbers that read the same are one line.
  assert.deepEqual(inside(12, soft(3.998)), ['⋯defghij⋯', '6px'])
  // Another group may have the same number further up.
  const both = numbers(12).map((d, i) => (i ? d : { height: -1, about: 'hard' }))
  assert.deepEqual(inside(12, soft(-1), both), ['⋯efghijkl', '6px'])
  // Lines without a group.
  const alone = numbers(12).map((d) => ({ ...d, about: '' }))
  assert.deepEqual(inside(12, { value: -1 }, alone), ['⋯efghijkl', '6px'])
  // Around a radar the lines are about its corners. The library names them, or the name says more than that.
  const corners = Array.from('abcdefghijkl', (name) => ({ name }))
  const more = corners.map(({ name }) => ({ name: `${name} · Total of 3 rows`, about: name }))
  for (const items of [corners, more])
    assert.deepEqual(inside(12, { name: 'l', group: 'Ann', value: 7 }, items), ['⋯efghijkl', '6px'])
  // However low the chart is, the one that is meant stays.
  assert.deepEqual(inside(1, soft(10), numbers(1), 60), ['a', '0px'])
  assert.deepEqual(inside(4, soft(7), numbers(4), 100), ['⋯cd', '0px'])
  for (const value of [10, 9, 4, 0, -1]) {
    const [said] = inside(12, soft(value), numbers(12), 90)
    assert.equal(said.length, 3)
    assert.ok(said.includes(String.fromCharCode(97 + 10 - value)), `${value} in ${said}`)
  }
})
