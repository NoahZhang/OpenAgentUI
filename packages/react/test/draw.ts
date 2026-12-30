/** Lets the chart library itself lay out a chart, without a browser: on a canvas that draws nothing. */
import { EventEmitter } from 'node:events'
import { createRequire } from 'node:module'
import type { Box, Ruler } from '../src/chart-room.ts'

// Node.js 22 cannot import these.
const require = createRequire(import.meta.url)
const { AbstractRenderer, Canvas, runtime } = require('@antv/g')
const { corelib } = require('@antv/g2')
const { plot } = require('@antv/g2/lib/runtime/plot')
const { select } = require('@antv/g2/lib/utils/selection')

/** Chinese letters are as wide as they are high, others about half of that, and a 1 is narrow. */
export const ruler =
  (letter: number): Ruler =>
  (line) =>
    [...line].reduce((sum, c) => sum + letter * (/[\u2e80-\uffef]/.test(c) ? 1 : /[a-z02-9]/i.test(c) ? 0.56 : 0.35), 0)

const pen = {
  font: '',
  canvas: {},
  measureText: (line: string) => ({ width: ruler(Number.parseFloat(/([\d.]+)px/.exec(pen.font)![1]))(line) }),
  fillRect() {},
  fillText() {},
  getImageData: (_x: number, _y: number, width: number, height: number) => ({
    data: new Uint8ClampedArray(width * height * 4),
  }),
}
runtime.offscreenCanvasCreator = { getOrCreateCanvas: () => pen.canvas, getOrCreateContext: () => pen }

class Nothing {
  init() {}
  resize() {}
  destroy() {}
  applyCursorStyle() {}
  getContext() {}
  getDomElement() {}
  getDPR = () => 1
}
const nothing = {
  name: 'nothing',
  context: {} as Record<string, unknown>,
  init() {
    nothing.context.ContextService = Nothing
  },
  destroy() {},
}

interface Options extends Box {
  children: object[]
  [option: string]: unknown
}

/** Everything in a chart of this size that has one of these classes, with its place in the picture. */
export async function drawn({ children, ...options }: Options, ...classes: string[]) {
  const renderer = new AbstractRenderer({ enableAutoRendering: false })
  renderer.registerPlugin(nothing)
  const { width, height } = options
  const canvas = new Canvas({ width, height, renderer, canvas: pen.canvas, document: {}, devicePixelRatio: 1 })
  await canvas.ready
  const context = { canvas, library: corelib(), emitter: new EventEmitter(), externals: {} }
  const marks = children.map((mark, i) => ({ ...mark, key: `mark-${i}`, animate: false }))
  const view = { type: 'view', key: 'view', animate: false, ...options, children: marks }
  await plot(view, select(canvas.document.documentElement), context)
  return classes.map((name) =>
    canvas.document.getElementsByClassName(name).map((shape: any) => {
      const { min, max } = shape.getBounds()
      return { shape, left: min[0], top: min[1], right: max[0], bottom: max[1] }
    }),
  ) as { shape: any; left: number; top: number; right: number; bottom: number }[][]
}
