/**
 * Answers written from the prompt alone, in the looser style models use: loops that change objects,
 * helper functions, Markdown tables, and a request the data cannot answer. All of them must draw.
 */
export const MORE: { ask: string; answer: string }[] = [
  {
    ask: '各产业链哪个掉得最厉害',
    answer: `<script>
const firms = useData('Enterprise')
const chains = []
for (const f of firms) {
  let c = chains.find(x => x.name === f.chain)
  if (!c) {
    c = { name: f.chain, revenue: 0, weighted: 0, count: 0 }
    chains.push(c)
  }
  c.revenue += f.revenue
  c.weighted += f.revenue * f.growth
  c.count += 1
}
const rows = chains.map(c => ({ name: c.name, revenue: c.revenue, growth: Math.round(c.weighted / c.revenue * 10) / 10, count: c.count })).sort((a, b) => a.growth - b.growth)
const worst = rows[0]
const [picked, setPicked] = useState(null)
const current = picked ?? worst?.name
const members = firms.filter(f => f.chain === current).sort((a, b) => b.revenue - a.revenue)
</script>

# {worst.name}掉得最厉害，营收下降 {Math.abs(worst.growth)}%

<Row>
  <Stat label="下降的产业链" value={rows.filter(r => r.growth < 0).length} unit="条" size="lg" />
  <Stat label="增长最快" value={rows[rows.length - 1].name} note={\`增长 \${rows[rows.length - 1].growth}%\`} size="lg" />
  <Stat label="重点企业总营收" value={rows.reduce((s, r) => s + r.revenue, 0)} unit="亿元" size="lg" />
</Row>

<Row cols="3:2">
  <Panel title="各产业链营收增速" note="按营收加权">
    <Chart type="column" data={rows} x="name" y="growth" unit="%" names={['营收增速']} onPick={r => setPicked(r.name)} />
  </Panel>
  <Panel title={\`\${current}的企业\`}>
    <Table rows={members} columns={['name', 'district', 'revenue', 'growth']} />
  </Panel>
</Row>
`,
  },
  {
    ask: '企业规模和增速有没有关系',
    answer: `<script>
const firms = useData('Enterprise', { sort: '-revenue' })
const [name, setName] = useState('')
const one = firms.find(f => f.name === name) ?? firms[0]
const big = firms.slice(0, Math.ceil(firms.length / 2))
const small = firms.slice(Math.ceil(firms.length / 2))
const avg = list => list.reduce((s, f) => s + f.growth, 0) / list.length
const gap = avg(big) - avg(small)
</script>

## 营收大的一半企业，平均增速{gap >= 0 ? '高' : '低'} {Math.abs(gap).toFixed(1)} 个点

<Row cols="2:1">
  <Panel title="营收和增速" note="点一个点看详情">
    <Chart type="scatter" data={firms} x="revenue" y="growth" group="chain" height="lg" onPick={f => setName(f.name)} />
  </Panel>
  <Col>
    <Panel title={one.name}>
      <Row>
        <Stat label="营收" value={one.revenue} unit="亿元" />
        <Stat label="增速" value={one.growth} unit="%" />
      </Row>
      <Text tone="muted">{one.district}，{one.chain}</Text>
    </Panel>
    <Row>
      <Stat label="大企业平均增速" value={avg(big)} unit="%" digits={1} />
      <Stat label="小企业平均增速" value={avg(small)} unit="%" digits={1} />
    </Row>
  </Col>
</Row>
`,
  },
  {
    ask: '画一下全市的供应链',
    answer: `<script>
const links = useData('Supply', { sort: '-value' })
const firms = useData('Enterprise')
const buyers = {}
links.forEach(l => { buyers[l.target] = (buyers[l.target] || 0) + l.value })
const top = Object.entries(buyers).sort((a, b) => b[1] - a[1])[0]
const chainOf = n => firms.find(f => f.name === n)?.chain ?? '其他'
const cross = links.filter(l => chainOf(l.source) !== chainOf(l.target))
</script>

## {links.length} 条供货关系，{top[0]}采购最多，{cross.length} 条跨产业链

| 指标 | 数值 |
| --- | ---: |
| 供货总额 | {links.reduce((s, l) => s + l.value, 0).toFixed(1)} 亿元 |
| 最大一笔 | {links[0].source} → {links[0].target}，{links[0].value} 亿元 |

<Row cols="1:1">
  <Panel title="谁供给谁">
    <Graph links={links} height="lg" onPick={n => dispatch('ask', { text: n.id + '的情况怎么样' })} />
  </Panel>
  <Panel title="金额流向">
    <Chart type="sankey" data={links} height="lg" />
  </Panel>
</Row>

- 跨产业链的关系：{cross.map(l => \`\${l.source} → \${l.target}\`).join('；')}
`,
  },
  {
    ask: '今年旅游人数多少',
    answer: `## 现在的数据里没有旅游人数

可以看到的是各区的经济指标、重点企业、产业事件、重点项目和民生指标。

<Row>
  <Button tone="main" onClick={() => dispatch('ask', { text: '看一下全市的整体情况' })}>看全市整体情况</Button>
  <Button onClick={() => dispatch('ask', { text: '民生指标完成得怎么样' })}>看民生指标</Button>
</Row>
`,
  },
  {
    ask: '做一个企业筛选器',
    answer: `<script>
const firms = useData('Enterprise')
const news = useData('Event', { sort: '-date' })
const [district, setDistrict] = useState('全部')
const [chain, setChain] = useState('全部')
const [onlyDown, setOnlyDown] = useState(false)
const [word, setWord] = useState('')
const chains = ['全部', ...firms.map(f => f.chain).filter((c, i, all) => all.indexOf(c) === i)]
const list = firms
  .filter(f => district === '全部' || f.district === district)
  .filter(f => chain === '全部' || f.chain === chain)
  .filter(f => !onlyDown || f.growth < 0)
  .filter(f => f.name.includes(word.trim()))
  .sort((a, b) => b.revenue - a.revenue)
function reset() {
  setDistrict('全部')
  setChain('全部')
  setOnlyDown(false)
  setWord('')
}
</script>

## 符合条件的有 {list.length} 家，合计营收 {list.reduce((s, f) => s + f.revenue, 0)} 亿元

<Panel title="条件">
  <Row>
    <Segmented label="区" value={district} onChange={setDistrict} options={['全部', '临港区', '东湾区', '禾丰区', '西岭区']} />
    <Select label="产业链" value={chain} options={chains} onChange={setChain} />
    <TextInput label="名称包含" value={word} placeholder="例如 海" onChange={setWord} />
    <Toggle label="只看下降的" value={onlyDown} onChange={setOnlyDown} />
    <Button tone="quiet" onClick={reset}>清空</Button>
  </Row>
</Panel>

<Row cols="3:2">
  <Panel title="企业">
    {list.length === 0 ? <Callout tone="info">没有符合条件的企业，放宽一点条件试试。</Callout> : <Table rows={list} columns={['name', 'district', 'chain', 'revenue', 'growth']} />}
  </Panel>
  <Panel title="在哪里">
    <CityMap points={list} view="2d" />
  </Panel>
</Row>

<Panel title="最近的消息">
  <List items={news.map(e => ({ title: e.title, note: e.enterprise, time: e.date }))} limit={4} />
</Panel>
`,
  },
  {
    ask: '四个区轮着看，再和第一名比一比',
    answer: `<script>
const districts = useData('District', { sort: '-gdp' })
const trend = useData('DistrictTrend')
const [paused, setPaused] = useState(false)
const [at, setAt] = useState(0)
const n = useTick(5)
const i = districts.length ? (paused ? at : n) % districts.length : 0
const d = districts[i]
const mine = trend.filter(t => t.district === d.name)
const sides = [{ key: 'gdpGrowth', name: 'GDP' }, { key: 'industryGrowth', name: '工业' }, { key: 'investmentGrowth', name: '投资' }]
</script>

# {d.name}

<Row>
  <Stat label="GDP" value={d.gdp} unit="亿元" delta={d.gdpGrowth} deltaLabel="同比" size="hero" />
  <Stat label="工业增速" value={d.industryGrowth} unit="%" size="hero" />
</Row>

<Row cols="3:2">
  <Panel title="近 8 个季度">
    <Chart type="area" data={mine} x="quarter" y={['gdpGrowth', 'industryGrowth']} unit="%" />
  </Panel>
  <Panel title="和第一名比">
    <Chart type="radar" data={sides.map(s => ({ name: s.name, a: d[s.key], b: districts[0][s.key] }))} x="name" y={['a', 'b']} names={[d.name, districts[0].name]} />
  </Panel>
</Row>

<Row>
  {districts.map((x, k) => <Button key={x.name} tone={k === i ? 'main' : 'normal'} onClick={() => { setAt(k); setPaused(true) }}>{x.name}</Button>)}
  <Button tone="quiet" onClick={() => setPaused(!paused)}>{paused ? '继续' : '停在这里'}</Button>
</Row>
`,
  },
]
