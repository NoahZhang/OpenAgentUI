import assert from 'node:assert/strict'
import { test } from 'node:test'
import { checkDocument, compile, defineCatalog, type PropMeta } from '../src/index.ts'
import {
  type Layout,
  type LayoutKind,
  type LayoutLink,
  type LayoutNode,
  layout,
  MOST_NODES,
  type Point,
} from '../src/layout.ts'
import { harness } from './helpers.ts'

const KINDS: LayoutKind[] = ['layers', 'tree', 'radial', 'force', 'circle']
const box = (id: string, width = 80, height = 30): LayoutNode => ({ id, width, height })
/** Three below each. */
function family(n: number): [LayoutNode[], LayoutLink[]] {
  const nodes = Array.from({ length: n }, (_, i) => box(`n${i}`, 60 + ((i * 37) % 60)))
  const links = nodes.slice(1).map((node, i) => ({ source: `n${Math.floor(i / 3)}`, target: node.id }))
  return [nodes, links]
}
const overlaps = (nodes: LayoutNode[], at: { x: number; y: number }[]) => {
  let count = 0
  for (let i = 0; i < nodes.length; i++)
    for (let j = i + 1; j < nodes.length; j++)
      if (
        Math.abs(at[i].x - at[j].x) < (nodes[i].width + nodes[j].width) / 2 - 0.1 &&
        Math.abs(at[i].y - at[j].y) < (nodes[i].height + nodes[j].height) / 2 - 0.1
      )
        count++
  return count
}

test('nothing overlaps, nothing sticks out, and the same input gives the same picture', () => {
  for (const kind of KINDS)
    for (const direction of ['down', 'right'] as const) {
      const [nodes, links] = family(20)
      const l = layout(nodes, links, { kind, direction })
      assert.equal(overlaps(nodes, l.nodes), 0, `${kind} ${direction}`)
      nodes.forEach((n, i) => {
        const { x, y } = l.nodes[i]
        assert.ok(x - n.width / 2 >= -0.1 && x + n.width / 2 <= l.width + 0.1, `${kind} ${n.id} x`)
        assert.ok(y - n.height / 2 >= -0.1 && y + n.height / 2 <= l.height + 0.1, `${kind} ${n.id} y`)
      })
      assert.ok(l.links.every((link) => link && /^M[-\d. ]+ [LQC][-\d. LQC]+$/.test(link.path)))
      assert.deepEqual(layout(nodes, links, { kind, direction }), l)
    }
})

test('trees and layers grow the way they are told to, in the order things were given', () => {
  const [nodes, links] = family(13)
  for (const kind of ['tree', 'layers'] as const) {
    const down = layout(nodes, links, { kind }).nodes
    assert.ok(down[0].y < down[1].y && down[1].y < down[4].y, kind)
    assert.ok(down[1].x < down[2].x && down[2].x < down[3].x, `${kind}: from left to right`)
    const right = layout(nodes, links, { kind, direction: 'right' }).nodes
    assert.ok(right[0].x < right[1].x && right[1].x < right[4].x, kind)
    assert.ok(right[1].y < right[2].y && right[2].y < right[3].y, `${kind}: from top to bottom`)
  }
})

/** Points along a path of M, L, Q and C. */
function walk(path: string): Point[] {
  const out: Point[] = []
  let at = { x: 0, y: 0 }
  for (const [, how, numbers] of path.matchAll(/([MLQC])([-\d. ]+)/g)) {
    const n = numbers.trim().split(/\s+/).map(Number)
    const p = Array.from({ length: n.length / 2 }, (_, i) => ({ x: n[2 * i], y: n[2 * i + 1] }))
    if (how !== 'M')
      for (let i = 0; i <= 20; i++) {
        const t = i / 20
        let line = [at, ...p]
        while (line.length > 1)
          line = line.slice(1).map((b, i) => ({
            x: line[i].x + (b.x - line[i].x) * t,
            y: line[i].y + (b.y - line[i].y) * t,
          }))
        out.push(line[0])
      }
    at = p.at(-1)!
  }
  return out
}

