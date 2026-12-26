import { layout as dagre, Graph } from '@dagrejs/dagre'
import {
  forceCollide,
  forceLink,
  forceManyBody,
  forceSimulation,
  forceX,
  forceY,
  type SimulationNodeDatum,
} from 'd3-force'
import { tree as d3Tree, type HierarchyNode, hierarchy } from 'd3-hierarchy'

/**
 * Works out where things go that are connected with each other. Plain functions: sizes in,
 * positions out. The same input always gives the same picture.
 */

/**
 * layers - from causes to effects, or step by step: everything points the same way
 * tree   - who belongs to whom: an organisation, a breakdown, folders
 * radial - the same around a centre
 * force  - a network without a direction
 * circle - all on a ring, when there are few and any of them may be connected
 */
export type LayoutKind = 'layers' | 'tree' | 'radial' | 'force' | 'circle'

export interface LayoutOptions {
  /** 'layers' by default. */
  kind?: LayoutKind
  /** Which way layers and trees grow. 'down' by default. */
  direction?: 'down' | 'right'
  /** The space there is. Things move apart or together to fill it; they keep their own size. */
  width?: number
  height?: number
  /** Without a size to fill: how wide it should be for its height. A network is spread accordingly. */
  aspect?: number
  /** Room between neighbours, and from one level to the next. */
  gap?: number
  levelGap?: number
  /** Lines between layers end this far before what they lead to. The head of an arrow goes there. */
  tip?: number
}

export interface LayoutNode {
  id: string
  width: number
  height: number
  /** Links end at a circle instead of a box. */
  round?: boolean
}

export interface LayoutLink {
  source: string
  target: string
  /** Room for a label in the middle. */
  width?: number
  height?: number
}

export interface Point {
  x: number
  y: number
}

export interface Layout {
  width: number
  height: number
  /** The middle of each node, in the order they were given. */
  nodes: Point[]
  /** In the order they were given. Null where one end does not exist. x and y are the place for a label. */
  links: ({ path: string; x: number; y: number } | null)[]
}

/** More than this takes too long, and nobody can read it. */
export const MOST_NODES = 300
export const MOST_LINKS = 900

interface Placed extends LayoutNode, Point {}
interface Tied {
  from: Placed
  to: Placed
  link: LayoutLink
  /** Where the layout itself wants it to pass. */
  via?: Point[]
  /** One of these points: the place for its label. */
  label?: Point
  /** Those of them where it has all the room it wants, so it need not pass there exactly. */
  loose?: Point[]
}
type Place = (
  nodes: Placed[],
  links: Tied[],
  o: Required<Pick<LayoutOptions, 'gap' | 'levelGap'>> & LayoutOptions,
) => void

export function layout(given: LayoutNode[], ties: LayoutLink[], options: LayoutOptions = {}): Layout {
  if (given.length > MOST_NODES || ties.length > MOST_LINKS)
    throw new Error(`layout() takes at most ${MOST_NODES} nodes and ${MOST_LINKS} links`)
  const nodes = given.map((n): Placed => ({ ...n, x: 0, y: 0 }))
  if (nodes.length === 0)
    return { width: options.width ?? 0, height: options.height ?? 0, nodes: [], links: ties.map(() => null) }
  const byId = new Map(nodes.map((n) => [n.id, n]))
  const tied = ties.map((link): Tied | null => {
    const from = byId.get(link.source)
    const to = byId.get(link.target)
    return from && to ? { from, to, link } : null
  })
  const links = tied.filter((t) => t !== null)
  const kind = options.kind ?? 'layers'
  const o = {
    ...options,
    gap: options.gap ?? (kind === 'force' ? 28 : 20),
    levelGap: options.levelGap ?? 48,
  }
  KINDS[kind](nodes, links, o)
  const size = fit(nodes, links, o, kind === 'force' || kind === 'circle' || kind === 'radial')
  const direction = o.direction ?? 'down'
  const draw = kind === 'layers' ? layered(nodes, links, direction, o.tip) : drawer(nodes, links, kind, direction)
  return {
    ...size,
    nodes: nodes.map(({ x, y }) => ({ x: round(x), y: round(y) })),
    links: tied.map((t) => t && draw(t)),
  }
}

// --- Where things go ---------------------------------------------------------------------

