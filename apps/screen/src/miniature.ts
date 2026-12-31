/**
 * A small image of what is on the screen. No browser lets a page take a picture of itself, so it is drawn once more out
 * of what the page is made of: grounds, canvases, lines and words. At this size nobody can read the words, but
 * everybody sees which picture it is.
 */
export function miniature(screen: HTMLElement, width = 400): string | undefined {
  const surface = screen.querySelector<HTMLElement>('.oaui')
  const all = screen.getBoundingClientRect()
  if (!surface || !all.width) return undefined
  const canvas = document.createElement('canvas')
  const scale = width / all.width
  canvas.width = width
  canvas.height = Math.round(Math.min(all.height, all.width * 1.2) * scale)
  const to = canvas.getContext('2d')
  if (!to) return undefined
  to.scale(scale, scale)
  to.translate(-all.left, -all.top)
  to.imageSmoothingQuality = 'high'
  to.fillStyle = getComputedStyle(document.body).backgroundColor
  to.fillRect(all.left, all.top, all.width, all.height)
  // The scene lies below everything else, wherever it stands in the document.
  const parts = [...surface.children].sort((a, b) => Number(isScene(b)) - Number(isScene(a)))
  try {
    for (const part of parts) for (const node of within(part)) draw(to, node)
    return canvas.toDataURL('image/jpeg', 0.72)
  } catch {
    return undefined // an image from elsewhere, which nobody may copy
  }
}

const isScene = (el: Element) => el.classList.contains('screen-scene')

/** Everything in it that can be seen, in the order in which it is painted. */
function* within(part: Element): Generator<Element | Text> {
  if (!part.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return
  yield part
  for (const child of part.childNodes) {
    if (child instanceof Element) yield* within(child)
    else if (child instanceof Text && child.data.trim()) yield child
  }
}

function draw(to: CanvasRenderingContext2D, node: Element | Text) {
  if (node instanceof Text) return write(to, node)
  if (node instanceof SVGGeometryElement) return trace(to, node)
  const { left, top, width, height } = node.getBoundingClientRect()
  if (!width || !height) return
  if (node instanceof HTMLCanvasElement) return to.drawImage(node, left, top, width, height)
  if (node instanceof SVGElement) return
  const { backgroundColor, borderRadius, boxShadow } = getComputedStyle(node)
  if (/^(transparent|.*[,/] ?0\))$/.test(backgroundColor)) return
  to.save()
  if (boxShadow !== 'none') {
    to.shadowColor = 'rgb(20 16 60 / 0.16)'
    to.shadowBlur = 5
  }
  to.fillStyle = backgroundColor
  to.beginPath()
  to.roundRect(left, top, width, height, Math.min(Number.parseFloat(borderRadius) || 0, width / 2, height / 2))
  to.fill()
  to.restore()
}

/** One line is written as it is. Of several, nobody knows which words are in which, so they are only lines. */
function write(to: CanvasRenderingContext2D, text: Text) {
  const range = document.createRange()
  range.selectNodeContents(text)
  const lines = range.getClientRects()
  const { color, fontWeight, fontSize, fontFamily } = getComputedStyle(text.parentElement!)
  to.fillStyle = color
  if (lines.length === 1) {
    const [{ left, top, width, height }] = lines
    to.font = `${fontWeight} ${fontSize} ${fontFamily}`
    to.textBaseline = 'middle'
    to.fillText(text.data.trim().replace(/\s+/g, ' '), left, top + height / 2, width)
    return
  }
  to.save()
  to.globalAlpha = 0.45
  for (const { left, top, width, height } of lines) to.fillRect(left, top + height * 0.35, width, height * 0.3)
  to.restore()
}

function trace(to: CanvasRenderingContext2D, shape: SVGGeometryElement) {
  const matrix = shape.getScreenCTM()
  const path = pathOf(shape)
  if (!matrix || !path) return
  const { fill, stroke, strokeWidth, opacity } = getComputedStyle(shape)
  to.save()
  to.transform(matrix.a, matrix.b, matrix.c, matrix.d, matrix.e, matrix.f)
  to.globalAlpha = Number(opacity)
  if (!/^(none|url)/.test(fill)) {
    to.fillStyle = fill
    to.fill(path)
  }
  if (!/^(none|url)/.test(stroke)) {
    to.strokeStyle = stroke
    to.lineWidth = Number.parseFloat(strokeWidth)
    to.stroke(path)
  }
  to.restore()
}

function pathOf(shape: SVGGeometryElement): Path2D | undefined {
  if (shape instanceof SVGPathElement) return new Path2D(shape.getAttribute('d') ?? '')
  const path = new Path2D()
  const n = (name: string) => Number.parseFloat(shape.getAttribute(name) ?? '0') || 0
  if (shape instanceof SVGRectElement) path.roundRect(n('x'), n('y'), n('width'), n('height'), n('rx'))
  else if (shape instanceof SVGCircleElement) path.arc(n('cx'), n('cy'), n('r'), 0, Math.PI * 2)
  else if (shape instanceof SVGEllipseElement) path.ellipse(n('cx'), n('cy'), n('rx'), n('ry'), 0, 0, Math.PI * 2)
  else if (shape instanceof SVGLineElement) {
    path.moveTo(n('x1'), n('y1'))
    path.lineTo(n('x2'), n('y2'))
  } else {
    const all = (shape.getAttribute('points') ?? '').split(/[\s,]+/).map(Number)
    for (let i = 0; i + 1 < all.length; i += 2) path.lineTo(all[i], all[i + 1])
    if (shape instanceof SVGPolygonElement) path.closePath()
  }
  return path
}
