/** Letters are measured on this canvas before a chart draws them on its own. */
let pen: CanvasRenderingContext2D | undefined

/**
 * From now on letters are measured in this language. A page may be in English and an interface in it in Chinese. Its
 * Chinese letters come from another font than those of the page, and are a bit wider.
 */
export function measureIn(language: string): CanvasRenderingContext2D {
  if (!pen) {
    const canvas = document.createElement('canvas')
    // The library counts pixels to see how high letters are. That should not depend on how the page smooths them.
    Object.assign(canvas.style, { display: 'none', webkitFontSmoothing: 'auto' })
    pen = canvas.getContext('2d', { willReadFrequently: true })!
  }
  // In the page, every browser knows its language. Somebody may have emptied the page since the last chart.
  if (!pen.canvas.isConnected) document.body.append(pen.canvas)
  pen.canvas.lang = language
  return pen
}

/** A line of letters, as large as a chart will draw it. */
export function measure(line: string, font: string): TextMetrics {
  // The library measures with the same pen, and leaves its own font behind.
  pen!.font = font
  pen!.textBaseline = 'middle'
  return pen!.measureText(line)
}

/**
 * The library measures on a canvas of its own, which goes by the language of the page. Names beside bars got too little
 * room then, and lost the edge of their first letter. So it gets this one.
 */
export function lendPen(theirs: { getRenderingService(): unknown }, language: string) {
  const { globalRuntime } = theirs.getRenderingService() as { globalRuntime?: { offscreenCanvasCreator: object } }
  const own = measureIn(language)
  if (globalRuntime)
    globalRuntime.offscreenCanvasCreator = { getOrCreateCanvas: () => own.canvas, getOrCreateContext: () => own }
}
