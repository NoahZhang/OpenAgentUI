/** Documents used by several tests. They cover the format, including the untidy things models do. */
export const DOCS: Record<string, string> = {
  plain: `# 东湾区概况

第一段有 **重点** 和 *强调*，还有 \`代码\`。
第二行接着第一行。

- 甲
- 乙 **粗**
  - 乙一
- 丙

1. 一
2. 二

| 名称 | 数值 |
| --- | ---: |
| 甲 | 1 |
| 乙 | 2 |

> 引用一句

---

结尾。`,
  dashboard: `<script>
const rows = useData('District')
const total = rows.reduce((s, r) => s + r.gdp, 0)
const [rate, setRate] = useState(5)
</script>

## 全市 {rows.length} 个区

<Row>
  <Stat label="GDP 合计" value={total} unit="亿元" />
  <Stat label="最高" value={Math.max(...rows.map(r => r.gdp))} />
</Row>

<Panel title="推演">
  如果增速是 **{rate}%**，明年是 {(total * (1 + rate / 100)).toFixed(0)} 亿元。

  <Slider value={rate} min={0} max={10} onChange={setRate} />
  <Chart type="bar" data={rows.map(r => ({ name: r.name, value: r.gdp }))} x="name" y="value" />
</Panel>

{rows.filter(r => r.growth > 5).map(r => <Stat key={r.name} label={r.name} value={r.growth} unit="%" />)}
`,
  scripts: `先说一句。

<script>
// 注释
const [open, setOpen] = useState(false)
const label = open
  ? '收起'
  : '展开'
function twice(n) {
  const k = 2
  return n * k
}
const list = [1, 2, 3]
  .map(n => twice(n))
  .filter(n => n > 2)
</script>

<Button onClick={() => setOpen(!open)}>{label}</Button>

{open && <Text>共 {list.join('、')}</Text>}
{open ? <Panel title={\`里面有 \${list.length} 个\`}>说明 {'{花括号}'} 和 "引号"</Panel> : null}

<script>
const Pair = ({ a, b }) => <Row><Stat label={a} value={b} /></Row>
</script>

<Pair a="甲" b={twice(21)} />
`,
  formulas: `## 求 $ax^2 + bx + c = 0$ 的根

其中 $a \\neq 0$，$\\Delta = b^{2} - 4ac$。门票 $5 到 $10，合计 \${1 + 1}，US$100。写成 \`f({ a, b })\` 或 \`<Text>\`，都是代码。

$$
x = \\frac{-b \\pm \\sqrt{\\Delta}}{2a}
$$

1. 先算 $\\Delta$：

   \`\`\`js
   const d = b ** 2 - 4 * a * c // {不是表达式}
   \`\`\`

2. 再看正负。\\(x_1\\) 和 \\(x_2\\)：

   $$x_1 + x_2 = -\\frac{b}{a}$$

| 条件 | 根 |
|---|---|
| $\\Delta > 0$ | \`a|b\` 两个 |
| $P(A|B)$ | $5 |

{\`现在 $y = \${2}x^2$\`}，<Text>$\\frac{a}{b}$ 和 {1 + 1}</Text>。

\\[
a = b
\\]
\`\`\`js
最后 {也是} 代码
\`\`\``,
  expressions: `<script>
const [n, setN] = useState(3)
</script>
{n ? \`甲有 \${n} 个。\` : ''}{n > 1 ? '不算少。' : ''}

{n ? <>乙有 <b>{n + 1}</b> 个。</> : null}
{n} {<b>个</b>}
{n > 5 ? '很多。' : ''}

<Panel>
{n}

<Stat label="丙" value={n} />
{<>前面{n}<Stat label="丁" value={n} />后面</>}
{['戊', '己'].map((name) => <div key={name}><b>{name}</b>：{n}</div>)}
</Panel>

> {n ? '引用' : ''}`,
  untidy: `\`\`\`jsx
<Panel title="没关好的标签">
  <Stat label="少了斜杠" value={3}>
  <Text>不换行的 < 号 和 a<b 以及 3 > 2</Text>
  <Row>
    <Stat label='单引号' value="12" tone="purple"/>
</Panel>

<!-- 注释 -->
{/* 另一种注释 */}
<Widget><Text>里面还在</Text></Widget>

最后 {"}"} 一句 \\{不是表达式\\}
\`\`\``,
}
