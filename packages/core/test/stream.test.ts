import assert from 'node:assert/strict'
import { test } from 'node:test'
import { StreamCompiler, stableJson } from '../src/index.ts'
import { DOCS } from './docs.ts'
import { catalog, harness, pieces, rng } from './helpers.ts'

class Compiler extends StreamCompiler {
  constructor(onQuery?: (source: string, params: any) => void) {
    super({ catalog, onQuery })
  }
}

/** Element ids and the order of props do not matter. */
const canonical = (tree: unknown) => stableJson(tree).replace(/u\d+:/g, '')

const kinds = (h: ReturnType<typeof harness>, id = 'root') => h.store.get(id)!.kids.map((k) => h.store.get(k)!.type)
const texts = (h: ReturnType<typeof harness>, id = 'root') => h.store.get(id)!.kids.map((k) => h.store.text(k))

test('how the text is cut into pieces never changes the result', () => {
  for (const [name, source] of Object.entries(DOCS)) {
    const whole = harness()
    whole.run(source)
    const expected = canonical(whole.store.tree())
    const cuts = [[...source]] // one character at a time
    for (let seed = 1; seed <= 60; seed++) cuts.push(pieces(source, rng(seed), 1 + (seed % 40)))
    cuts.forEach((cut, i) => {
      const h = harness()
      h.stream(cut)
      assert.equal(canonical(h.store.tree()), expected, `${name}, cut ${i}`)
    })
  }
})

test('the documents read as intended', () => {
  const plain = harness()
  plain.run(DOCS.plain)
  const tree = plain.store.tree() as any
  assert.deepEqual(
    tree.kids.map((k: any) => Object.keys(k)[0]),
    ['h1', 'p', 'ul', 'ol', 'table', 'blockquote', 'hr', 'p'],
  )
  assert.equal(
    plain.store.text(),
    '东湾区概况第一段有 重点 和 强调，还有 代码。第二行接着第一行。甲乙 粗乙一丙一二名称数值甲1乙2引用一句结尾。',
  )

  const dash = harness()
  dash.run(DOCS.dashboard)
  assert.match(dash.store.text(), /全市 3 个区/)
  assert.match(dash.store.text(), /如果增速是 5%，明年是 3229 亿元。/)
  assert.deepEqual(dash.diagnostics, [])

  const scripts = harness()
  scripts.run(DOCS.scripts)
  assert.equal(scripts.store.text(), '先说一句。展开')
  scripts.fire('Button', 'onClick')
  assert.equal(scripts.store.text(), '先说一句。收起共 4、6说明 {花括号} 和 "引号"')
  assert.equal(scripts.find('Stat').props.value, 42)
})

test('untidy output is repaired, not dropped', () => {
  const h = harness()
  const c = h.run(DOCS.untidy)
  assert.equal(h.store.text(), '不换行的 < 号 和 a<b 以及 3 > 2里面还在最后 } 一句 {不是表达式}')
  assert.equal(h.find('Stat', 1).props.tone, undefined, 'an unknown tone falls back to the default')
  assert.equal(c.diagnostics.filter((d) => d.code === 'unknown-component').length, 1)
})

test('a component is drawn as soon as its opening tag is complete', () => {
  const h = harness()
  const c = new (class {
    feed = (s: string) => {
      h.runtime.apply(compiler.push(s))
      h.runtime.flush()
      return h.store.text()
    }
  })()
  const compiler = new Compiler()
  c.feed('<Panel title="甲"')
  assert.equal(h.find('Panel'), undefined)
  c.feed('>')
  assert.equal(h.find('Panel').props.title, '甲')
  assert.equal(c.feed('正在写**重'), '正在写重', 'open marks are closed for display')
  assert.equal(c.feed('点*'), '正在写重点', 'half a closing mark is not shown')
  assert.equal(c.feed('*，继续<Sta'), '正在写重点，继续')
  c.feed('t label="乙" value={1} /')
  assert.equal(h.find('Stat'), undefined)
  c.feed('>')
  assert.equal(h.find('Stat').props.label, '乙')
})

