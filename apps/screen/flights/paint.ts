import type { View } from './camera.ts'
import { type Fleet, type Place, STEPS } from './fleet.ts'
import { arrange, type Box, boxAt, type Point, type Side, type Spot } from './labels.ts'
import { landDots } from './land.ts'
import { circleAround, clamp, facing, isBehind, type Vec } from './sphere.ts'

export type Colour = readonly [red: number, green: number, blue: number]
/** From the theme of the page. */
export interface Colours {
  /** The ball, and what is written on something dark. */
  paper: Colour
  ink: Colour
  /** The land, and the shade on the ball. */
  land: Colour
  /** Ways and planes. */
  way: Colour
}
export interface Picture {
  /** What the middle of the ball faces. */
  view: View
  /** Where that middle is, and the radius of the ball without any zoom, in pixels of the page. */
  x: number
  y: number
  radius: number
  places: readonly Place[]
  fleet: Fleet
  focus?: string
  /** What the pointer or the keyboard is at. */
  over?: string
  /** What may be written on. */
  room: Box
  /** How much larger letters are than usual. */
  scale: number
  /** Seconds since the last picture. */
  seconds: number
  /** Nothing fades: everything is as it will be. */
  calm: boolean
}

const TAU = 2 * Math.PI
const LAND = landDots()
/** What is painted once is a little larger than needed, so that coming closer does not take a new one. */
const SPARE = 1.18
/** On a large screen the ball is a picture of its own size up to here, and drawn larger beyond it. */
const LARGEST = 1280
/** The dots become smaller and paler towards the edge, in that many steps. */
const DEPTHS = 9
const DOT = 0.0145
const mix = (a: Colour, b: Colour, share: number): Colour => [
  a[0] + (b[0] - a[0]) * share,
  a[1] + (b[1] - a[1]) * share,
  a[2] + (b[2] - a[2]) * share,
]
const css = ([r, g, b]: Colour, alpha = 1) => `rgba(${Math.round(r)},${Math.round(g)},${Math.round(b)},${alpha})`
const out = (share: number) => 1 - (1 - share) ** 3

/** A plane from above, on its way to the right. It is two units long. */
const PLANE =
  'M1 0C1 .07 .86 .12 .66 .13H.3L-.2 .93H-.4L-.14 .13L-.62 .1L-.84 .38H-1L-.9 0L-1 -.38H-.84L-.62 -.1L-.14 -.13L-.4 -.93H-.2L.3 -.13H.66C.86 -.12 1 -.07 1 0Z'

interface Name {
  picture: HTMLCanvasElement
  width: number
  height: number
  /** Room around it for what makes it stand out, in pixels. */
  edge: number
}

/** Draws the earth. Whatever stays the same from one picture to the next is painted once and kept. */
export class Painter {
  private readonly to: CanvasRenderingContext2D
  private readonly plane = new Path2D(PLANE)
  private colours: Colours
  private font: string
  /** How far the shade of the ball reaches, in radii. */
  private readonly shade: number
  private ratio = 1
  private ball?: { picture: HTMLCanvasElement; radius: number }
  private dots?: { picture: HTMLCanvasElement; radius: number; cell: number }
  private readonly names = new Map<string, Name>()
  /** The names that are written, or on their way out: on which side of their places, and how clearly. */
  private readonly written = new Map<string, { side: Side; shown: number; stays: boolean }>()
  private sinceArranged = Number.POSITIVE_INFINITY
  private rings: { at: Vec; age: number }[] = []
  /** Where names were written last, next to the middle of the ball. */
  private boxes: { name: string; box: Box }[] = []

  constructor(canvas: HTMLCanvasElement, colours: Colours, font: string, shade: number) {
    this.to = canvas.getContext('2d')!
    this.colours = colours
    this.font = font
    this.shade = shade
  }

  wear(colours: Colours, font: string) {
    this.colours = colours
    this.font = font
    this.forget()
  }
  resize(width: number, height: number, ratio: number) {
    const { canvas } = this.to
    canvas.width = Math.round(width * ratio)
    canvas.height = Math.round(height * ratio)
    this.ratio = ratio
    this.forget()
  }
  private forget() {
    this.ball = undefined
    this.dots = undefined
    this.names.clear()
    this.sinceArranged = Number.POSITIVE_INFINITY
  }