const KINDS: Record<LayoutKind, Place> = {
  layers(nodes, links, o) {
    const g = new Graph({ multigraph: true })
    g.setGraph({
      rankdir: o.direction === 'right' ? 'LR' : 'TB',
      nodesep: o.gap,
      edgesep: o.gap / 2,
      ranksep: o.levelGap,
    })
    for (const n of nodes) g.setNode(n.id, { width: n.width, height: n.height })
    const right = o.direction === 'right'
    links.forEach(({ from, to, link }, i) => {
      const size = { width: link.width ?? 0, height: link.height ?? 0 }
      // What leads to itself turns beside it, and needs room there.
      if (from === to) size[right ? 'height' : 'width'] += 10 + (o.tip ?? 0)
      g.setEdge(from.id, to.id, { ...size, labelpos: 'c' }, String(i))
    })
    dagre(g)
    for (const n of nodes) {
      const at = g.node(n.id) as Point
      n.x = at.x
      n.y = at.y
    }
    const across = right ? 'y' : 'x'
    const level = right ? 'x' : 'y'
    /** Between two layers there are only lines and labels, one for each link that passes. */
    const between = new Map<number, { t: Tied; at: Point; wish: number; size: number }[]>()
    const taken = new Set(nodes.map((n) => Math.round(n[level])))
    links.forEach((t, i) => {
      const { points, x, y } = g.edge(t.from.id, t.to.id, String(i)) as Point & { points: Point[] }
      const via = t.from === t.to ? [{ x, y }] : points.slice(1, -1)
      t.via = via
      t.label = via[via.length >> 1]
      via.forEach((at, k) => {
        const where = Math.round(at[level])
        if (taken.has(where)) return
        const wish = ((via[k - 1] ?? t.from)[across] + (via[k + 1] ?? t.to)[across]) / 2
        const size = (at === t.label ? (right ? t.link.height : t.link.width) : 0) ?? 0
        const list = between.get(where) ?? []
        between.set(where, [...list, { t, at, wish, size }])
      })
    })
    // dagre crosses more of them than it has to. They all go as straight as the others allow.
    for (const list of between.values()) {
      list.sort((a, b) => a.wish - b.wish)
      const at = spread(list, o.gap / 2)
      list.forEach((l, i) => {
        l.at[across] = at[i]
        if (!l.size && Math.abs(at[i] - l.wish) < 1) l.t.loose = [...(l.t.loose ?? []), l.at]
      })
    }
    // The mirror image is as good. Take the one that keeps the order in which things were given.
    let kept = 0
    nodes.forEach((n, i) => {
      const next = nodes.slice(i + 1).find((m) => m[level] === n[level])
      if (next) kept += Math.sign(next[across] - n[across])
    })
    if (kept < 0) for (const p of [...nodes, ...links.flatMap((t) => t.via ?? [])]) p[across] = -p[across]
  },

  tree(nodes, links, o) {
    const right = o.direction === 'right'
    const across = (n: Placed) => (right ? n.height : n.width)
    const along = (n: Placed) => (right ? n.width : n.height)
    const root = asTree(nodes, links)
    // Every level is as deep as its largest node.
    const depth: number[] = []
    root.each((n) => (depth[n.depth] = Math.max(depth[n.depth] ?? 0, n.data ? along(n.data) : 0)))
    const start = depth.map((_, i) => depth.slice(0, i).reduce((sum, d) => sum + d + (d ? o.levelGap : 0), 0))
    const placed = d3Tree<Placed | null>()
      .nodeSize([1, 1])
      .separation((a, b) => {
        const [l, r] = [a, b].map((n) => (n.data ? across(n.data) : 0))
        return (l + r) / 2 + (a.parent === b.parent ? o.gap : o.gap * 1.6)
      })(root)
    placed.each((n) => {
      if (!n.data) return
      const level = start[n.depth] + depth[n.depth] / 2
      n.data.x = right ? level : n.x
      n.data.y = right ? n.x : level
    })
  },

  radial(nodes, links, o) {
    const root = asTree(nodes, links)
    const largest = Math.max(...nodes.map((n) => Math.max(n.width, n.height)))
    const levels = root.height - (root.data ? 0 : 1)
    // Wide enough for the fullest ring, and for the way from one ring to the next.
    const counts: number[] = []
    root.each((n) => (counts[n.depth] = (counts[n.depth] ?? 0) + 1))
    const step = Math.max(
      largest + o.levelGap * 0.6,
      ...counts.map((n, d) => (d ? (n * (largest + o.gap)) / (2 * Math.PI * d) : 0)),
    )
    const placed = d3Tree<Placed | null>()
      .size([2 * Math.PI, 1])
      .separation((a, b) => (a.parent === b.parent ? 1 : 1.6) / Math.max(1, a.depth))(root)
    placed.each((n) => {
      if (!n.data) return
      const r = step * (n.depth - (root.data ? 0 : levels > 0 ? 0.4 : 0))
      n.data.x = r * Math.sin(n.x)
      n.data.y = -r * Math.cos(n.x)
    })
  },

  circle(nodes, _, o) {
    const around = nodes.reduce((sum, n) => sum + Math.max(n.width, n.height) + o.gap, 0)
    const r = nodes.length > 1 ? Math.max(around / (2 * Math.PI), 40) : 0
    nodes.forEach((n, i) => {
      const angle = (i / nodes.length) * 2 * Math.PI
      n.x = r * Math.sin(angle)
      n.y = -r * Math.cos(angle)
    })
  },

  force(nodes, links, o) {
    const bodies = nodes.map((n): SimulationNodeDatum & { of: Placed; r: number } => ({
      of: n,
      r: n.round ? n.width / 2 : Math.hypot(n.width, n.height) / 2.3,
    }))
    const body = new Map(bodies.map((b) => [b.of, b]))
    const ends = links
      .filter((l) => l.from !== l.to)
      .map((l) => ({
        source: body.get(l.from)!,
        target: body.get(l.to)!,
        room: Math.max(l.link.width ?? 0, o.levelGap),
      }))
    const wide = Math.min(3, Math.max(1 / 3, o.aspect ?? (o.width && o.height ? o.width / o.height : 1.4)))
    const simulation = forceSimulation(bodies)
      .force('charge', forceManyBody().strength(-220).distanceMax(600))
      .force(
        'link',
        forceLink(ends).distance(
          (l) => (l.source as (typeof bodies)[0]).r + (l.target as (typeof bodies)[0]).r + l.room,
        ),
      )
      .force('collide', forceCollide<(typeof bodies)[0]>((b) => b.r + o.gap / 2).iterations(2))
      .force('x', forceX(0).strength(0.05 / wide))
      .force('y', forceY(0).strength(0.05 * wide))
      .stop()
    simulation.tick(nodes.length > 200 ? 160 : 300)
    for (const b of bodies) {
      b.of.x = b.x!
      b.of.y = b.y!
    }
  },
}