/** Lines go around the cards of others, labels stand apart on their own line, and nothing sticks out. */
function tidy(name: string, nodes: LayoutNode[], links: LayoutLink[], l: Layout) {
  const over = (p: Point, q: Point, width: number, height: number) =>
    Math.abs(p.x - q.x) < width / 2 && Math.abs(p.y - q.y) < height / 2
  const labels = links.map(({ source, target, width = 0, height = 0 }, i) => {
    const { path, ...at } = l.links[i]!
    const what = `${name}: ${source}${target}`
    const way = walk(path)
    for (const p of way)
      assert.ok(p.x > -1 && p.y > -1 && p.x < l.width + 1 && p.y < l.height + 1, `${what} leaves the picture`)
    nodes.forEach((n, k) => {
      const own = n.id === source || n.id === target
      const under = !own && way.some((p) => over(p, l.nodes[k], n.width - 2, n.height - 2))
      assert.ok(!under, `${what} runs under ${n.id}`)
      const hidden = over(at, l.nodes[k], n.width + width - 2, n.height + height - 2)
      assert.ok(!hidden, `the label of ${what} is under ${n.id}`)
    })
    const off = Math.min(...way.map((p) => Math.hypot(p.x - at.x, p.y - at.y)))
    assert.ok(off < 6, `${what}: the label is ${off} away from its line`)
    return { what, width, height, ...at }
  })
  for (const [i, a] of labels.entries())
    for (const b of labels.slice(i + 1))
      assert.ok(!over(a, b, a.width - 1, a.height - 1), `the labels of ${a.what} and ${b.what} overlap`)
}

/** What leads where, in pairs of letters. */
const WAYS = {
  'one after the other': 'ab bc cd',
  'there and back': 'ab ba bc cb',
  'in a circle': 'ab bc cd da',
  'past a layer': 'ab bc cd ac ad bd',
  'back to itself': 'ab bb bc bd dd',
  'one to many': 'ab ac ad ae af ag',
  'many to one': 'ai bi ci di ei fi gi hi ij',
}
const CARDS: Record<string, (id: string, i: number) => LayoutNode> = {
  even: (id) => box(id, 90, 36),
  uneven: (id, i) => box(id, 60 + ((i * 53) % 90), 30 + ((i * 37) % 50)),
  round: (id) => ({ ...box(id, 44, 44), round: true }),
}
/** Each of them in layers, with each kind of card and in both directions. */
function* pictures(tip: number, label: { width?: number; height?: number } = {}) {
  for (const [way, pairs] of Object.entries(WAYS))
    for (const [shape, card] of Object.entries(CARDS))
      for (const direction of ['down', 'right'] as const) {
        const nodes = [...new Set(pairs.replaceAll(' ', ''))].map(card)
        const links = pairs.split(' ').map(([source, target]) => ({ source, target, ...label }))
        const name = `${way}, ${shape}, ${direction}, tip ${tip}`
        yield { name, nodes, links, direction, l: layout(nodes, links, { direction, tip }) }
      }
}
/** Where a line touches a card: on which side, how far from the middle of that side, and how much is missing. */
function touch(p: Point, card: LayoutNode, at: Point, beside: boolean) {
  const [main, cross, deep] = beside ? (['x', 'y', 'width'] as const) : (['y', 'x', 'height'] as const)
  const off = p[cross] - at[cross]
  const edge = card.round ? Math.sqrt((card.width / 2) ** 2 - off ** 2) : card[deep] / 2
  return { side: Math.sign(p[main] - at[main]), off, missing: Math.abs(p[main] - at[main]) - edge }
}

test('lines between layers go around what lies between, and labels stand apart', () => {
  // Ten companies and what they buy from each other. In the second case, somebody buys from the last one.
  for (const pairs of ['ei ca cg ba bd fd gd gj dj ha', 'ei ea cg ba bd fd gd gj dj ha ja'])
    for (const direction of ['right', 'down'] as const) {
      const nodes = [...'abcdefghij'].map((id, i) => box(id, 100 + ((i * 53) % 40), 46))
      const links = pairs.split(' ').map(([source, target]) => ({ source, target, width: 30, height: 14 }))
      tidy(direction, nodes, links, layout(nodes, links, { kind: 'layers', direction, gap: 16, levelGap: 40 }))
    }
  for (const tip of [0, 12])
    for (const label of [{}, { width: 34, height: 16 }])
      for (const { name, nodes, links, l } of pictures(tip, label)) tidy(name, nodes, links, l)
})

