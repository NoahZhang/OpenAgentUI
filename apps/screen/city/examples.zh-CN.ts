import type { Example } from '../../../examples/city/shared/sample/examples.ts'

/** Finished answers for the sample city, see examples/city/shared/sample/examples.ts for what they are good for. */
export const examples: Example[] = [
  {
    id: 'overview',
    ask: '看一下全市的整体情况',
    teach: true,
    answer: `<script>
const districts = useData('District', { sort: '-gdp' })
const firms = useData('Enterprise', { sort: '-revenue' })
const [metric, setMetric] = useState('gdp')
const [picked, setPicked] = useState(null)
</script>

## 四个区合计 {districts.reduce((s, d) => s + d.gdp, 0).toLocaleString()} 亿元，{districts[0].name}最高

<Scene>
  <CityMap regions={districts} height={metric} points={firms} focus={picked} onPick={hit => setPicked(hit.name)} />
</Scene>

<script>
const events = useData('Event')
// 点了一家企业，两边就看它所在的区
const place = firms.find(f => f.name === picked)?.district ?? picked
const here = districts.filter(d => !place || d.name === place)
const near = firms.filter(f => !place || f.district === place)
const news = events.filter(e => near.some(f => f.name === e.enterprise))
const gdp = here.reduce((s, d) => s + d.gdp, 0)
</script>

<Top>
  <Stat label={\`\${place ?? '全市'} GDP\`} value={gdp} unit="亿元" delta={here.reduce((s, d) => s + d.gdp * d.gdpGrowth, 0) / gdp} deltaLabel="同比" size="lg" />
  <Stat label="社零总额" value={here.reduce((s, d) => s + d.retail, 0)} unit="亿元" size="lg" />
  <Stat label="重点企业营收" value={near.reduce((s, f) => s + f.revenue, 0)} unit="亿元" size="lg" />
  <Stat label="近 30 天负向事件" value={news.filter(e => e.tone === '负向').length} unit="条" size="lg" />
</Top>

<Left>
  <Panel title="各区对比">
    <Segmented value={metric} onChange={setMetric} options={[{ value: 'gdp', label: 'GDP' }, { value: 'industryGrowth', label: '工业增速' }, { value: 'retail', label: '社零' }]} />
    <Chart type="bar" data={districts} x="name" y={metric} height="sm" />
  </Panel>
  <Panel title={\`\${place ?? '全市'}的重点企业\`}>
    <Chart type="bar" data={near.slice(0, 5)} x="name" y="revenue" height="sm" />
  </Panel>
</Left>

<script>
const projects = useData('Project', { sort: 'progress' })
</script>

<Right>
  <Panel title="产业事件">
    <List items={news.map(e => ({ title: e.title, note: \`\${e.enterprise}，\${e.impact}\`, tag: e.tone, tone: e.tone === '正向' ? 'good' : 'bad', enterprise: e.enterprise }))} onPick={item => setPicked(item.enterprise)} />
  </Panel>
  <Panel title="重点项目" note="竖线是计划进度">
    {projects.filter(p => !place || p.district === place).map(p => <Meter key={p.name} label={p.name} value={p.progress} target={p.planned} max={100} unit="%" tone={p.progress < p.planned ? 'warn' : 'accent'} />)}
  </Panel>
</Right>
`,
  },
  {
    id: 'chain',
    ask: '东岬海工的上下游有没有风险',
    teach: true,
    answer: `<script>
const name = '东岬海工'
const firms = useData('Enterprise')
const up = useData('Supply', { where: { target: name }, sort: '-value' })
const down = useData('Supply', { where: { source: name }, sort: '-value' })
const events = useData('Event')
const [focus, setFocus] = useState(name)
const partners = [...up.map(s => s.source), ...down.map(s => s.target)]
const news = events.filter(e => partners.includes(e.enterprise))
const risky = partners.filter(p => news.some(e => e.enterprise === p && e.tone === '负向'))
</script>

## {name}的 {partners.length} 家上下游里，{risky.length} 家近期有负向消息

<Scene>
  <CityMap points={firms} links={[...up, ...down]} focus={focus} onPick={hit => setFocus(hit.name)} />
</Scene>

<script>
const bought = up.reduce((s, x) => s + x.value, 0)
</script>

<Top>
  <Stat label="年采购额" value={bought} unit="亿元" size="lg" />
  <Stat label="来自有负向消息的供应商" value={up.filter(x => risky.includes(x.source)).reduce((s, x) => s + x.value, 0) / bought * 100} unit="%" digits={0} size="lg" />
  <Stat label="年供货额" value={down.reduce((s, x) => s + x.value, 0)} unit="亿元" size="lg" />
</Top>

<Left>
  <Panel title="向谁采购">
    <Chart type="bar" data={up} x="source" y="value" height="sm" />
  </Panel>
  <Panel title="卖给谁">
    <Table rows={down} columns={['target', 'value']} />
  </Panel>
</Left>

<script>
// 选中一家伙伴，右边只看它；选中自己或者空白处，看全部
const one = partners.includes(focus) ? firms.find(f => f.name === focus) : null
const shown = one ? news.filter(e => e.enterprise === one.name) : news
</script>

<Right>
  <Panel title={one ? one.name : '全部上下游'}>
    {one
      ? <Stat label={\`\${one.district}，\${one.chain}\`} value={one.revenue} unit="亿元" delta={one.growth} deltaLabel="营收同比" size="lg" />
      : <Stat label="近期有负向消息的" value={risky.length} unit="家" size="lg" />}
  </Panel>
  <Panel title="相关消息">
    {shown.length
      ? <List items={shown.map(e => ({ title: e.title, note: \`\${e.enterprise}，\${e.impact}\`, tag: e.tone, tone: e.tone === '正向' ? 'good' : 'bad', enterprise: e.enterprise }))} onPick={item => setFocus(item.enterprise)} />
      : <Text tone="muted">最近 30 天没有它的消息。</Text>}
  </Panel>
</Right>
`,
  },
  {
    id: 'compare',
    ask: '把东湾和禾丰放在一起比一比',
    teach: true,
    answer: `<script>
const names = ['东湾区', '禾丰区']
const pair = useData('District', { where: { name: names } })
const trend = useData('DistrictTrend', { where: { district: names } })
const [a, b] = pair
const bigger = a.gdp >= b.gdp ? a : b
const faster = a.gdpGrowth >= b.gdpGrowth ? a : b
</script>

## {bigger === faster ? \`\${bigger.name}总量和增速都领先\` : \`\${bigger.name}总量更大，\${faster.name}涨得更快\`}

<Scene>
  <Chart title="近 8 个季度的 GDP 增速" type="line" data={trend} x="quarter" y="gdpGrowth" group="district" />
</Scene>

<Top>
  <Stat label="GDP 相差" value={Math.abs(a.gdp - b.gdp)} unit="亿元" size="lg" />
  <Stat label="增速相差" value={Math.abs(a.gdpGrowth - b.gdpGrowth)} unit="个点" digits={1} size="lg" />
  <Stat label="社零相差" value={Math.abs(a.retail - b.retail)} unit="亿元" size="lg" />
</Top>

<script>
const firms = useData('Enterprise', { where: { district: names }, sort: '-revenue' })
// 左右两边的内容一样，一边一个区
const About = ({ d }) => (
  <>
    <Panel title={d.name}>
      <Stat label="GDP" value={d.gdp} unit="亿元" delta={d.gdpGrowth} deltaLabel="同比" size="lg" />
      <Stat label="工业增速" value={d.industryGrowth} unit="%" size="lg" />
    </Panel>
    <Panel title="重点企业">
      <Chart type="bar" data={firms.filter(f => f.district === d.name)} x="name" y="revenue" height="sm" />
    </Panel>
  </>
)
</script>

<Left><About d={a} /></Left>

<Right><About d={b} /></Right>
`,
  },
  {
    id: 'whatif',
    ask: '如果工业增速再提高一点，GDP 能多多少',
    answer: `<script>
const districts = useData('District', { sort: '-gdp' })
const [extra, setExtra] = useState(1)
const [picked, setPicked] = useState(null)
const rows = districts.map(d => ({ name: d.name, gdp: d.gdp, share: d.industryShare, gain: d.gdp * d.industryShare / 100 * extra / 100 }))
</script>

## 工业增速每高 1 个点，全市多出 {districts.reduce((s, d) => s + d.gdp * d.industryShare / 10000, 0).toFixed(1)} 亿元

<Scene>
  <CityMap regions={rows} height="gain" focus={picked} onPick={hit => setPicked(hit.name)} />
</Scene>

<script>
const here = rows.filter(r => !picked || r.name === picked)
const gain = here.reduce((s, r) => s + r.gain, 0)
</script>

<Top>
  <Stat label={\`\${picked ?? '全市'} GDP 增加\`} value={gain} unit="亿元" digits={1} size="lg" />
  <Stat label="相当于现在的" value={gain / here.reduce((s, r) => s + r.gdp, 0) * 100} unit="%" digits={2} size="lg" />
</Top>

<Left>
  <Panel title="拖动试试">
    <Slider label="工业增速再提高" value={extra} min={0} max={5} step={0.5} unit="个点" onChange={setExtra} />
    <Text tone="muted" size="sm">增加额 = GDP × 工业占比 × 提高的点数。只算工业本身，不含对其他行业的带动。</Text>
  </Panel>
</Left>

<Right>
  <Panel title="各区增加多少">
    <Chart type="bar" data={rows} x="name" y="gain" names={['增加额']} unit="亿元" height="sm" />
  </Panel>
  <Panel title="工业占比越高，多得越多">
    <Table rows={rows} columns={[{ key: 'name', label: '区' }, { key: 'share', label: '工业占比', unit: '%' }, { key: 'gain', label: '增加额', unit: '亿元', digits: 1 }]} />
  </Panel>
</Right>
`,
  },
  {
    id: 'network',
    ask: '画一张企业供应关系网，点一家看它牵连谁',
    answer: `<script>
const firms = useData('Enterprise')
const links = useData('Supply')
const events = useData('Event')
const bad = events.filter(e => e.tone === '负向').map(e => e.enterprise)
const [picked, setPicked] = useState('东岬海工')
const mine = links.filter(l => l.source === picked || l.target === picked).sort((a, b) => b.value - a.value)
const near = [...new Set(mine.map(l => (l.source === picked ? l.target : l.source)))]
const risky = near.filter(n => bad.includes(n))
const linked = firms.filter(f => links.some(l => l.source === f.name || l.target === f.name))
</script>

## {picked}直接牵连 {near.length} 家企业，{risky.length ? \`其中 \${risky.length} 家近期有负向消息\` : '近期都没有负向消息'}

<Scene>
  <Graph
    nodes={linked.map(f => ({ id: f.name, value: f.revenue, unit: '亿元', group: f.chain, tone: bad.includes(f.name) ? 'warn' : 'neutral' }))}
    links={links.map(l => ({ ...l, label: l.value.toFixed(1) }))}
    picked={picked}
    onPick={f => setPicked(f.id)}
  />
</Scene>

<Left>
  <Panel title={\`\${picked}的往来\`}>
    <Table rows={mine.map(l => ({ way: l.source === picked ? '供货给' : '采购自', name: l.source === picked ? l.target : l.source, value: l.value }))} columns={[{ key: 'way', label: '关系' }, { key: 'name', label: '企业' }, { key: 'value', label: '年供货额', unit: '亿元', digits: 1 }]} />
  </Panel>
</Left>

<script>
const news = events.filter(e => e.enterprise === picked || near.includes(e.enterprise))
</script>

<Right>
  <Panel title="它们的消息" note="标黄的近期有负向消息">
    {news.length
      ? <List items={news.map(e => ({ title: e.title, note: \`\${e.enterprise}，\${e.impact}\`, tag: e.tone, tone: e.tone === '正向' ? 'good' : 'bad' }))} />
      : <Text tone="muted">最近 30 天没有消息。</Text>}
  </Panel>
</Right>
`,
  },
  {
    id: 'outage',
    ask: '如果听涛船舶停产，影响有多大',
    answer: `<script>
const name = '听涛船舶'
const all = useData('Supply')
const out = all.filter(s => s.source === name).sort((a, b) => b.value - a.value)
const [cut, setCut] = useState(100)
const [cover, setCover] = useState(30)
const lost = out.map(s => {
  const total = all.filter(x => x.target === s.target).reduce((n, x) => n + x.value, 0)
  const gap = s.value * cut / 100 * (1 - cover / 100)
  return { target: s.target, value: s.value, gap, share: gap / total * 100 }
})
const worst = lost[0]
</script>

## {worst ? \`\${worst.target}会缺 \${worst.gap.toFixed(1)} 亿元的供货，占它采购的 \${worst.share.toFixed(0)}%\` : '没有企业直接向它采购'}

<Scene>
  <Chart type="sankey" data={all.filter(s => s.source === name || s.target === worst?.target || s.source === worst?.target)} unit="亿元" />
</Scene>

<Left>
  <Panel title="假设">
    <Slider label="停产比例" value={cut} min={0} max={100} step={10} unit="%" onChange={setCut} />
    <Slider label="能从别处补上" value={cover} min={0} max={100} step={5} unit="%" onChange={setCover} />
    <Text tone="muted" size="sm">只算直接供货，没有算停工待料的时间损失。</Text>
  </Panel>
</Left>

<script>
const onward = worst ? all.filter(s => s.source === worst.target) : []
</script>

<Right>
  <Panel title="供货缺口">
    <Stat label="合计" value={lost.reduce((s, x) => s + x.gap, 0)} unit="亿元" digits={1} size="hero" />
  </Panel>
  <Panel title="再往下会牵连谁">
    {onward.length
      ? <List items={onward.map(s => ({ title: s.target, note: \`每年从\${s.source}采购 \${s.value} 亿元\` }))} />
      : <Text tone="muted">没有别的企业向它采购。</Text>}
  </Panel>
</Right>
`,
  },
  {
    id: 'surge',
    ask: '风暴潮来的时候，海堤要多高才挡得住',
    answer: `<script>
const [tide, setTide] = useState(1.2)
const [wind, setWind] = useState(24)
const [crest, setCrest] = useState(5.5)
// 简化公式：风越大，水被推得越高，浪也越大
const surge = 0.0034 * wind * wind
const wave = 0.075 * wind
const water = tide + surge
const spare = crest - water - wave / 2
const t = useTime()
const Y = m => 262 - m * 21
const surface = Array.from({ length: 45 }, (_, i) => {
  const x = i * 10
  return \`\${x},\${(Y(water) - wave / 2 * 21 * Math.sin(x / 26 - t * 2.4)).toFixed(1)}\`
}).join(' ')
const flood = Math.min(1.6, Math.max(0, -spare))
</script>

## {spare >= 0 ? \`挡得住，堤顶比浪尖还高 \${spare.toFixed(1)} 米\` : \`挡不住，浪尖会高出堤顶 \${Math.abs(spare).toFixed(1)} 米\`}

<Scene>
  <svg viewBox="0 0 640 330">
    <polygon points={\`0,300 \${surface} 440,300\`} fill="blue" opacity="0.75" />
    <rect smooth x="500" y={Y(0.6 + flood)} width="140" height={flood * 21} fill="blue" opacity="0.6" />
    <polygon points={\`400,300 442,\${Y(crest)} 486,\${Y(crest)} 520,300\`} fill="muted" />
    <rect x="0" y="292" width="640" height="38" fill="soft" />
    <rect x="500" y={Y(0.6)} width="140" height="60" fill="soft" />
    {[540, 580, 612].map((x, i) => (
      <path key={x} d={\`M \${x - 13} \${Y(0.6)} v \${-24 - i * 8} l 13 -13 l 13 13 v \${24 + i * 8} z\`} fill="panel" stroke="muted" strokeWidth="2" />
    ))}

    <line x1="0" y1={Y(0)} x2="400" y2={Y(0)} stroke="text" strokeDasharray="3 6" opacity="0.6" />
    <text x="8" y={Y(0) + 18} fontSize="13">平均海面</text>
    {[['潮位', 0, tide], ['增水', tide, water], ['半个浪高', water, water + wave / 2]].map(([name, from, to], i) => (
      <g key={name}>
        <line x1={150 + i * 74} y1={Y(from)} x2={150 + i * 74} y2={Y(to)} stroke="text" strokeWidth="3" />
        <text x={157 + i * 74} y={(Y(from) + Y(to)) / 2 + 5} fontSize="13">{name} {(to - from).toFixed(1)}</text>
      </g>
    ))}

    <line x1="430" y1={Y(crest)} x2="498" y2={Y(crest)} stroke={spare >= 0 ? 'good' : 'bad'} strokeWidth="9" strokeLinecap="round" onDrag={p => setCrest(Math.max(2, Math.min(10, Math.round((262 - p.y) / 2.1) / 10)))} />
    <text x="464" y={Y(crest) - 14} textAnchor="middle" fontWeight="700">堤顶 {crest.toFixed(1)} 米</text>
  </svg>
</Scene>

<Left>
  <Panel title="条件" note="堤顶可以上下拖动">
    <Slider label="风速" value={wind} min={0} max={45} step={1} unit="米/秒" onChange={setWind} />
    <Slider label="潮位" value={tide} min={-1} max={2.5} step={0.1} unit="米" onChange={setTide} />
  </Panel>
</Left>

<Right>
  <Panel title="堤顶至少要多高">
    <Stat label="平均海面以上" value={water + wave / 2} unit="米" digits={1} size="hero" />
  </Panel>
  <Panel title="为什么风最要紧">
    <Text>风速翻一倍，水会被推高到四倍。强台风碰上天文大潮最危险。</Text>
    <Text tone="muted" size="sm">这里用的是简化公式，只用来讲道理，不能当作工程依据。</Text>
  </Panel>
</Right>
`,
  },
  {
    id: 'overview-bad',
    base: 'overview',
    ask: '事件只看负向的',
    answer: `<<<<<<< SEARCH
  <Panel title="产业事件">
    <List items={news.map(e =>
=======
  <Panel title="负向事件">
    <List items={news.filter(e => e.tone === '负向').map(e =>
>>>>>>> REPLACE
`,
  },
  {
    id: 'overview-goals',
    base: 'overview',
    ask: '左边加上民生指标，没达标的标出来',
    answer: `<<<<<<< SEARCH
<Left>
=======
<script>
const goals = useData('Indicator')
</script>

<Left>
>>>>>>> REPLACE
<<<<<<< SEARCH
</Left>
=======
  <Panel title="民生指标完成率" note="竖线是目标">
    {goals.map(g => <Meter key={g.name} label={g.name} value={g.value} target={g.target} max={100} unit="%" tone={g.value < g.target ? 'warn' : 'good'} />)}
  </Panel>
</Left>
>>>>>>> REPLACE
`,
  },
]
