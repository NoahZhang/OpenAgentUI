import assert from 'node:assert/strict'
import { test } from 'node:test'
import { defineCatalog, formulasIn, StreamCompiler } from '../src/index.ts'
import { DOCS } from './docs.ts'
import { catalog, harness } from './helpers.ts'

/** What people see: a formula as ⟨…⟩, one on its own lines as ⟪…⟫, code as ‹…›. */
function shown(source: string): string {
  const h = harness()
  h.run(source)
  const say = (n: any): string => {
    if (typeof n === 'string') return n
    const [type] = Object.keys(n)
    const inside = n.kids.map(say).join('')
    if (type === 'math') return n.math.block ? `⟪${inside}⟫` : `⟨${inside}⟩`
    return type === 'code' ? `‹${inside}›` : inside
  }
  return (h.store.tree() as any).kids.map(say).join(' ')
}
const reads = (list: Record<string, string>) => {
  for (const [source, expected] of Object.entries(list)) assert.equal(shown(source), expected, source)
}

test('formulas in a sentence', () => {
  reads({
    '其中 $x$ 和 $y_1$ 都是': '其中 ⟨x⟩ 和 ⟨y_1⟩ 都是',
    '其中$x$是，$-5$ 到 $5$': '其中⟨x⟩是，⟨-5⟩ 到 ⟨5⟩',
    'the $n$th of $2^{10}$': 'the ⟨n⟩th of ⟨2^{10}⟩',
    '$a<b$ 且 $c>d$，$0 < x < 1$': '⟨a<b⟩ 且 ⟨c>d⟩，⟨0 < x < 1⟩',
    '**$x$** 和 *$a*b$*': '⟨x⟩ 和 ⟨a*b⟩',
    '\\(x^2\\) 和 \\[ a = b \\] 完': '⟨x^2⟩ 和 ⟪a = b⟫ 完',
    '$\\text{增长率} = \\frac{a}{b}$': '⟨\\text{增长率} = \\frac{a}{b}⟩',
    '# 用 $x^2$ 求导': '用 ⟨x^2⟩ 求导',
    '| 式 | 值 |\n|---|---|\n| $P(A|B)$ | `a|b` |': '式值⟨P(A|B)⟩‹a|b›',
  })
})

test('formulas on lines of their own', () => {
  reads({
    '所以\n$$\na = {b}\n$$\n其中 {1 + 1}': '所以 ⟪a = {b}⟫ 其中 2',
    '$$E = mc^2$$': '⟪E = mc^2⟫',
    '\\[\nx = 1\n\\]': '⟪x = 1⟫',
    '> $$\n> a = b\n> $$': '⟪a = b⟫',
    // Somebody forgot the end of it.
    '$$\na = \\frac{1}{2}\n\n忘了收尾 {1 + 1}': '⟪a = \\frac{1}{2}⟫ 忘了收尾 2',
  })
})

test('a dollar sign is mostly just that', () => {
  for (const text of [
    '价格 $5 和 $10，US$100，收入$200。',
    '从$5涨到$8，共$',
    '5$、10$、20$，每天 5$ 到 10$',
    '$5 per day or 10$',
    '人均 $$ · 川菜；$$$ · 粤菜',
    '汇率 US$/HK$ 是 7.8，$1=7.2¥，1¥=0.14$',
    '$AAPL 和 $TSLA 上涨',
    'echo $HOME/bin:$PATH 或 $HOME/$USER',
  ])
    assert.equal(shown(text), text)
  reads({
    [`$${'{1 + 1}'} 和 $5 <Text>好</Text> $`]: '$2 和 $5 好 $',
    '见 \\[3\\]，\\$5 和 \\$6': '见 [3]，$5 和 $6',
  })
})

test('nothing in code means anything', () => {
  reads({
    'Use `useState({})` and `<div>`': 'Use ‹useState({})› and ‹<div>›',
    'Write `a < b && {c}`, {1 + 1}': 'Write ‹a < b && {c}›, 2',
    '``{c}`d`` 和 `**a**`': '‹{c}`d› 和 ‹**a**›',
    '**`a**b`** 之后': '‹a**b› 之后',
    '一个 ` 反引号，{1 + 1}': '一个 ` 反引号，2',
  })
})

test('formulas can follow what people set, and are found in texts from the data', () => {
  const h = harness()
  h.run(
    [
      '<script>\nconst [a, setA] = useState(2)\n</script>',
      '<Slider value={a} onChange={setA} />',
      '现在 {`$y = ${a}x^2$`}，{`一共 $${a}`}',
    ].join('\n\n'),
  )
  const formula = () => (h.store.tree() as any).kids[1].kids.find((k: any) => k.math)
  assert.deepEqual(formula().kids, ['y = 2x^2'])
  h.fire('Slider', 'onChange', [3])
  assert.deepEqual(formula().kids, ['y = 3x^2'])
  assert.match(h.store.text(), /，一共 \$3$/)
  assert.deepEqual(
    formulasIn('面积 $\\pi r^2$，票价 $5').map((f) => [f.at, f.v, f.end]),
    [[3, '\\pi r^2', 12]],
  )
})

