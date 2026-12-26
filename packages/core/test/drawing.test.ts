import assert from 'node:assert/strict'
import { test } from 'node:test'
import { compile, defineCatalog, outline, StreamCompiler, systemPrompt } from '../src/index.ts'
import { allNodes, catalog, harness, pieces, rng } from './helpers.ts'

const draw = (source: string) => {
  const h = harness()
  const c = h.run(source)
  return { h, compiler: c.diagnostics.map((d) => d.message), messages: h.diagnostics.map((d) => d.message) }
}
/** The drawing as nested lists: [type, props, ...kids]. */
const shapes = (h: ReturnType<typeof harness>, id = h.store.get('root')!.kids[0]): unknown => {
  const n = h.store.get(id)!
  return n.type === '#text' ? n.text : [n.type, n.props, ...n.kids.map((k) => shapes(h, k))]
}

test('any drawing can be written, with values, lists and the usual spellings', () => {
  const { h, compiler, messages } = draw(`<script>
const [r, setR] = useState(20)
</script>

<svg viewBox="0 0 200 100">
  <defs>
    <marker id="arrow" refX="9" orient="auto"><path d="M0 0 L10 5 L0 10 z" /></marker>
  </defs>
  text between shapes is not part of a drawing
  <!-- neither is this -->
  <line x1="0" y1="0" x2={r * 2} y2="50" stroke-width="2" strokeDasharray="4 2" marker-end="url(#arrow)" />
  <polygon points={[[0, 0], [10, 5], [r, 10]]} fill="accent" smooth />
  {[1, 2].map(i => <circle key={i} cx={i * 50} cy="50" r={r}><title>第 {i} 个</title></circle>)}
  <text x="10" y="20" textAnchor="middle">半径 {r} * 2 = {r * 2}<tspan fontWeight="700"> 米</tspan></text>
</svg>
`)
  assert.deepEqual([...compiler, ...messages], [])
  assert.deepEqual(shapes(h), [
    'svg',
    { viewBox: '0 0 200 100' },
    ['defs', {}, ['marker', { id: 'arrow', refX: '9', orient: 'auto' }, ['path', { d: 'M0 0 L10 5 L0 10 z' }]]],
    [
      'line',
      { x1: '0', y1: '0', x2: 40, y2: '50', strokeWidth: '2', strokeDasharray: '4 2', markerEnd: 'url(#arrow)' },
    ],
    ['polygon', { points: '0,0 10,5 20,10', fill: 'accent', smooth: true }],
    ['circle', { cx: 50, cy: '50', r: 20 }, ['title', {}, '第 ', '1', ' 个']],
    ['circle', { cx: 100, cy: '50', r: 20 }, ['title', {}, '第 ', '2', ' 个']],
    [
      'text',
      { x: '10', y: '20', textAnchor: 'middle' },
      '半径 ',
      '20',
      ' * 2 = ',
      '40',
      ['tspan', { fontWeight: '700' }, '米'],
    ],
  ])
})