/**
 * Positions as close to the wishes as possible, in their order and without overlaps: whoever
 * gets in each other's way forms a block that sits where its members want to be on average.
 */
function spread(list: { wish: number; size: number }[], gap: number): number[] {
  let start = 0
  const starts = list.map(({ size }, i) => (start += i ? (list[i - 1].size + size) / 2 + gap : 0))
  const blocks: { sum: number; count: number }[] = []
  list.forEach(({ wish }, i) => {
    let block = { sum: wish - starts[i], count: 1 }
    for (;;) {
      const last = blocks.at(-1)
      if (!last || last.sum / last.count <= block.sum / block.count) break
      blocks.pop()
      block = { sum: block.sum + last.sum, count: block.count + last.count }
    }
    blocks.push(block)
  })
  const at = blocks.flatMap(({ sum, count }) => Array<number>(count).fill(sum / count))
  return at.map((p, i) => p + starts[i])
}

/** Everything under its first parent. What has none, or is in a circle, comes below an invisible root. */
function asTree(nodes: Placed[], links: Tied[]): HierarchyNode<Placed | null> {
  const parent = new Map<Placed, Placed>()
  const kids = new Map<Placed | null, Placed[]>()
  const leadsBack = (from: Placed, to: Placed) => {
    for (let n: Placed | undefined = from; n; n = parent.get(n)) if (n === to) return true
    return false
  }
  for (const { from, to } of links) if (!parent.has(to) && !leadsBack(from, to)) parent.set(to, from)
  for (const n of nodes) {
    const p = parent.get(n) ?? null
    kids.get(p)?.push(n) ?? kids.set(p, [n])
  }
  const tops = kids.get(null)!
  return hierarchy<Placed | null>(tops.length === 1 ? tops[0] : null, (n) => kids.get(n))
}

// --- Into the space there is -------------------------------------------------------------------