test('a control works while the rest is still being written, and keeps its value', () => {
  const h = harness()
  const compiler = new Compiler()
  const feed = (s: string) => {
    h.runtime.apply(compiler.push(s))
    h.runtime.flush()
  }
  feed('<script>\nconst [n, setN] = useState(4)\n</script>\n<Slider value={n} onChange={setN} />\n\n已选 {n}')
  h.fire('Slider', 'onChange', [9])
  assert.match(h.store.text(), /已选 9/)
  const id = h.find('Slider').id
  feed('。\n\n<Panel title="后来的">双倍是 {n * 2}</Panel>')
  assert.equal(h.find('Slider').props.value, 9)
  assert.equal(h.find('Slider').id, id, 'it is still the same element')
  assert.match(h.store.text(), /双倍是 18/)
})

test('a data request starts when its statement is complete, before the component that uses it exists', () => {
  const asked: unknown[] = []
  const compiler = new Compiler((source, params) => asked.push([source, params]))
  compiler.push("<script>\nconst rows = useData('District', { where: { name: '东湾区' } }")
  assert.deepEqual(asked, [])
  compiler.push(')\nconst')
  assert.deepEqual(asked, [['District', { where: { name: '东湾区' } }]])
})

test('something used before it is defined waits instead of failing', () => {
  const h = harness()
  const compiler = new Compiler()
  h.runtime.apply(compiler.push('<Stat label="甲" value={later} />\n'))
  h.runtime.flush()
  assert.deepEqual(h.find('Stat').props.$pending, ['value'])
  h.runtime.apply(compiler.push('<script>\nconst later = 7\n</script>'))
  h.runtime.flush()
  assert.equal(h.find('Stat').props.value, 7)
  assert.equal(h.find('Stat').props.$pending, undefined)
})

test('an answer that is cut off still shows what was finished', () => {
  const h = harness()
  const c = h.run('<Panel title="甲">\n<Stat label="乙" value={1} />\n<Chart type="bar" data={[{ a: 1')
  assert.ok(h.find('Panel'))
  assert.ok(h.find('Stat'))
  assert.equal(h.find('Chart'), undefined)
  assert.equal(c.diagnostics.at(-1)?.code, 'truncated')
})

test('a broken expression costs one element, not the rest of the page', () => {
  const h = harness()
  const c = h.stream([
    ...('<Stat label="坏" value={1 +} />\n\n<Stat label="好" value={2} />\n\n后面的文字' + '。'.repeat(300)),
  ])
  assert.equal(h.find('Stat', 1).props.value, 2)
  assert.ok(h.find('Stat', 0).props.$error)
  assert.equal(c.diagnostics[0].code, 'bad-expression')
  assert.match(h.store.text(), /后面的文字/)
})

test('a broken statement does not take the others down', () => {
  const h = harness()
  const c = h.run(
    '<script>\nconst a = 1\nconst b = = 2\nconst c = 3\nconst d = fetch(`/x`)\nconst e = 5\n</script>\n{a + c + e}|{b}|{d}',
  )
  assert.match(h.store.text(), /^9\|/)
  assert.deepEqual(
    c.diagnostics.map((d) => d.code),
    ['bad-script', 'forbidden'],
  )
})

test('what goes deeper than anybody means is text or an error, and the compiler comes to an end', () => {
  const around = (a: string, b: string, n: number) => a.repeat(n) + '1' + b.repeat(n)
  const told = (source: string) => {
    const compiler = new Compiler()
    compiler.push(source)
    compiler.end()
    return compiler.diagnostics.map((d) => d.code)
  }
  // A model that got stuck writes the same mark again and again.
  for (const marks of ['> ', '>', '[', '![', '*a ', '*[_[', '~~**'])
    assert.deepEqual(told(marks.repeat(10_000 / marks.length)), [], marks)
  for (const n of [1400, 4000, 20_000])
    for (const code of [
      around('(', ')', n),
      around('{a:', '}', n),
      around('`${', '}`', n),
      around('<Row>', '</Row>', n),
      `'a'${"+'a'".repeat(n)}`,
      `a${'.a'.repeat(n)}`,
      `${'()=>'.repeat(n)}1`,
    ]) {
      const what = `${n} levels of ${code.slice(0, 8)}`
      assert.equal(told(`{${code}}`)[0], 'bad-expression', what)
      assert.match(told(`<script>\nconst b = ${code}\n</script>`)[0], /^(forbidden|bad-script)$/, what)
    }
  // The limit is the same on every computer, and not wherever it has run out of room.
  assert.deepEqual(
    [450, 550].map((n) => told(`{${around('(', ')', n)}}`).length),
    [0, 1],
  )
})