test('nothing in a drawing can run, load or restyle anything', () => {
  const bad = [
    '<image href="https://example.com/x.png" />',
    '<foreignObject><div>html</div></foreignObject>',
    '<a href="https://example.com"><rect width="9" height="9" /></a>',
    '<iframe src="https://example.com" />',
    '<feImage href="https://example.com/x.svg" />',
    '<set attributeName="href" to="javascript:alert(1)" />',
    '<use href="https://example.com/x.svg#a" />',
    '<use xlink:href="javascript:alert(1)" />',
    '<rect onclick="alert(1)" onload="alert(1)" width="9" />',
    '<rect fill="url(https://example.com/x.svg#a)" />',
    '<rect filter="url(&quot;//example.com/x.svg#a&quot;)" />',
    '<rect fill="u\\72l(https://example.com/x)" />',
    '<rect style="background:url(https://example.com/x)" class="x" />',
    "<rect style={{ backgroundImage: 'url(https://example.com/x)' }} />",
    '<rect cursor="url(https://example.com/x.cur), auto" />',
    '<animate attributeName="href" to="javascript:alert(1)" />',
    '<animate attributeName="onclick" to="alert(1)" />',
    '<rect id="a b" /><rect id="x&quot; onload=&quot;alert(1)" />',
    '<style>* { display: none } @import url(https://example.com/x.css);</style>',
    '<script src="https://example.com/x.js"></script>',
    '<text><b>粗</b><Stat label="x" value={1} /></text>',
    `{['image', 'script', 'style'].map(t => <foreignObject><script>alert(1)</script></foreignObject>)}`,
    `{<image href="https://example.com/x.png" />}`,
    `{<rect {...{ onclick: 'alert(1)', href: 'javascript:alert(1)', dangerouslySetInnerHTML: { __html: '<img>' } }} />}`,
  ]
  for (const inside of bad) {
    const { h } = draw(`<svg viewBox="0 0 9 9">${inside}<circle r="1" /></svg>`)
    const tree = JSON.stringify(shapes(h))
    assert.doesNotMatch(
      tree,
      /example\.com|url\((?!#)|onclick|onload|image|foreign|iframe|script|innerHTML|"style"|"class|Stat|"href"/i,
      `${inside} → ${tree}`,
    )
    if (!/animate/.test(inside)) assert.doesNotMatch(tree, /javascript|alert/, inside)
    assert.match(tree, /circle/, `${inside} took the rest with it`)
  }
})

test('what does not belong in a drawing is refused with a reason', () => {
  assert.deepEqual(draw('<svg viewBox="0 0 9 9"><image /></svg>').compiler, ['<image> cannot be used in a drawing'])
  assert.deepEqual(draw('<svg viewBox="0 0 9 9"><Stat label="x" value={1} /></svg>').messages, [
    '<Stat> cannot stand in a drawing, only shapes and <text> can',
  ])
  assert.deepEqual(draw('<svg viewBox="0 0 9 9"><rect colour="red" /></svg>').messages, [
    '<rect> has no attribute "colour"',
  ])
  assert.deepEqual(draw('{[1].map(() => <circle r="5" />)}').messages, ['<circle> has to stand inside <svg>'])
  assert.deepEqual(draw('<svg viewBox="0 0 9 9"><style>rect { fill: red }</style><rect /></svg>').compiler, [
    '<style> cannot be used. Colours and widths of shapes are attributes, and the theme takes care of the rest',
  ])
  // In a sentence it is only text.
  assert.equal(draw('半径 <circle 5> 和 a<b').h.store.text(), '半径 <circle 5> 和 a<b')
})

test('a shape somebody forgot to close does not swallow the next one', () => {
  const { h } = draw(
    '<svg viewBox="0 0 9 9"><g><circle r="1"><title>甲</title><rect width="2"><animate attributeName="width" to="5" /><path d="M0 0" /></g><line /></svg>',
  )
  assert.deepEqual(shapes(h), [
    'svg',
    { viewBox: '0 0 9 9' },
    [
      'g',
      {},
      ['circle', { r: '1' }, ['title', {}, '甲']],
      ['rect', { width: '2' }, ['animate', { attributeName: 'width', to: '5' }]],
      ['path', { d: 'M0 0' }],
    ],
    ['line', {}],
  ])
})

test('pointers tell where they are in the drawing, also to those who ask the way they would on a page', () => {
  const { h } = draw(`<script>
const [at, setAt] = useState(null)
const [way, setWay] = useState(null)
</script>

<svg viewBox="0 0 200 100">
  <circle r="5" onDrag={p => setAt([p.x, p.y, p.dx])} />
  <rect width="5" onMouseDown={e => { const box = e.currentTarget.getBoundingClientRect(); e.preventDefault(); setWay((e.clientX - box.left) / box.width) }} />
</svg>

{at?.join()}|{way}
`)
  const pointer = { $pointer: { x: 50, y: 20, dx: 3, dy: 0, left: 0, top: 0, width: 200, height: 100 } }
  h.fire('circle', 'onDrag', [pointer])
  h.fire('rect', 'onPointerDown', [pointer])
  assert.match(h.store.text(), /50,20,3\|0\.25$/)
  assert.deepEqual(h.diagnostics, [])
})

test('a passing pointer changes the drawing, but only a click, a drag or a key asks for something', () => {
  // The names on the right are what an event is called when it arrives, whichever way it was written.
  const passing = {
    onPointerEnter: 'onPointerEnter',
    onPointerLeave: 'onPointerLeave',
    onPointerMove: 'onPointerMove',
    onMouseEnter: 'onPointerEnter',
    onMouseOver: 'onPointerEnter',
    onMouseLeave: 'onPointerLeave',
    onMouseOut: 'onPointerLeave',
    onMouseMove: 'onPointerMove',
    onTouchMove: 'onPointerMove',
  }
  const meant = {
    onClick: 'onClick',
    onDrag: 'onDrag',
    onDragEnd: 'onDragEnd',
    onPointerDown: 'onPointerDown',
    onPointerUp: 'onPointerUp',
    onMouseDown: 'onPointerDown',
    onMouseUp: 'onPointerUp',
    onTouchStart: 'onPointerDown',
    onTouchEnd: 'onPointerUp',
  }
  const pointer = { $pointer: { x: 50, y: 20, dx: 0, dy: 0, left: 0, top: 0, width: 200, height: 100 } }
  for (const [written, arrives] of Object.entries({ ...passing, ...meant })) {
    const { h } = draw(`<script>
const [at, setAt] = useState('nowhere')
</script>

<svg viewBox="0 0 200 100">
  <rect width="5" ${written}={e => { setAt(e.x); dispatch('focus', { name: 'x' }) }} />
</svg>

{at}
`)
    h.fire('rect', arrives, [pointer])
    assert.match(h.store.text(), /50$/, `${written} changes the interface`)
    if (written in meant) {
      assert.deepEqual(h.actions, [{ name: 'focus', params: { name: 'x' } }], written)
      assert.deepEqual(h.diagnostics, [], written)
    } else {
      assert.deepEqual(h.actions, [], written)
      assert.deepEqual(
        h.diagnostics.map((d) => [d.level, d.code]),
        [['error', 'handler']],
        written,
      )
      assert.match(h.diagnostics[0].message, /Call it in onClick, onDrag or onDragEnd/, written)
    }
  }
})

test('a component of an app that says when a pointer enters it asks for nothing by that either', () => {
  const h = harness({
    catalog: defineCatalog({
      components: { Card: { desc: 'a card', props: 'onMouseEnter?: () => void; onOpen?: () => void' } },
      actions: { open: { desc: 'open it' } },
    }),
  })
  h.run(`<Card onMouseEnter={() => dispatch('open')} onOpen={() => dispatch('open')}>text</Card>`)
  h.fire('Card', 'onMouseEnter')
  assert.deepEqual(h.actions, [])
  assert.match(h.diagnostics.map((d) => d.message).join(), /while a pointer only passes/)
  h.fire('Card', 'onOpen')
  assert.deepEqual(h.actions, [{ name: 'open', params: {} }])
})

test('a drawing appears while it is written, and how it is cut never changes it', () => {
  const source = `<svg viewBox="0 0 400 200">
  <defs><linearGradient id="g"><stop offset="0" stopColor="#fff" /></linearGradient></defs>
  <g transform="translate(5 5)">
    <rect x="1" y={2 + 3} width="10" height="10" fill="url(#g)" />
    <text x="1">共 {[1, 2].length} 个 a*b*c \\{x\\}</text>
  </g>
</svg>

后面的 **文字**
`
  const whole = harness()
  whole.run(source)
  const text = JSON.stringify(whole.store.tree())
  assert.match(text, /共 .*a\*b\*c \{x\}/, 'marks mean nothing in a label')
  for (let seed = 1; seed <= 40; seed++) {
    const h = harness()
    h.stream(seed === 1 ? [...source] : pieces(source, rng(seed), 1 + (seed % 25)))
    assert.equal(JSON.stringify(h.store.tree()), text, `cut ${seed}`)
  }

  const h = harness()
  const c = new StreamCompiler({ catalog })
  const seen = [source.indexOf('<text'), source.indexOf('</g>')].map((end, i, all) => {
    h.runtime.apply(c.push(source.slice(i ? all[i - 1] : 0, end)))
    h.runtime.flush()
    return [...allNodes(h.store)]
      .map((n) => n.type)
      .filter((t) => t !== 'root')
      .join(' ')
  })
  assert.deepEqual(seen, [
    'svg defs linearGradient stop g rect',
    'svg defs linearGradient stop g rect text #text #text #text',
  ])
})

test('a shape whose data is missing is left out, and random dots stay where they are', () => {
  const h = harness({ data: false })
  h.run(
    `<script>\nconst rows = useData('District')\nconst [n, setN] = useState(1)\n</script>\n\n<svg viewBox="0 0 9 9"><rect height={rows[0].gdp} /><circle r="1" cx={Math.random()} onClick={() => setN(n + 1)} /></svg>`,
  )
  const before = [...allNodes(h.store)].map((n) => n.type)
  assert.deepEqual(before, ['root', 'svg', 'circle'])
  const x = h.find('circle').props.cx
  assert.ok(x > 0 && x < 1)
  h.fire('circle', 'onClick')
  assert.equal(h.runtime.state.n, 2)
  assert.equal(h.find('circle').props.cx, x)
  assert.deepEqual(h.diagnostics, [])
})

test('an outline treats a drawing as one block', () => {
  const { program } = compile(
    `<script>\nconst rows = useData('District')\nconst [n, setN] = useState(1)\n</script>\n\n<Panel title="甲"><svg viewBox="0 0 9 9">{rows.map(r => <rect key={r.name} height={r.gdp} />)}<g><circle r={n} onDrag={p => setN(p.x)} /></g></svg></Panel>\n`,
    catalog,
  )
  assert.deepEqual(outline(program).blocks, [
    { type: 'Panel', title: '甲' },
    { type: 'svg', in: 0, shows: ['District'], follows: ['n'], changes: ['n'] },
  ])
})

test('the drawing in the prompt works as described there, and drawings can be turned off', () => {
  const prompt = systemPrompt({ catalog })
  const example = prompt.slice(prompt.indexOf('<script>\n'), prompt.indexOf('</svg>') + 6)
  const { h, compiler, messages } = draw(example)
  assert.deepEqual([...compiler, ...messages], [])
  assert.match(h.store.text(), /高是梯子长的 57%/)
  h.fire('circle', 'onDrag', [{ $pointer: { x: 290, y: 20, dx: 0, dy: 0, left: 0, top: 0, width: 440, height: 280 } }])
  assert.match(h.store.text(), /高是梯子长的 71%/)

  const strict = defineCatalog({ components: { Text: { desc: 'text' } }, drawings: false })
  assert.doesNotMatch(systemPrompt({ catalog: strict }), /<svg/)
  assert.deepEqual(
    compile('<svg viewBox="0 0 9 9"><circle r="5" /></svg>', strict).diagnostics.map((d) => d.message)[0],
    'There is no component called <svg>',
  )
})