/** Moves the picture to where it starts at 0, and stretches or squeezes the distances to the size asked for. */
function fit(nodes: Placed[], links: Tied[], o: LayoutOptions, even: boolean): { width: number; height: number } {
  const points = links.flatMap((l) => l.via ?? [])
  const labels = links.flatMap(({ label: at, link }) => (at ? [{ at, width: link.width, height: link.height }] : []))
  const axes = (['x', 'y'] as const).map((axis) => {
    const half = (n: { width?: number; height?: number }) => ((axis === 'x' ? n.width : n.height) ?? 0) / 2
    const reach = (s: number) => {
      let least = Infinity
      let most = -Infinity
      for (const n of nodes) {
        least = Math.min(least, n[axis] * s - half(n))
        most = Math.max(most, n[axis] * s + half(n))
      }
      for (const p of points) {
        least = Math.min(least, p[axis] * s)
        most = Math.max(most, p[axis] * s)
      }
      for (const l of labels) {
        least = Math.min(least, l.at[axis] * s - half(l))
        most = Math.max(most, l.at[axis] * s + half(l))
      }
      return { least, size: most - least }
    }
    const wanted = axis === 'x' ? o.width : o.height
    /** How far to stretch the distances, so that with the nodes at the edges it is as large as wanted. */
    let scale = 1
    if (wanted) {
      let [low, high] = [0, 4]
      for (let i = 0; i < 40; i++) {
        scale = (low + high) / 2
        if (reach(scale).size > wanted) high = scale
        else low = scale
      }
    }
    return { axis, reach, wanted, scale }
  })
  // A network or a ring must not become flat, so both directions change alike.
  const known = axes.filter((a) => a.wanted)
  const same = even && known.length ? Math.min(...known.map((a) => a.scale)) : undefined
  // A tree in a wide space may spread out, but levels a screen apart are hard to follow.
  const [width, height] = axes.map(({ axis, reach, wanted, scale }) => {
    const s = same ?? Math.min(scale, 2.5)
    const { least, size } = reach(s)
    const move = -least + (wanted && wanted > size ? (wanted - size) / 2 : 0)
    for (const n of nodes) n[axis] = n[axis] * s + move
    for (const p of points) p[axis] = p[axis] * s + move
    return Math.round(Math.max(size, wanted ?? 0) * 100) / 100
  })
  return { width, height }
}

// --- Lines between them -----------------------------------------------------------------------

function drawer(nodes: Placed[], links: Tied[], kind: LayoutKind, direction: 'down' | 'right') {
  /** Several links between the same two would lie on top of each other. */
  const together = new Map<string, Tied[]>()
  const pair = ({ from, to }: Tied) => (from.id < to.id ? `${from.id}\n${to.id}` : `${to.id}\n${from.id}`)
  for (const t of links) together.get(pair(t))?.push(t) ?? together.set(pair(t), [t])
  const centre = {
    x: nodes.reduce((sum, n) => sum + n.x, 0) / nodes.length,
    y: nodes.reduce((sum, n) => sum + n.y, 0) / nodes.length,
  }

  return (t: Tied): { path: string; x: number; y: number } => {
    const { from, to } = t
    if (from === to) return loop(from)
    const ahead =
      direction === 'right'
        ? to.x - from.x > (to.width + from.width) / 2
        : to.y - from.y > (to.height + from.height) / 2
    if (kind === 'tree' && ahead) return step(from, to, direction)
    const all = together.get(pair(t))!
    const aside = (all.indexOf(t) - (all.length - 1) / 2) * 0.35
    if (kind !== 'circle' && !aside) return along([edge(from, to), edge(to, from)])
    // Seen from the same end, whichever way it points. So there and back lie on two sides.
    const [a, b] = from.id < to.id ? [from, to] : [to, from]
    const m = middle(from, to)
    const inwards = kind === 'circle' ? 0.35 : 0
    return curve(from, to, {
      x: m.x + (centre.x - m.x) * inwards - (b.y - a.y) * aside,
      y: m.y + (centre.y - m.y) * inwards + (b.x - a.x) * aside,
    })
  }
}

/**
 * Between layers: out of the side that faces the next one, side by side with the others there,
 * straight past the nodes of a layer in between, and into the facing side of the target.
 */