test('of what goes too deep, all words are still there', () => {
  const quotes = harness()
  quotes.run(`${'> '.repeat(23)}far in`)
  assert.equal(quotes.store.text(), '> > > far in')
  const items = Array.from({ length: 30 }, (_, i) => i)
  const list = harness()
  list.run(items.map((i) => `${'  '.repeat(i)}- ${i}`).join('\n'))
  assert.equal(list.store.text(), items.join(''))
})

test('what stands inside of each other as people write it is drawn', () => {
  const h = harness()
  const c = h.run(
    `${'> '.repeat(12)}far in\n\n**a *b ~~c [d](https://a.example)~~* e**\n\n{${"'1' + ".repeat(300)}'2'}\n\n{${'['.repeat(100)}'3'${']'.repeat(100)}.flat(99)[0]}`,
  )
  assert.deepEqual(c.diagnostics, [])
  let [id] = h.store.get('root')!.kids
  for (let n = 0; n < 12; n++) {
    assert.equal(h.store.get(id)!.type, 'blockquote')
    ;[id] = h.store.get(id)!.kids
  }
  assert.equal(h.store.text(), `far ina b c d e${'1'.repeat(300)}23`)
})

test('the space between two expressions stays, and between two components there is none', () => {
  const h = harness()
  h.run(
    '{1 + 1} {2 + 2}\n\n{[1].map(() => <Stat label="a" value={1} />)} {[1].map(() => <Stat label="b" value={1} />)}',
  )
  assert.equal(h.store.text(), '2 4')
  assert.deepEqual(kinds(h), ['p', 'Stat', 'Stat'])
})

test('text that an expression gives stands in paragraphs, one for each line, as text that is written down does', () => {
  const h = harness()
  h.run(DOCS.expressions)
  assert.deepEqual(kinds(h), ['p', 'p', 'p', 'Panel', 'blockquote'])
  assert.deepEqual(texts(h).slice(0, 3), ['甲有 3 个。不算少。', '乙有 4 个。', '3 个'])
  const [, , , panel, quote] = h.store.get('root')!.kids
  assert.deepEqual(kinds(h, panel), ['p', 'Stat', 'Fragment', 'p', 'p'])
  assert.deepEqual(kinds(h, h.store.get(panel)!.kids[2]), ['p', 'Stat', 'p'])
  assert.deepEqual(texts(h, panel).slice(3), ['戊：3', '己：3'])
  assert.deepEqual(kinds(h, quote), ['p'])
})

test('only text becomes a paragraph, whatever a line turns out to be', () => {
  const h = harness({ data: false })
  h.run(`<script>
const rows = useData('District')
const [n, setN] = useState(0)
</script>
{rows[0].name}

{n ? <Stat label="甲" value={n} /> : '还没有'}

{n ? '多了一段' : null}

<Slider value={n} onChange={setN} />`)
  // What has not arrived may still become a component.
  assert.deepEqual(kinds(h), ['#hole', 'p', 'Slider'])
  const { id } = h.find('Slider')
  h.runtime.setData(h.needs[0].key, { value: [{ name: '临港区', gdp: 1120, growth: 5.8 }] })
  h.runtime.flush()
  assert.deepEqual(kinds(h), ['p', 'p', 'Slider'])
  h.fire('Slider', 'onChange', [2])
  assert.deepEqual(kinds(h), ['p', 'Stat', 'p', 'Slider'])
  assert.deepEqual(texts(h), ['临港区', '', '多了一段', ''])
  assert.equal(h.find('Slider').id, id, 'it is still the same element')
})
