/**
 * Drawings. The model may write any <svg>; this is what "any" means. Whatever is not listed
 * here never reaches the page: foreignObject, image, style, a and the like could run code,
 * load something from elsewhere or change the page around the drawing.
 */

/**
 * shapes - holds other shapes
 * text   - holds text, shown as it is written
 * leaf   - holds at most a title or an animation
 */
export const SVG: Record<string, 'shapes' | 'text' | 'leaf'> = {
  svg: 'shapes',
  g: 'shapes',
  defs: 'shapes',
  symbol: 'shapes',
  marker: 'shapes',
  pattern: 'shapes',
  clipPath: 'shapes',
  mask: 'shapes',
  linearGradient: 'shapes',
  radialGradient: 'shapes',
  filter: 'shapes',
  feMerge: 'shapes',
  text: 'text',
  tspan: 'text',
  textPath: 'text',
  title: 'text',
  desc: 'text',
  path: 'leaf',
  rect: 'leaf',
  circle: 'leaf',
  ellipse: 'leaf',
  line: 'leaf',
  polyline: 'leaf',
  polygon: 'leaf',
  use: 'leaf',
  stop: 'leaf',
  animate: 'leaf',
  animateTransform: 'leaf',
  animateMotion: 'leaf',
  mpath: 'leaf',
  feGaussianBlur: 'leaf',
  feOffset: 'leaf',
  feBlend: 'leaf',
  feColorMatrix: 'leaf',
  feComposite: 'leaf',
  feDropShadow: 'leaf',
  feFlood: 'leaf',
  feMergeNode: 'leaf',
}

/** What may stand inside a leaf. Anything else means that somebody forgot to close it. */
export const INSIDE_LEAF = new Set(['title', 'desc', 'animate', 'animateTransform', 'animateMotion', 'mpath'])

const ATTRIBUTES = new Set(
  `x y x1 y1 x2 y2 cx cy r rx ry fx fy fr width height d points pathLength dx dy rotate textLength lengthAdjust startOffset
  viewBox preserveAspectRatio transform transformOrigin opacity visibility display cursor pointerEvents overflow
  fill fillOpacity fillRule stroke strokeWidth strokeOpacity strokeDasharray strokeDashoffset strokeLinecap strokeLinejoin strokeMiterlimit
  vectorEffect paintOrder shapeRendering textAnchor dominantBaseline alignmentBaseline baselineShift
  fontSize fontWeight fontStyle fontFamily letterSpacing wordSpacing writingMode textDecoration
  offset stopColor stopOpacity gradientUnits gradientTransform spreadMethod patternUnits patternContentUnits patternTransform
  clipPath clipRule clipPathUnits mask maskUnits maskContentUnits
  markerStart markerMid markerEnd markerWidth markerHeight markerUnits refX refY orient
  filter filterUnits primitiveUnits in in2 result stdDeviation values type mode operator k1 k2 k3 k4 floodColor floodOpacity
  attributeName from to by dur begin repeatCount repeatDur keyTimes keySplines keyPoints calcMode additive accumulate path
  id href smooth`.split(/\s+/),
)
/** What an animation may change. */
const ANIMATED =
  /^(x|y|x1|y1|x2|y2|cx|cy|r|rx|ry|fx|fy|dx|dy|width|height|d|points|transform|rotate|opacity|offset|startOffset|(fill|stroke|stop|font|flood)(-[a-z]+)*|gradientTransform|patternTransform|viewBox|stdDeviation|visibility)$/

/** Pointers are fingers, pens and mice alike. The names people know from the web all lead to the same few. */
const EVENTS: Record<string, string> = {
  onClick: 'onClick',
  onDrag: 'onDrag',
  onDragEnd: 'onDragEnd',
  onPointerDown: 'onPointerDown',
  onPointerMove: 'onPointerMove',
  onPointerUp: 'onPointerUp',
  onPointerEnter: 'onPointerEnter',
  onPointerLeave: 'onPointerLeave',
  onMouseDown: 'onPointerDown',
  onMouseMove: 'onPointerMove',
  onMouseUp: 'onPointerUp',
  onMouseEnter: 'onPointerEnter',
  onMouseOver: 'onPointerEnter',
  onMouseLeave: 'onPointerLeave',
  onMouseOut: 'onPointerLeave',
  onTouchStart: 'onPointerDown',
  onTouchMove: 'onPointerMove',
  onTouchEnd: 'onPointerUp',
}
export const svgEvent = (name: string): string | undefined => (Object.hasOwn(EVENTS, name) ? EVENTS[name] : undefined)

/** A pointer that only passes. Nobody has decided anything yet, so this may change the interface, but not ask the app. */
const PASSING = new Set(['onPointerEnter', 'onPointerLeave', 'onPointerMove'])
/** By any of its names: a component of an app may call its own event onMouseEnter. */
export const onlyPasses = (name: string): boolean => PASSING.has(svgEvent(name) ?? '')

const camel = (name: string) =>
  name === 'xlink:href' || name === 'xlinkHref' ? 'href' : name.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase())
const kebab = (name: string) =>
  /^(stroke|fill|stop|font|flood)[A-Z]/.test(name) ? name.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase()) : name

export type SvgAttribute = { name: string; value: string | number | boolean } | { problem: string } | null

/** The attribute as it may be drawn, why it may not, or null when it can go without a word. */
export function svgAttribute(written: string, value: unknown): SvgAttribute {
  const name = camel(written)
  if (
    value === null ||
    value === undefined ||
    /^(className|class|style|ref|xmlns.*|xml:.*|version|tabIndex|role|focusable|aria.*|data.*)$/.test(name)
  )
    return null
  if (!ATTRIBUTES.has(name)) return { problem: `has no attribute "${written}"` }
  if (name === 'smooth')
    return typeof value === 'number' || typeof value === 'boolean'
      ? { name, value }
      : { name, value: value !== 'false' }
  if (Array.isArray(value) && value.flat().every((x) => typeof x === 'number'))
    return { name, value: value.map((x) => (Array.isArray(x) ? x.join(',') : x)).join(' ') } // points={[[0, 0], [10, 5]]}
  if (typeof value === 'boolean') return { name, value: String(value) }
  if (typeof value === 'number') return { name, value }
  if (typeof value !== 'string') return { problem: `${written} takes a text or a number` }
  const v = value.trim()
  if (name === 'href' && !/^#[^\s"'()<>#]+$/.test(v))
    return { problem: 'href can only point to an id in this drawing, such as #arrow' }
  if (name === 'id' && !/^[^\s"'()<>#]+$/.test(v)) return { problem: 'an id has no spaces or signs in it' }
  if (/url\s*\(|\\|image\s*\(|src\s*\(|expression\s*\(/i.test(v) && !/^url\(\s*#[^\s"'()<>#]+\s*\)$/.test(v))
    return { problem: `${written} can only refer to an id in this drawing, such as url(#arrow)` }
  if (name === 'attributeName') {
    const real = kebab(v)
    return ANIMATED.test(real) ? { name, value: real } : { problem: `cannot animate ${v}` }
  }
  if (name === 'begin' && !/^-?[\d.]+(ms|s)?$/.test(v)) return { problem: 'begin takes a time, such as 0.5s' }
  return { name, value: v }
}