  /** Somebody landed there: a ring runs out over the ground. One at a time is enough. */
  land(at: Vec) {
    if (this.rings.every((ring) => ring.age > 1.1)) this.rings.push({ at, age: 0 })
  }
  /** Whose name is written there. */
  nameAt = (x: number, y: number) =>
    this.boxes.find(({ box: [left, top, right, bottom] }) => x >= left && x <= right && y >= top && y <= bottom)?.name

  paint(p: Picture) {
    const { to: c } = this
    const { canvas } = c
    c.setTransform(1, 0, 0, 1, 0, 0)
    c.clearRect(0, 0, canvas.width, canvas.height)
    c.setTransform(this.ratio, 0, 0, this.ratio, this.ratio * p.x, this.ratio * p.y)
    const radius = p.radius * p.view.zoom
    /** Lines and marks do not grow with the zoom, or a closer look would show no more than before. */
    const mark = Math.max(p.radius / 340, 0.55) * Math.sqrt(p.view.zoom)
    const turned = facing(p.view.lng, p.view.lat)
    this.paintBall(radius)
    this.paintLand(p.view, radius)
    this.paintRings(turned, radius, mark, p.seconds)
    this.paintWays(p.fleet, turned, radius, mark)
    this.paintPlaces(p, turned, radius, mark)
    this.paintPlanes(p.fleet, turned, radius, mark)
    this.clear(p)
    this.paintNames(p, turned, radius, mark)
  }

  /** What stands above the ball would be hard to read with ways running through it, so they fade out there. */
  private clear({ x, y, room: [, top], scale }: Picture) {
    if (top <= 0) return
    const c = this.to
    const end = top + 30 * scale
    const gradient = c.createLinearGradient(0, -y, 0, end - y)
    gradient.addColorStop(clamp((top - 20 * scale) / end, 0, 1), 'rgba(0,0,0,.95)')
    gradient.addColorStop(top / end, 'rgba(0,0,0,.45)')
    gradient.addColorStop(1, 'rgba(0,0,0,0)')
    c.globalCompositeOperation = 'destination-out'
    c.fillStyle = gradient
    c.fillRect(-x, -y, c.canvas.width / this.ratio, end)
    c.globalCompositeOperation = 'source-over'
  }

  /** Porcelain, with the light from the upper left, and the shade it throws on what is behind it. */
  private paintBall(radius: number) {
    const needed = Math.min(LARGEST, radius * this.ratio)
    if (!this.ball || this.ball.radius < needed || this.ball.radius > needed * 1.6) {
      const wanted = Math.ceil(needed * SPARE)
      const { paper, land } = this.colours
      const shade = (share: number, alpha = 1) => css(mix(paper, land, share), alpha)
      const picture = sheet(wanted * 3, wanted * 3)
      const c = picture.getContext('2d')!
      c.translate(wanted * 1.5, wanted * 1.5)
      c.scale(wanted, wanted)
      const round = (size: number, light: number[], stops: [number, string][], x = 0, y = 0) => {
        const [fx, fy, fr, tx, ty, tr] = light
        const gradient = c.createRadialGradient(fx, fy, fr, tx, ty, tr)
        for (const [at, colour] of stops) gradient.addColorStop(at, colour)
        c.fillStyle = gradient
        c.beginPath()
        c.arc(x, y, size, 0, TAU)
        c.fill()
      }
      // The shade lies further down and to the right than the ball, away from the light.
      const [sx, sy] = [0.18 * (this.shade - 1), 0.3 * (this.shade - 1)]
      round(
        this.shade,
        [sx, sy, 0.9, sx, sy, this.shade],
        [
          [0, css(land, 0.3)],
          [0.22, css(land, 0.14)],
          [0.55, css(land, 0.045)],
          [1, css(land, 0)],
        ],
        sx,
        sy,
      )
      round(
        1,
        [-0.38, -0.46, 0.05, -0.1, -0.12, 1.16],
        [
          [0, shade(0)],
          [0.42, shade(0.035)],
          [0.74, shade(0.13)],
          [0.93, shade(0.3)],
          [1, shade(0.4)],
        ],
      )
      // And what comes back at the edge.
      round(
        1,
        [0, 0, 0.88, 0, 0, 1],
        [
          [0, css(paper, 0)],
          [1, css(paper, 0.6)],
        ],
      )
      this.ball = { picture, radius: wanted }
    }
    const size = radius * 3
    this.to.drawImage(this.ball.picture, -size / 2, -size / 2, size, size)
  }

