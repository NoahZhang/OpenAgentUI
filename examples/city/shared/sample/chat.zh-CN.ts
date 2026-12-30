import type { Example } from './examples.ts'

export const chatExamples: Example[] = [
  {
    id: 'short',
    ask: 'GDP 到底算的是什么？',
    teach: true,
    answer: `GDP 是一个地方一年里新生产出来的全部价值，每一份只算一次：算面包，就不再另算做面包的面粉。

它说明这里生产和卖出了多少，但不说明钱归了谁、过程中消耗了什么、人们过得怎么样。没有人付钱的劳动，例如照顾自己的孩子，完全不在里面。
`,
  },
  {
    id: 'fastest',
    ask: '哪个区增长最快，能一直保持吗？',
    teach: true,
    answer: `<script>
const trend = useData('DistrictTrend')
const names = [...new Set(trend.map(t => t.district))]
const of = name => trend.filter(t => t.district === name)
const last = names.map(name => ({ name, now: of(name).at(-1).gdpGrowth, before: of(name)[0].gdpGrowth })).sort((a, b) => b.now - a.now)
const [first, second] = last
</script>

是**{first.name}**，最近一个季度增长 {first.now}%。其次是{second.name}，{second.now}%。

<Chart type="line" data={trend} x="quarter" y="gdpGrowth" group="district" unit="%" />

<script>
const rising = last.filter(d => d.now > d.before)
</script>

能不能保持，从这些数据里看不出来。能看出来的是：{names.length} 个区里有 {rising.length} 个比两年前增长得更快，{first.name}{first.now > first.before ? \`这段时间提高了 \${(first.now - first.before).toFixed(1)} 个点\` : '现在反而比那时慢'}。
`,
  },
  {
    id: 'price',
    ask: '海岬医疗给员工涨薪 3%，要多花多少？',
    teach: true,
    answer: `<script>
const firm = useData('Enterprise', { where: { name: '海岬医疗' } })[0]
</script>

数据里没有它的工资支出，只有营收 {firm.revenue} 亿元。调一下工资占营收的比例，就能看到涨薪要多花多少：

<script>
const [share, setShare] = useState(30)
const [rise, setRise] = useState(3)
const cost = firm.revenue * share / 100 * rise / 100
</script>

<Box tone="none" border>
  <Slider label="工资占营收" value={share} min={5} max={60} step={1} unit="%" onChange={setShare} />
  <Slider label="涨薪" value={rise} min={0} max={10} step={0.5} unit="%" onChange={setRise} />
  <Stat label="一年多花" value={cost} unit="亿元" digits={2} size="lg" />
</Box>

制造企业的工资大约占营收的 15% 到 35%。这家企业具体是多少，要问它的财务。
`,
  },
  {
    id: 'depend',
    ask: '蓝湾复材如果关门，谁会受影响？',
    answer: `<script>
const name = '蓝湾复材'
const links = useData('Supply')
const direct = links.filter(l => l.source === name).sort((a, b) => b.value - a.value)
const share = l => l.value / links.filter(x => x.target === l.target).reduce((s, x) => s + x.value, 0) * 100
</script>

首先是**{direct[0].target}**：它在本市的采购有 {share(direct[0]).toFixed(0)}% 来自{name}。{direct.length > 1 ? \`\${direct[1].target}是 \${share(direct[1]).toFixed(0)}%。\` : ''}

<script>
const next = links.filter(l => direct.some(d => d.target === l.source))
</script>

<Graph
  links={[...direct, ...next].map(l => ({ ...l, label: \`\${l.value} 亿元\`, tone: l.source === name ? 'warn' : 'neutral' }))}
  picked={name}
  height="sm"
/>

<script>
const news = useData('Event', { where: { enterprise: name } })
</script>

{next.length ? \`再往后会波及\${[...new Set(next.map(l => l.target))].join('、')}，前提是它们找不到别的供应商。\` : '影响到这里为止。'}{news.length ? \`这家企业近期值得留意：「\${news[0].title}」（\${news[0].date}）。\` : ''}
`,
  },
  {
    id: 'plan',
    ask: '帮我准备一下，去走访四家有负向消息的企业',
    answer: `<script>
const bad = useData('Event', { where: { tone: '负向' } })
</script>

一共 {bad.length} 家，附上要问的事。走访完一家就勾掉一家：

<script>
const firms = useData('Enterprise')
const stops = bad.map(e => ({ ...e, firm: firms.find(f => f.name === e.enterprise) }))
const [done, setDone] = useState([])
const tick = name => setDone(done.includes(name) ? done.filter(x => x !== name) : [...done, name])
</script>

<Grid>
  {stops.map(s => (
    <Box key={s.enterprise} tone={done.includes(s.enterprise) ? 'good' : 'neutral'}>
      <Checkbox label={s.enterprise} value={done.includes(s.enterprise)} onChange={() => tick(s.enterprise)} />
      <Text size="sm" tone="muted">{s.firm.district}，营收{s.firm.growth > 0 ? '增长' : '下降'} {Math.abs(s.firm.growth)}%</Text>
      {s.title}，{s.impact}。
    </Box>
  ))}
</Grid>

{done.length === stops.length ? '全部走访完了。' : \`还有 \${stops.length - done.length} 家。\`}有三个问题对每家都适用：

1. 没有外部帮助，还能撑多久？
2. 上下游里，哪些企业需要提前知道？
3. 一个月之内，市里能做什么？
`,
  },
]
