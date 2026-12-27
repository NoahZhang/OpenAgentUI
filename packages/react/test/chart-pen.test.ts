import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { beforeEach, test } from 'node:test'
import { lendPen, measure, measureIn } from '../src/chart-pen.ts'

// Node.js 22 cannot import it, because it does not find all names in a package that this one needs.
const { RenderingService, runtime } = createRequire(import.meta.url)('@antv/g') as typeof import('@antv/g')

/** A page with canvases that only know a language while they are in it. Chinese letters are wider in Chinese, as in Chrome. */
const body: Canvas[] = []
class Canvas {
  lang = ''
  style: Record<string, string> = {}
  width = 300
  height = 150
  pen = new Pen(this)
  get isConnected() {
    return body.includes(this)
  }
  getContext() {
    return this.pen
  }
}
class Pen {
  canvas: Canvas
  font = '10px sans-serif'
  textBaseline = 'alphabetic'
  constructor(canvas: Canvas) {
    this.canvas = canvas
  }
  measureText(text: string) {
    const chinese = this.canvas.isConnected && this.canvas.lang === 'zh-CN' ? 1.02 : 0.99
    const size = Number.parseFloat(/([\d.]+)px/.exec(this.font)?.[1] ?? '')
    const width = [...text].reduce((sum, c) => sum + size * (c > '一' ? chinese : 0.5), 0)
    return { width, actualBoundingBoxAscent: this.textBaseline === 'middle' ? size / 2 : size }
  }
  fillRect() {}
  fillText() {}
  getImageData(_x: number, _y: number, width: number, height: number) {
    return { data: new Uint8ClampedArray(width * height * 4) }
  }
}
const page = globalThis as unknown as { document: unknown }
page.document = {
  createElement: () => new Canvas(),
  body: { append: (canvas: Canvas) => void body.push(canvas) },
}

/** How wide the library takes a line to be. */
const theirs = (line: string, fontSize = 12) =>
  runtime.textService.measureText(line, { fontSize, fontFamily: 'Figtree', lineWidth: 0 } as never, undefined as never)
    .width
/** The canvas of a chart, as far as it is used. The real service, because it keeps the runtime where nobody else sees it. */
const chart = { getRenderingService: () => new RenderingService(runtime, {} as never) }
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`)

beforeEach(() => {
  body.length = 0
})

test('letters are as wide as in the language of the interface, for the library as well', () => {
  lendPen(chart, 'zh-CN')
  near(measure('第三季度', '400 12px Figtree').width, 4 * 12 * 1.02)
  near(theirs('第三季度'), 4 * 12 * 1.02)
  // The next chart on the same page may be in another one.
  lendPen(chart, 'en')
  near(measure('第三季度', '400 12px Figtree').width, 4 * 12 * 0.99)
  near(theirs('第三季度'), 4 * 12 * 0.99)
})

test('one canvas is enough for all charts, and nobody sees it', () => {
  for (const language of ['zh-CN', 'en', 'zh-CN']) measureIn(language)
  assert.equal(body.length, 1)
  assert.deepEqual(body[0].style, { display: 'none', webkitFontSmoothing: 'auto' })
  // An app that swaps the whole page takes it away.
  body.length = 0
  measureIn('zh-CN')
  assert.equal(body.length, 1)
  near(measure('季度', '10px Figtree').width, 2 * 10 * 1.02)
})

test('the font of the library does not get into our measures', () => {
  lendPen(chart, 'en')
  const before = measure('Quarter', '400 14px Figtree')
  theirs('Quarter', 40)
  assert.deepEqual(measure('Quarter', '400 14px Figtree'), before)
  assert.equal(before.actualBoundingBoxAscent, 7)
})

test('a library that keeps its runtime elsewhere goes on as before', () => {
  lendPen({ getRenderingService: () => ({}) }, 'en')
  near(measure('ab', '10px Figtree').width, 10)
})