function layered(nodes: Placed[], links: Tied[], direction: 'down' | 'right', tip = 0) {
  const right = direction === 'right'
  const [main, cross] = right ? (['x', 'y'] as const) : (['y', 'x'] as const)
  const [deep, wide] = right ? (['width', 'height'] as const) : (['height', 'width'] as const)
  const point = (m: number, c: number): Point => (right ? { x: m, y: c } : { x: c, y: m })

  /** How far a layer reaches from its middle: as far as its largest node. */
  const layers: { at: number; half: number }[] = []
  for (const n of nodes) {
    const same = layers.find((l) => Math.abs(l.at - n[main]) < 0.5)
    if (same) same.half = Math.max(same.half, n[deep] / 2)
    else layers.push({ at: n[main], half: n[deep] / 2 })
  }
  layers.sort((a, b) => a.at - b.at)
  const reach = (at: number) => layers.find((l) => Math.abs(l.at - at) < 0.5)?.half ?? 0
  /** Before a layer, lines run straight ahead for so long. Otherwise the head of an arrow lies beside its line. */
  const rooms = layers.slice(1).map((l, i) => l.at - l.half - (layers[i].at + layers[i].half))
  const straight = tip || Math.max(0, Math.min(12, ...rooms.map((r) => r / 4)))

  /** One end of a link: which side it is on, and where on that side. */
  interface End {
    node: Placed
    side: 1 | -1
    next: Point
    /** The link arrives here. */
    head: boolean
    off: number
  }
  const sides = new Map<string, End[]>()
  const end = (node: Placed, next: Point, head: boolean): End => {
    const e: End = { node, side: next[main] >= node[main] ? 1 : -1, next, head, off: 0 }
    const key = `${e.side} ${node.id}`
    sides.get(key)?.push(e) ?? sides.set(key, [e])
    return e
  }
  const ends = new Map(
    links
      .filter((t) => t.from !== t.to)
      .map((t) => [t, [end(t.from, t.via?.[0] ?? t.to, false), end(t.to, t.via?.at(-1) ?? t.from, true)] as const]),
  )
  for (const list of sides.values()) {
    const { node } = list[0]
    const room = node[wide] * (node.round ? 0.5 : 0.7)
    const apart = (n: number) => Math.min(Math.max(10, tip), room / Math.max(1, n - 1))
    // Heads are about three quarters as wide as they are long. If they would lie on each other, they become one.
    const heads = apart(list.length) < tip * 0.75 ? list.filter((e) => e.head) : []
    const places = list.filter((e) => !heads.includes(e)).map((e) => [e])
    if (heads.length) places.push(heads)
    const wish = (place: End[]) => place.reduce((sum, e) => sum + e.next[cross], 0) / place.length
    places.sort((a, b) => wish(a) - wish(b))
    places.forEach((place, i) => {
      for (const e of place) e.off = (i - (places.length - 1) / 2) * apart(places.length)
    })
  }
  /** Where the line ends, and from where on it may turn. */
  const out = ({ node, side, off, head }: End): Point[] => {
    const own = (node.round ? Math.sqrt((node.width / 2) ** 2 - off ** 2) : node[deep] / 2) + (head ? tip : 0)
    const free = reach(node[main]) + (head ? straight : 0)
    const c = node[cross] + off
    return [point(node[main] + side * own, c), ...(free - own > 1 ? [point(node[main] + side * free, c)] : [])]
  }

  /** Back to where it comes from, on a side where no other lines are. It turns at its label. */
  const back = ({ from: n, label }: Tied): { path: string; x: number; y: number } => {
    const side = label![cross] < n[cross] ? -1 : 1
    const off = Math.min(Math.max(10, tip), n[deep] / 4)
    const own = n.round ? Math.sqrt((n.width / 2) ** 2 - off ** 2) : n[wide] / 2
    const far = Math.max(own + tip + 6, Math.abs(label![cross] - n[cross]))
    const at = (m: number, c: number) => point(n[main] + m, n[cross] + side * c)
    // A curve only gets three quarters of the way to where it is pulled.
    const pull = own + (far - own - tip / 8) / 0.75
    const { x, y } = at(0, far)
    return {
      path: `M${say(at(-off, own))} C${say(at(-off, pull), at(off, pull), at(off, own + tip))}`,
      x: round(x),
      y: round(y),
    }
  }

  /** The letters of all labels. They fill about two thirds of the height. */
  const letters = links.flatMap((t) => {
    const { width, height } = t.link
    return t.label && width && height ? [{ of: t, ...t.label, width, height: height * 0.65 }] : []
  })

  return (t: Tied): { path: string; x: number; y: number } => {
    const both = ends.get(t)
    if (!both) return back(t)
    const [from, to] = both
    const between = (t.via ?? []).flatMap((p) => {
      const half = reach(p[main])
      return half
        ? [point(p[main] - from.side * (half + straight), p[cross]), point(p[main] + from.side * half, p[cross])]
        : [p]
    })
    const marks = [...out(from), ...between, ...out(to).toReversed()]
    // Labels stay in the middle between the layers. Without one, a line turns in the middle of the part that may.
    const points = marks.map((p, i) => {
      if (!t.via?.includes(p) || (p === t.label && t.link.height)) return p
      return t.loose?.includes(p)
        ? middle(marks[i - 1], marks[i + 1])
        : point(p[main] - (from.side * straight) / 2, p[cross])
    })
    const label = points[marks.indexOf(t.label!)] ?? t.label ?? middle(points[0], points.at(-1)!)
    // Squeezed into too little space, layers may touch. Then the shortest way has to do.
    if (points.some((p, i) => i && (p[main] - points[i - 1][main]) * from.side <= 0)) {
      const last = edge(t.to, to.next)
      return along([edge(t.from, from.next), ...(t.via ?? []), before(last, to.next, tip)])
    }
    // Where it would run through the letters of other labels, it goes past them more straight ahead, if that helps.
    const near = letters.filter((l) => l.of !== t && points.some((p, i) => i > 0 && meets(points[i - 1], p, l)))
    const lean = points.map(() => 1)
    let line = smooth(points, lean, right)
    let least = hits(line, near)
    points.forEach((_, i) => {
      for (const less of [0.5, 0.25, 0]) {
        if (!least) return
        const other = smooth(points, lean.with(i, less), right)
        const n = hits(other, near)
        if (n < least) [line, least, lean[i]] = [other, n, less]
      }
    })
    const path = line.map(([p, a, b, q]) => (p.x === q.x || p.y === q.y ? ` L${say(q)}` : ` C${say(a, b, q)}`))
    return { path: `M${say(points[0])}${path.join('')}`, x: round(label.x), y: round(label.y) }
  }
}