  private paintLand(view: View, radius: number) {
    if (!this.dots || this.dots.radius < radius || this.dots.radius > radius * 1.6) {
      const { paper, land } = this.colours
      const size = (i: number) => radius * SPARE * DOT * (0.42 + 0.66 * ((i + 0.5) / DEPTHS)) * this.ratio
      const cell = Math.ceil(size(DEPTHS)) + 4
      const picture = sheet(cell * DEPTHS, cell)
      const c = picture.getContext('2d')!
      for (let i = 0; i < DEPTHS; i++) {
        c.fillStyle = css(mix(paper, land, 0.42 + 0.58 * Math.min(1, ((i + 0.5) / DEPTHS) * 1.45)))
        c.beginPath()
        c.arc(cell * (i + 0.5), cell / 2, size(i) / 2, 0, TAU)
        c.fill()
      }
      this.dots = { picture, radius: radius * SPARE, cell }
    }
    const { picture, cell } = this.dots
    const grown = (radius / this.dots.radius) * (cell / this.ratio)
    const c = this.to
    // The same as facing(), written out: this runs for every dot in every picture.
    const [a, b] = [(view.lng * Math.PI) / 180, (view.lat * Math.PI) / 180]
    const [ca, sa, cb, sb] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b)]
    for (const [x, y, z] of LAND) {
      const near = x * ca + y * sa
      const towards = near * cb + z * sb
      if (towards < 0.03) continue
      const depth = Math.min(DEPTHS - 1, Math.floor(towards * DEPTHS))
      c.drawImage(
        picture,
        cell * depth,
        0,
        cell,
        cell,
        (y * ca - x * sa) * radius - grown / 2,
        (near * sb - z * cb) * radius - grown / 2,
        grown,
        grown,
      )
    }
  }

  private paintRings(turned: (v: Vec) => Vec, radius: number, mark: number, seconds: number) {
    const c = this.to
    this.rings = this.rings.filter((ring) => (ring.age += seconds) < 1.9)
    for (const { at, age } of this.rings) {
      const share = age / 1.9
      c.beginPath()
      circleAround(at, 0.03 + 0.27 * out(share)).forEach((v, i) => {
        const [x, y] = turned(v)
        if (i) c.lineTo(x * radius, y * radius)
        else c.moveTo(x * radius, y * radius)
      })
      c.closePath()
      c.fillStyle = css(this.colours.way)
      c.strokeStyle = css(this.colours.way)
      c.globalAlpha = 0.09 * (1 - share)
      c.fill()
      c.globalAlpha = 0.8 * (1 - share)
      c.lineWidth = mark * (2.6 - 1.6 * share)
      c.stroke()
    }
    c.globalAlpha = 1
  }

  /** The whole way faintly, and the last stretch behind the plane brightly. */
  private paintWays(fleet: Fleet, turned: (v: Vec) => Vec, radius: number, mark: number) {
    const c = this.to
    const { way } = this.colours
    c.lineJoin = 'round'
    c.lineCap = 'round'
    c.strokeStyle = css(way)
    c.lineWidth = 1.5 * mark
    // There and back is one way.
    const drawn = new Set<string>()
    for (const plane of fleet.planes) {
      const pair = [plane.source, plane.target].sort().join('|')
      if (drawn.has(pair)) continue
      drawn.add(pair)
      c.globalAlpha = plane.shown * (0.07 + 0.2 * plane.bright)
      c.beginPath()
      let on = false
      for (const v of plane.path) {
        const at = turned(v)
        const hidden = isBehind(at)
        if (!hidden && on) c.lineTo(at[0] * radius, at[1] * radius)
        else if (!hidden) c.moveTo(at[0] * radius, at[1] * radius)
        on = !hidden
      }
      c.stroke()
    }
    const clear = css(way, 0)
    const soft = css(way, 0.7)
    const full = css(way)
    for (const plane of fleet.planes) {
      const strength = plane.shown * (0.1 + 0.9 * plane.bright)
      const [from, till] = [Math.max(0, plane.gone - plane.trail), clamp(plane.gone, 0, 1)]
      if (till <= from || strength <= 0) continue
      let points: [number, number, number][] = []
      for (let i = 0; i <= 20; i++) {
        const v = turned(along(plane.path, from + ((till - from) * i) / 20))
        if (isBehind(v)) points = []
        else points.push([v[0] * radius, v[1] * radius, i / 20])
      }
      if (points.length < 3) continue
      const [[x0, y0], [x1, y1]] = [points[0], points[points.length - 1]]
      const gradient = c.createLinearGradient(x0, y0, x1, y1)
      gradient.addColorStop(0, clear)
      gradient.addColorStop(0.55, soft)
      gradient.addColorStop(1, full)
      c.fillStyle = gradient
      c.globalAlpha = strength
      // It gets wider towards the plane, so it is an area and not a line.
      const left: [number, number][] = []
      const right: [number, number][] = []
      points.forEach(([x, y, share], i) => {
        const a = points[Math.max(0, i - 1)]
        const b = points[Math.min(points.length - 1, i + 1)]
        const [dx, dy] = [b[0] - a[0], b[1] - a[1]]
        const wide = (mark * 1.9 * (0.2 + 0.8 * share)) / (Math.hypot(dx, dy) || 1)
        left.push([x - dy * wide, y + dx * wide])
        right.push([x + dy * wide, y - dx * wide])
      })
      c.beginPath()
      for (const [x, y] of [...left, ...right.reverse()]) c.lineTo(x, y)
      c.closePath()
      c.fill()
    }
    c.globalAlpha = 1
  }

  private paintPlanes(fleet: Fleet, turned: (v: Vec) => Vec, radius: number, mark: number) {
    const c = this.to
    c.fillStyle = css(this.colours.way)
    c.strokeStyle = css(this.colours.paper)
    c.lineJoin = 'round'
    c.lineWidth = 0.44
    for (const plane of fleet.planes) {
      if (plane.gone < 0 || plane.gone >= 1) continue
      const [x, y, near] = turned(along(plane.path, plane.gone))
      if (isBehind([x, y, near])) continue
      const [x0, y0] = turned(along(plane.path, plane.gone - 0.01))
      const [x1, y1] = turned(along(plane.path, plane.gone + 0.01))
      // It comes out of the ground and goes back into it.
      const size = 8.6 * mark * clamp(Math.min(plane.gone, 1 - plane.gone) * 25, 0.2, 1)
      c.globalAlpha = plane.shown * (0.12 + 0.88 * plane.bright)
      c.save()
      c.translate(x * radius, y * radius)
      c.rotate(Math.atan2(y1 - y0, x1 - x0))
      c.scale(size, size)
      c.stroke(this.plane)
      c.fill(this.plane)
      c.restore()
    }
    c.globalAlpha = 1
  }

  private paintPlaces(p: Picture, turned: (v: Vec) => Vec, radius: number, mark: number) {
    const c = this.to
    const { paper, ink, way } = this.colours
    for (const place of p.places) {
      const [x, y, near] = turned(place.at)
      if (near < 0.05) continue
      const chosen = place.name === p.focus
      const size = mark * (chosen ? 7 : place.name === p.over ? 6.2 : 3.6 + 1.6 * Math.sqrt(place.weight))
      c.globalAlpha = Math.min(1, (near - 0.05) * 6)
      c.beginPath()
      c.arc(x * radius, y * radius, size, 0, TAU)
      c.fillStyle = css(paper)
      c.fill()
      c.lineWidth = mark * (chosen ? 3.4 : 2)
      c.strokeStyle = css(chosen ? way : ink)
      c.stroke()
    }
    c.globalAlpha = 1
  }

  private paintNames(p: Picture, turned: (v: Vec) => Vec, radius: number, mark: number) {
    const c = this.to
    const gap = 11 * mark
    const flown = new Set(
      p.fleet.planes.flatMap((plane) =>
        !plane.over && (plane.source === p.focus || plane.target === p.focus) ? [plane.source, plane.target] : [],
      ),
    )
    this.sinceArranged += p.seconds
    const due = this.sinceArranged > 0.2 || p.calm || (p.over !== undefined && !this.written.has(p.over))
    const ways = due ? waysAt(p.fleet, turned, radius) : undefined
    const spots = new Map<string, Spot>()
    const wanted: Spot[] = []
    for (const place of p.places) {
      const [x, y, near] = turned(place.at)
      const important = place.name === p.focus || place.name === p.over
      if (near < 0.05) continue
      const { width, height } = this.name(place.name, important, p.scale)
      const weight = place.weight + (place.name === p.focus ? 20 : place.name === p.over ? 10 : 0)
      const spot = {
        name: place.name,
        x: x * radius,
        y: y * radius,
        width,
        height,
        weight,
        ways: ways?.get(place.name),
      }
      spots.set(place.name, spot)
      // Around one place only those matter that somebody flies to from there.
      if (important || (near > 0.28 && (!flown.size || flown.has(place.name)))) wanted.push(spot)
    }
    if (due) {
      this.sinceArranged = 0
      const [left, top, right, bottom] = p.room
      const room: Box = [left - p.x, top - p.y, right - p.x, bottom - p.y]
      const before = new Map([...this.written].filter(([, w]) => w.stays).map(([name, w]) => [name, w.side]))
      const sides = arrange(wanted, before, room, gap)
      for (const [name, was] of this.written) was.stays = sides.has(name)
      for (const [name, side] of sides) {
        const was = this.written.get(name)
        // On another side it begins anew, as it would jump there otherwise.
        if (was?.side !== side) this.written.set(name, { side, shown: 0, stays: true })
      }
    }
    this.boxes = []
    for (const [name, now] of this.written) {
      const spot = spots.get(name)
      now.shown = p.calm ? (now.stays ? 1 : 0) : clamp(now.shown + (now.stays ? p.seconds : -p.seconds) * 4, 0, 1)
      if (!spot || (now.shown === 0 && !now.stays)) this.written.delete(name)
      if (!spot || now.shown === 0) continue
      const box = boxAt(spot, now.side, gap)
      this.boxes.push({ name, box })
      const [x, y] = box
      const { picture, edge } = this.name(name, name === p.focus || name === p.over, p.scale)
      c.globalAlpha = now.shown
      c.drawImage(picture, x - edge, y - edge, picture.width / this.ratio, picture.height / this.ratio)
    }
    c.globalAlpha = 1
  }

  /** A name, written once. What matters most now is on a dark label, everything else on a breath of paper. */
  private name(text: string, chosen: boolean, scale: number): Name {
    const key = `${chosen}|${text}`
    let name = this.names.get(key)
    if (name) return name
    const { paper, ink } = this.colours
    const picture = sheet(1, 1)
    const c = picture.getContext('2d')!
    const size = (chosen ? 15 : 13.5) * scale
    const font = `600 ${size}px ${this.font}`
    c.font = font
    const inner = c.measureText(text).width
    const [width, height] = chosen ? [inner + size * 1.3, size * 1.85] : [inner + 2, size * 1.3]
    const edge = size * 0.8
    picture.width = Math.ceil((width + edge * 2) * this.ratio)
    picture.height = Math.ceil((height + edge * 2) * this.ratio)
    c.scale(this.ratio, this.ratio)
    c.translate(edge, edge)
    c.font = font
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    if (chosen) {
      c.fillStyle = css(ink)
      c.beginPath()
      c.roundRect(0, 0, width, height, height / 2)
      c.fill()
    } else {
      // Only the shadow of the letters lands in the picture. They themselves are far to the left of it.
      const away = picture.width + width
      c.shadowColor = css(paper)
      c.shadowBlur = size * 0.5 * this.ratio
      c.shadowOffsetX = away * this.ratio
      for (let i = 0; i < 5; i++) c.fillText(text, width / 2 - away, height / 2)
      c.shadowColor = 'transparent'
    }
    c.fillStyle = css(chosen ? paper : ink)
    c.fillText(text, width / 2, height / 2 + size * 0.04)
    name = { picture, width, height, edge }
    this.names.set(key, name)
    return name
  }
}