test('arrows come in straight and point at what they lead to', () => {
  for (const tip of [0, 12])
    for (const { name, nodes, links, direction, l } of pictures(tip))
      links.forEach(({ source, target }, i) => {
        const what = `${name}: ${source}${target}`
        const { path } = l.links[i]!
        const k = nodes.findIndex((n) => n.id === target)
        // What leads back to itself comes in from the other side.
        const beside = (direction === 'right') !== (source === target)
        const [main, cross, wide] = beside ? (['x', 'y', 'height'] as const) : (['y', 'x', 'width'] as const)
        const [bx, by, x, y] = path
          .match(/-?[\d.]+/g)!
          .slice(-4)
          .map(Number)
        const [from, end] = [
          { x: bx, y: by },
          { x, y },
        ]
        const { side, off, missing } = touch(end, nodes[k], l.nodes[k], beside)
        assert.ok(Math.abs(off) < nodes[k][wide] / 2, `${what} ends beside it`)
        assert.ok(Math.abs(missing - tip) < 0.1, `${what} ends ${missing} before it`)
        assert.ok(Math.abs(from[cross] - end[cross]) < 0.02, `${what} comes in from the side`)
        assert.equal(Math.sign(from[main] - end[main]), side, `${what} points away from it`)
        if (tip || source === target) return
        // A drawing has the heads of its arrows on the line itself. If it bends there, it lies beside them.
        const last = walk(path).filter((p) => Math.abs(p[main] - end[main]) < 10)
        const out = Math.max(...last.map((p) => Math.abs(p[cross] - end[cross])))
        assert.ok(out < 0.02, `${what} is ${out} beside its head`)
      })
})

test('arrows at one side of a card stand apart or become one, and nothing leaves from there', () => {
  for (const { name, nodes, links, direction, l } of pictures(12)) {
    const sides = new Map<string, { off: number; head: boolean }[]>()
    links.forEach(({ source, target }, i) => {
      if (source === target) return
      const way = walk(l.links[i]!.path)
      for (const id of [source, target]) {
        const k = nodes.findIndex((n) => n.id === id)
        const head = id === target
        const { side, off } = touch(way.at(head ? -1 : 0)!, nodes[k], l.nodes[k], direction === 'right')
        sides.set(`${id} ${side}`, [...(sides.get(`${id} ${side}`) ?? []), { off, head }])
      }
    })
    for (const [where, ends] of sides)
      for (const [i, a] of ends.entries())
        for (const b of ends.slice(i + 1)) {
          const apart = Math.abs(a.off - b.off)
          if (a.head && b.head) assert.ok(apart < 0.02 || apart > 8.9, `${name}: heads ${apart} apart at ${where}`)
          else if (a.head || b.head) assert.ok(apart > 8.9, `${name}: a line leaves ${apart} beside a head at ${where}`)
        }
  }
})

test('lines go past the letters of other labels', () => {
  const nodes = [...'abcd'].map((id) => box(id))
  const links = ['ac', 'ad', 'bc', 'bd'].map(([source, target]) => ({ source, target, width: 30, height: 20 }))
  for (const direction of ['down', 'right'] as const) {
    const l = layout(nodes, links, { direction, tip: 12 })
    for (const [i, line] of l.links.entries())
      for (const [k, label] of l.links.entries()) {
        const near = walk(line!.path).filter((p) => Math.abs(p.x - label!.x) < 15 && Math.abs(p.y - label!.y) < 6)
        assert.ok(i === k || !near.length, `${direction}: line ${i} runs through label ${k}`)
      }
  }
})

test('the picture fills the space there is', () => {
  const [nodes, links] = family(5)
  const wide = layout(nodes, links, { kind: 'tree', width: 900, height: 300 })
  assert.deepEqual([wide.width, wide.height], [900, 300])
  assert.ok(Math.max(...wide.nodes.map((n) => n.x)) > 700)
  const alone = layout([box('a')], [], { kind: 'force', width: 300, height: 100 })
  assert.deepEqual(alone.nodes, [{ x: 150, y: 50 }])
  // Even when the cards have to lie on each other, lines lead from one to the other.
  for (const height of [110, 70]) {
    const low = layout(nodes, links, { height, tip: 12 })
    assert.equal(low.height, height)
    for (const line of low.links) assert.match(line!.path, /^M[-\d. ]+ [LQC][-\d. LQC]+$/)
  }
})