/** How long a line keeps its direction where it leaves and arrives, as a share of the way. More makes tighter turns. */
const BEND = 0.6

/** From the first point to the last one, pulled to the two in between. */
type Curve = [Point, Point, Point, Point]

/**
 * Through all points, which follow each other in one direction. It leaves and arrives straight,
 * and never swings out further than the points do. `lean` tells for each point how much of the
 * way it could go aside there it does: with 0 it passes straight ahead.
 */
function smooth(points: Point[], lean: number[], right: boolean): Curve[] {
  const [main, cross] = right ? (['x', 'y'] as const) : (['y', 'x'] as const)
  const slope = points.slice(1).map((p, i) => (p[cross] - points[i][cross]) / (p[main] - points[i][main]))
  /** How far aside it goes in each point: not at all at the ends, and where it turns back. */
  const at = points.map((_, i) => {
    const [a, b] = [slope[i - 1] ?? 0, slope[i] ?? 0]
    return a * b > 0 ? (lean[i] * Math.sign(a) * Math.min(Math.abs(a), Math.abs(b))) / (1 - BEND) : 0
  })
  return slope.map((mean, i) => {
    const [p, q] = [points[i], points[i + 1]]
    const pull = (n: Point, k: number, way: number): Point => {
      const by = way * Math.min(BEND, k ? mean / k / 2 : 1)
      return right ? { x: n.x + by, y: n.y + k * by } : { x: n.x + k * by, y: n.y + by }
    }
    const way = q[main] - p[main]
    return [p, pull(p, at[i], way), pull(q, at[i + 1], -way), q]
  })
}

/** A place that is taken. The point is its middle. */
interface Box extends Point {
  width: number
  height: number
}

/** Whether the smallest box around two points reaches into another one. A curve never leaves the one around its ends. */
const meets = (a: Point, b: Point, box: Box) =>
  Math.abs(a.x + b.x - 2 * box.x) < box.width + Math.abs(a.x - b.x) &&
  Math.abs(a.y + b.y - 2 * box.y) < box.height + Math.abs(a.y - b.y)