function sheet(width: number, height: number) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return canvas
}

/** Next to each place, the ways that planes take from there and to there, as far as its name could reach. */
function waysAt(fleet: Fleet, turned: (v: Vec) => Vec, radius: number): Map<string, Point[][]> {
  const ways = new Map<string, Point[][]>()
  const seen = new Set<string>()
  for (const { source, target, path, bright, over } of fleet.planes) {
    const pair = `${source}|${target}`
    if (over || bright < 0.5 || seen.has(pair)) continue
    seen.add(pair)
    const ends: [string, Vec[]][] = [
      [source, path.slice(0, 12)],
      [target, path.slice(-12)],
    ]
    for (const [name, stretch] of ends) {
      const visible = stretch.map(turned).filter((v) => !isBehind(v))
      ways.set(name, [...(ways.get(name) ?? []), visible.map(([x, y]): Point => [x * radius, y * radius])])
    }
  }
  return ways
}

/** Where a plane is that has come that far. */
export function along(path: readonly Vec[], share: number): Vec {
  const at = clamp(share, 0, 1) * STEPS
  const step = Math.min(STEPS - 1, Math.floor(at))
  const [a, b, rest] = [path[step], path[step + 1], at - step]
  return [a[0] + (b[0] - a[0]) * rest, a[1] + (b[1] - a[1]) * rest, a[2] + (b[2] - a[2]) * rest]
}