test('backslashes that a text of a program lacks are added, but only in formulas', () => {
  const { raw } = String
  for (const [source, expected] of [
    [raw`{'$\frac{a}{b}$'}`, raw`⟨\frac{a}{b}⟩`],
    ['{`$x = @frac{${1 + 1}}{2} @neq @theta$`}'.replaceAll('@', '\\'), raw`⟨x = \frac{2}{2} \neq \theta⟩`],
    [raw`{'$\\sum$ 和 \\(x_1\\) 和 \(x_2\)'}`, raw`⟨\sum⟩ 和 ⟨x_1⟩ 和 ⟨x_2⟩`],
    [raw`{'$$\begin{matrix} a \\ b \end{matrix}$$'}`, raw`⟪\begin{matrix} a \\ b \end{matrix}⟫`],
    [raw`{'$$\begin{matrix} a \\[4pt] b \end{matrix}$$'}`, raw`⟪\begin{matrix} a \\[4pt] b \end{matrix}⟫`],
    // Here \n is the next line, and not the beginning of \ne.
    [raw`{'$$\ne^{x} + \frac{1}{2}\n$$'}`, raw`⟪e^{x} + \frac{1}{2}⟫`],
    [raw`<Text>{['甲\t乙', 'x\u00b2', 'it\'s $5'].join('|')}</Text>`, "甲\t乙|x²|it's $5"],
    // A constant for a component, and an element of the program itself.
    [raw`<Text>{'$\pi$'}</Text>{true ? <Text>{'$\pi$'}</Text> : null}`, raw`⟨\pi⟩ ⟨\pi⟩`],
  ])
    assert.equal(shown(source).replace(/ +/g, ' '), expected, source)
})

test('a code block that ends the answer has no backticks left at its end', () => {
  for (const source of ['```js\na\n```', '```js\na\n```\n', '- 甲\n\n  ```js\n  a\n  ```']) {
    const h = harness()
    h.stream([...source])
    assert.match(h.store.text(), /a$/, JSON.stringify(source))
    assert.doesNotMatch(h.store.text(), /`/)
  }
})

test('code in a list stands at the left, as in the list it was only moved along with its fence', () => {
  for (const [source, code] of [
    ['1. 甲\n\n   ```js\n   if (a) {\n     b()\n   }\n   ```\n\n2. 乙', 'if (a) {\n  b()\n}'],
    ['- 甲\n\n\t```js\n\ta\n\t\tb\n\t```\n', 'a\n\tb'],
    // Less far than its fence, and not in a list
    ['- 甲\n\n  ```js\na\n b\n   c\n  ```\n', 'a\nb\n c'],
    ['```js\n  a\n```\n', '  a'],
  ]) {
    const h = harness()
    h.stream([...source])
    const pre = JSON.stringify(h.store.tree()).match(/"pre":\{[^}]*\},"kids":\["((?:[^"\\]|\\.)*)"/)
    assert.equal(pre && JSON.parse(`"${pre[1]}"`), code, source)
  }
})

test('a page that ends the answer starts, and has no backticks in it', () => {
  const pages = defineCatalog({ language: 'zh-CN', components: {}, frames: true })
  for (const end of ['```', '```\n']) {
    const compiler = new StreamCompiler({ catalog: pages })
    const ops = [...`看：\n\n\`\`\`html run\n<p>a</p>\n${end}`].flatMap((ch) => compiler.push(ch))
    assert.match(JSON.stringify([...ops, ...compiler.end()]), /"n":"code","v":"<p>a<\/p>"/)
  }
})

test('a numbered list goes on where the last one stopped', () => {
  const h = harness()
  h.run('1. 甲\n\n```js\na\n```\n\n2. 乙\n3. 丙')
  const lists = (h.store.tree() as any).kids.filter((k: any) => k.ol)
  assert.deepEqual(
    lists.map((k: any) => k.ol),
    [{}, { start: 2 }],
  )
})

test('half a formula is not shown, and a price is shown at once', () => {
  const h = harness()
  const compiler = new StreamCompiler({ catalog })
  const seen: string[] = []
  for (const ch of '共 $5，$\\frac{a}{b}$ 完') {
    h.runtime.apply(compiler.push(ch))
    h.runtime.flush()
    seen.push(h.store.text())
  }
  assert.ok(seen.includes('共 $5'))
  assert.ok(!seen.some((t) => t.includes('\\') && !t.includes('\\frac{a}{b}')), seen.join('\n'))
  assert.equal(seen.at(-1), '共 $5，\\frac{a}{b} 完')
})

test('the document with formulas reads as intended', () => {
  const h = harness()
  const c = h.run(DOCS.formulas)
  assert.deepEqual(c.diagnostics, [])
  const text = h.store.text()
  assert.match(text, /门票 \$5 到 \$10，合计 \$2，US\$100。写成 f\(\{ a, b \}\) 或 <Text>，都是代码。/)
  assert.match(text, /const d = b \*\* 2 - 4 \* a \* c \/\/ \{不是表达式\}/)
  assert.match(text, /现在 y = 2x\^2，\\frac\{a\}\{b\} 和 2。a = b/)
  assert.match(text, /最后 \{也是\} 代码$/)
})