/** How many boxes a line runs through. */
function hits(line: Curve[], boxes: Box[]): number {
  if (!boxes.length) return 0
  const pieces = line.flatMap(([p, a, b, q]) => {
    const at = Array.from({ length: 17 }, (_, i) => {
      const [t, u] = [i / 16, 1 - i / 16]
      const mix = (axis: 'x' | 'y') =>
        u ** 3 * p[axis] + 3 * u ** 2 * t * a[axis] + 3 * u * t ** 2 * b[axis] + t ** 3 * q[axis]
      return { x: mix('x'), y: mix('y') }
    })
    return at.slice(1).map((to, i) => [at[i], to])
  })
  return boxes.filter((box) => pieces.some(([from, to]) => meets(from, to, box))).length
}

const round = (n: number) => Math.round(n * 100) / 100
const say = (...points: Point[]) => points.map((p) => `${round(p.x)} ${round(p.y)}`).join(' ')

/** Where the way from the middle of a node towards a point leaves it. */
function edge(n: Placed, towards: Point): Point {
  const dx = towards.x - n.x
  const dy = towards.y - n.y
  if (!dx && !dy) return { x: n.x, y: n.y }
  const t = n.round
    ? n.width / 2 / Math.hypot(dx, dy)
    : Math.min(dx ? n.width / 2 / Math.abs(dx) : Infinity, dy ? n.height / 2 / Math.abs(dy) : Infinity)
  return { x: n.x + dx * t, y: n.y + dy * t }
}

/** So far before a point, coming from another one, but at most half of the way. */
function before(p: Point, from: Point, by: number): Point {
  const far = Math.hypot(p.x - from.x, p.y - from.y)
  const k = far ? Math.min(by / far, 0.5) : 0
  return { x: p.x + (from.x - p.x) * k, y: p.y + (from.y - p.y) * k }
}

/** Through all points, without corners. */
function along(points: Point[]): { path: string; x: number; y: number } {
  let from = points[0]
  let path = `M${say(from)}`
  if (points.length === 2) return { path: `${path} L${say(points[1])}`, ...middle(points[0], points[1]) }
  let label = from
  for (let i = 1; i < points.length - 1; i++) {
    const turn = points[i]
    const to = i === points.length - 2 ? points[i + 1] : middle(turn, points[i + 1])
    path += ` Q${say(turn, to)}`
    if (i === points.length >> 1) label = halfway(from, turn, to)
    from = to
  }
  return { path, x: round(label.x), y: round(label.y) }
}

/** Where a bent line is in its middle. */
const halfway = (a: Point, turn: Point, b: Point): Point => ({
  x: round((a.x + 2 * turn.x + b.x) / 4),
  y: round((a.y + 2 * turn.y + b.y) / 4),
})
const middle = (a: Point, b: Point): Point => ({ x: round((a.x + b.x) / 2), y: round((a.y + b.y) / 2) })

/** Out of one side and into the opposite one, as in a family tree. */
function step(from: Placed, to: Placed, direction: 'down' | 'right'): { path: string; x: number; y: number } {
  const right = direction === 'right'
  const a = right ? { x: from.x + from.width / 2, y: from.y } : { x: from.x, y: from.y + from.height / 2 }
  const b = right ? { x: to.x - to.width / 2, y: to.y } : { x: to.x, y: to.y - to.height / 2 }
  const m = middle(a, b)
  const [c, d] = right
    ? [
        { x: m.x, y: a.y },
        { x: m.x, y: b.y },
      ]
    : [
        { x: a.x, y: m.y },
        { x: b.x, y: m.y },
      ]
  return { path: `M${say(a)} C${say(c, d, b)}`, ...m }
}

/** From edge to edge, bent towards a point. */
function curve(from: Placed, to: Placed, c: Point): { path: string; x: number; y: number } {
  const [a, b] = [edge(from, c), edge(to, c)]
  return { path: `M${say(a)} Q${say(c, b)}`, ...halfway(a, c, b) }
}

function loop(n: Placed): { path: string; x: number; y: number } {
  const x = n.x + n.width / 2
  const y = n.y - n.height / 2
  const a = { x: n.x + n.width / 4, y: n.round ? n.y - n.height * 0.43 : y }
  const b = { x: n.round ? n.x + n.width * 0.43 : x, y: n.y - n.height / 4 }
  return {
    path: `M${say(a)} C${say({ x: a.x, y: y - 26 }, { x: x + 26, y: b.y }, b)}`,
    x: round(x + 14),
    y: round(y - 14),
  }
}