test('circles, loops, links to nowhere and several roots do no harm', () => {
  const nodes = ['a', 'b', 'c', 'd'].map((id) => box(id))
  const links = [
    { source: 'a', target: 'b' },
    { source: 'b', target: 'a' },
    { source: 'b', target: 'c' },
    { source: 'c', target: 'a' },
    { source: 'c', target: 'c' },
    { source: 'a', target: 'nowhere' },
  ]
  for (const kind of KINDS) {
    const l = layout(nodes, links, { kind })
    assert.equal(overlaps(nodes, l.nodes), 0, kind)
    assert.equal(l.links[5], null)
    assert.ok(l.links.slice(0, 5).every(Boolean), kind)
    assert.notEqual(l.links[0]!.path, l.links[1]!.path)
    assert.deepEqual(layout([], [], { kind }).nodes, [])
  }
})

test('too much is refused before it takes long', () => {
  const [nodes] = family(MOST_NODES + 1)
  assert.throws(() => layout(nodes, []), /at most/)
})

const catalog = defineCatalog({
  components: { Stat: { props: 'label: string; value: number', desc: 'a number', children: 'none', facts: ['value'] } },
  sources: {
    Staff: { desc: 'people', fields: { id: { type: 'string' }, name: { type: 'string' }, parent: { type: 'string' } } },
  },
})
const staff = [
  { id: 'a', name: 'Ada', reports: 2 },
  { id: 'b', name: 'Bob', parent: 'a', reports: 0 },
  { id: 'c', name: 'Cid', parent: 'a', reports: 0 },
]

test('a program can have its own drawing arranged', async () => {
  const { problems, store } = await checkDocument(
    `<script>
const people = useData('Staff')
const g = layout(people, [], { kind: 'tree', width: 300, size: [80, 30] })
const h = layout(['x', 'y'], [['x', 'y']], { direction: 'right' })
</script>

<svg viewBox={\`0 0 \${g.width} \${g.height}\`}>
  {g.links.map(l => <path key={l.target} d={l.path} />)}
  {g.nodes.map(n => <text key={n.id} x={n.x} y={n.y}>{n.name}</text>)}
</svg>

{h.nodes.map(n => n.id + n.y).join()} {h.links[0].source}

<Stat label="Reports" value={g.nodes[0].reports} />
`,
    { catalog, read: async () => staff },
  )
  assert.deepEqual(problems, [])
  const svg = store.get(store.get('root')!.kids[0])!
  assert.equal(svg.props.viewBox, '0 0 300 108')
  assert.deepEqual(
    svg.kids.map((k) => store.get(k)!.type),
    ['path', 'path', 'text', 'text', 'text'],
  )
  assert.match(store.text(), /AdaBobCid/)
  assert.match(store.text(), /x18,y18 x/)
  // What comes along is still known to be from the data.
  const stat = store.get(store.get('root')!.kids.at(-1)!)!
  assert.deepEqual((stat.props.$meta as Record<string, PropMeta>).value, { origin: 'data', from: ['Staff?{}'] })
})

test('a program that has a layout of its own keeps it', async () => {
  const { problems, store } = await checkDocument(
    "<script>\nconst layout = ['wide', 'narrow']\nlayout.push('odd')\n</script>\n\n{layout.join()}",
    { catalog, read: async () => [] },
  )
  assert.deepEqual(problems, [])
  assert.equal(store.text(), 'wide,narrow,odd')
})

test('mistakes in layout() are explained, and nothing else suffers', async () => {
  const { problems, store } = await checkDocument(
    `<script>\nconst g = layout(Array.from({ length: 400 }, (_, i) => i), [])\n</script>\n\nBefore\n\n{g.width}\n\nAfter`,
    { catalog, read: async () => [] },
  )
  assert.deepEqual(problems, ['script: layout() takes at most 300 nodes and 900 links'])
  assert.match(store.text(), /Before[\s\S]*After/)
})

test('the part that needs layout() waits for it like for data', async () => {
  const h = harness()
  h.runtime.apply(compile('Text\n\n{layout([1, 2], [[1, 2]]).height}', catalog).ops)
  h.runtime.flush()
  await new Promise((r) => setTimeout(r, 300))
  h.runtime.flush()
  assert.match(h.store.text(), /Text120/)
})
