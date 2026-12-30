import type { Example } from '../../../examples/city/shared/sample/examples.ts'

/** Finished answers for the sample city, see examples/city/shared/sample/examples.ts for what they are good for. */
export const examples: Example[] = [
  {
    id: 'overview',
    ask: 'How is the whole city doing?',
    teach: true,
    answer: `<script>
const districts = useData('District', { sort: '-gdp' })
const firms = useData('Enterprise', { sort: '-revenue' })
const [metric, setMetric] = useState('gdp')
const [picked, setPicked] = useState(null)
</script>

## \${districts.reduce((s, d) => s + d.gdp, 0).toLocaleString()}m from {districts.length} districts, most of it from {districts[0].name}

<Scene>
  <CityMap regions={districts} height={metric} points={firms} focus={picked} onPick={hit => setPicked(hit.name)} />
</Scene>

<script>
const events = useData('Event')
// With a company picked, the panels are about the district it is in
const place = firms.find(f => f.name === picked)?.district ?? picked
const here = districts.filter(d => !place || d.name === place)
const near = firms.filter(f => !place || f.district === place)
const news = events.filter(e => near.some(f => f.name === e.enterprise))
const gdp = here.reduce((s, d) => s + d.gdp, 0)
</script>

<Top>
  <Stat label={\`GDP, \${place ?? 'whole city'}\`} value={gdp} unit="$m" delta={here.reduce((s, d) => s + d.gdp * d.gdpGrowth, 0) / gdp} deltaLabel="on last year" size="lg" />
  <Stat label="Retail sales" value={here.reduce((s, d) => s + d.retail, 0)} unit="$m" size="lg" />
  <Stat label="Key companies' revenue" value={near.reduce((s, f) => s + f.revenue, 0)} unit="$m" size="lg" />
  <Stat label="Bad news, last 30 days" value={news.filter(e => e.tone === 'Bad').length} size="lg" />
</Top>

<Left>
  <Panel title="Districts compared">
    <Segmented value={metric} onChange={setMetric} options={[{ value: 'gdp', label: 'GDP' }, { value: 'industryGrowth', label: 'Industry' }, { value: 'retail', label: 'Retail' }]} />
    <Chart type="bar" data={districts} x="name" y={metric} height="sm" />
  </Panel>
  <Panel title={\`Key companies, \${place ?? 'whole city'}\`}>
    <Chart type="bar" data={near.slice(0, 5)} x="name" y="revenue" height="sm" />
  </Panel>
</Left>

<script>
const projects = useData('Project', { sort: 'progress' })
</script>

<Right>
  <Panel title="News">
    <List items={news.map(e => ({ title: e.title, note: \`\${e.enterprise}: \${e.impact}\`, tag: e.tone, tone: e.tone === 'Good' ? 'good' : 'bad', enterprise: e.enterprise }))} onPick={item => setPicked(item.enterprise)} />
  </Panel>
  <Panel title="Projects" note="The line is the plan">
    {projects.filter(p => !place || p.district === place).map(p => <Meter key={p.name} label={p.name} value={p.progress} target={p.planned} max={100} unit="%" tone={p.progress < p.planned ? 'warn' : 'accent'} />)}
  </Panel>
</Right>
`,
  },
  {
    id: 'chain',
    ask: 'Are the partners of Eastpoint Offshore at risk?',
    teach: true,
    answer: `<script>
const name = 'Eastpoint Offshore'
const firms = useData('Enterprise')
const up = useData('Supply', { where: { target: name }, sort: '-value' })
const down = useData('Supply', { where: { source: name }, sort: '-value' })
const events = useData('Event')
const [focus, setFocus] = useState(name)
const partners = [...up.map(s => s.source), ...down.map(s => s.target)]
const news = events.filter(e => partners.includes(e.enterprise))
const risky = partners.filter(p => news.some(e => e.enterprise === p && e.tone === 'Bad'))
</script>

## {risky.length} of the {partners.length} partners of {name} had bad news lately

<Scene>
  <CityMap points={firms} links={[...up, ...down]} focus={focus} onPick={hit => setFocus(hit.name)} />
</Scene>

<script>
const bought = up.reduce((s, x) => s + x.value, 0)
</script>

<Top>
  <Stat label="Buys per year" value={bought} unit="$m" size="lg" />
  <Stat label="Of that from suppliers with bad news" value={up.filter(x => risky.includes(x.source)).reduce((s, x) => s + x.value, 0) / bought * 100} unit="%" digits={0} size="lg" />
  <Stat label="Supplies per year" value={down.reduce((s, x) => s + x.value, 0)} unit="$m" size="lg" />
</Top>

<Left>
  <Panel title="Buys from">
    <Chart type="bar" data={up} x="source" y="value" height="sm" />
  </Panel>
  <Panel title="Supplies">
    <Table rows={down} columns={['target', 'value']} />
  </Panel>
</Left>

<script>
// With a partner picked, the right side is about it. With the company itself or nothing, about all of them
const one = partners.includes(focus) ? firms.find(f => f.name === focus) : null
const shown = one ? news.filter(e => e.enterprise === one.name) : news
</script>

<Right>
  <Panel title={one ? one.name : 'All partners'}>
    {one
      ? <Stat label={\`\${one.chain}, \${one.district}\`} value={one.revenue} unit="$m" delta={one.growth} deltaLabel="revenue on last year" size="lg" />
      : <Stat label="With bad news lately" value={risky.length} size="lg" />}
  </Panel>
  <Panel title="News about it">
    {shown.length
      ? <List items={shown.map(e => ({ title: e.title, note: \`\${e.enterprise}: \${e.impact}\`, tag: e.tone, tone: e.tone === 'Good' ? 'good' : 'bad', enterprise: e.enterprise }))} onPick={item => setFocus(item.enterprise)} />
      : <Text tone="muted">No news in the last 30 days.</Text>}
  </Panel>
</Right>
`,
  },
  {
    id: 'compare',
    ask: 'Compare Eastbay and Millfield',
    teach: true,
    answer: `<script>
const names = ['Eastbay', 'Millfield']
const pair = useData('District', { where: { name: names } })
const trend = useData('DistrictTrend', { where: { district: names } })
const [a, b] = pair
const bigger = a.gdp >= b.gdp ? a : b
const faster = a.gdpGrowth >= b.gdpGrowth ? a : b
</script>

## {bigger === faster ? \`\${bigger.name} is larger and grows faster, too\` : \`\${bigger.name} is larger, \${faster.name} grows faster\`}

<Scene>
  <Chart title="GDP growth in the last 8 quarters" type="line" data={trend} x="quarter" y="gdpGrowth" group="district" />
</Scene>

<Top>
  <Stat label="GDP apart" value={Math.abs(a.gdp - b.gdp)} unit="$m" size="lg" />
  <Stat label="Growth apart, in points" value={Math.abs(a.gdpGrowth - b.gdpGrowth)} digits={1} size="lg" />
  <Stat label="Retail apart" value={Math.abs(a.retail - b.retail)} unit="$m" size="lg" />
</Top>

<script>
const firms = useData('Enterprise', { where: { district: names }, sort: '-revenue' })
// The same on both sides, one district each
const About = ({ d }) => (
  <>
    <Panel title={d.name}>
      <Stat label="GDP" value={d.gdp} unit="$m" delta={d.gdpGrowth} deltaLabel="on last year" size="lg" />
      <Stat label="Industrial growth" value={d.industryGrowth} unit="%" size="lg" />
    </Panel>
    <Panel title="Key companies">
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
    ask: 'What if industry grew a little faster?',
    answer: `<script>
const districts = useData('District', { sort: '-gdp' })
const [extra, setExtra] = useState(1)
const [picked, setPicked] = useState(null)
const rows = districts.map(d => ({ name: d.name, gdp: d.gdp, share: d.industryShare, gain: d.gdp * d.industryShare / 100 * extra / 100 }))
</script>

## Every point of industrial growth is worth \${districts.reduce((s, d) => s + d.gdp * d.industryShare / 10000, 0).toFixed(1)}m

<Scene>
  <CityMap regions={rows} height="gain" focus={picked} onPick={hit => setPicked(hit.name)} />
</Scene>

<script>
const here = rows.filter(r => !picked || r.name === picked)
const gain = here.reduce((s, r) => s + r.gain, 0)
</script>

<Top>
  <Stat label={\`More GDP, \${picked ?? 'whole city'}\`} value={gain} unit="$m" digits={1} size="lg" />
  <Stat label="Compared to today" value={gain / here.reduce((s, r) => s + r.gdp, 0) * 100} unit="%" digits={2} size="lg" />
</Top>

<Left>
  <Panel title="Try it">
    <Slider label="Extra industrial growth, in points" value={extra} min={0} max={5} step={0.5} onChange={setExtra} />
    <Text tone="muted" size="sm">GDP × share of industry × points. Industry alone, without what it does for others.</Text>
  </Panel>
</Left>

<Right>
  <Panel title="More GDP by district">
    <Chart type="bar" data={rows} x="name" y="gain" names={['More GDP']} unit="$m" height="sm" />
  </Panel>
  <Panel title="The more industry, the more it helps">
    <Table rows={rows} columns={[{ key: 'name', label: 'District' }, { key: 'share', label: 'Industry', unit: '%' }, { key: 'gain', label: 'More GDP', unit: '$m', digits: 1 }]} />
  </Panel>
</Right>
`,
  },
  {
    id: 'network',
    ask: 'Draw who supplies whom, and let me click a company',
    answer: `<script>
const firms = useData('Enterprise')
const links = useData('Supply')
const events = useData('Event')
const bad = events.filter(e => e.tone === 'Bad').map(e => e.enterprise)
const [picked, setPicked] = useState('Eastpoint Offshore')
const mine = links.filter(l => l.source === picked || l.target === picked).sort((a, b) => b.value - a.value)
const near = [...new Set(mine.map(l => (l.source === picked ? l.target : l.source)))]
const risky = near.filter(n => bad.includes(n))
const linked = firms.filter(f => links.some(l => l.source === f.name || l.target === f.name))
</script>

## {picked} depends on {near.length} others, {risky.length ? \`and \${risky.length} of them had bad news lately\` : 'none of them with bad news lately'}

<Scene>
  <Graph
    nodes={linked.map(f => ({ id: f.name, value: f.revenue, unit: '$m', group: f.chain, tone: bad.includes(f.name) ? 'warn' : 'neutral' }))}
    links={links.map(l => ({ ...l, label: l.value.toFixed(1) }))}
    picked={picked}
    onPick={f => setPicked(f.id)}
  />
</Scene>

<Left>
  <Panel title={\`Partners of \${picked}\`}>
    <Table rows={mine.map(l => ({ way: l.source === picked ? 'Supplies' : 'Buys from', name: l.source === picked ? l.target : l.source, value: l.value }))} columns={[{ key: 'way', label: '' }, { key: 'name', label: 'Company' }, { key: 'value', label: 'Per year', unit: '$m', digits: 1 }]} />
  </Panel>
</Left>

<script>
const news = events.filter(e => e.enterprise === picked || near.includes(e.enterprise))
</script>

<Right>
  <Panel title="News about them" note="Yellow ones had bad news">
    {news.length
      ? <List items={news.map(e => ({ title: e.title, note: \`\${e.enterprise}: \${e.impact}\`, tag: e.tone, tone: e.tone === 'Good' ? 'good' : 'bad' }))} />
      : <Text tone="muted">No news in the last 30 days.</Text>}
  </Panel>
</Right>
`,
  },
  {
    id: 'outage',
    ask: 'What if Tidesong Shipyard stopped working?',
    answer: `<script>
const name = 'Tidesong Shipyard'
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

## {worst ? \`\${worst.target} would lack \${worst.share.toFixed(0)}% of what it buys\` : 'Nobody buys from it directly'}

<Scene>
  <Chart type="sankey" data={all.filter(s => s.source === name || s.target === worst?.target || s.source === worst?.target)} unit="$m" />
</Scene>

<Left>
  <Panel title="Suppose that">
    <Slider label="So much of it stops" value={cut} min={0} max={100} step={10} unit="%" onChange={setCut} />
    <Slider label="So much comes from others" value={cover} min={0} max={100} step={5} unit="%" onChange={setCover} />
    <Text tone="muted" size="sm">Only what is supplied directly. The time lost while waiting for parts is not counted.</Text>
  </Panel>
</Left>

<script>
const onward = worst ? all.filter(s => s.source === worst.target) : []
</script>

<Right>
  <Panel title="Missing">
    <Stat label="Per year" value={lost.reduce((s, x) => s + x.gap, 0)} unit="$m" digits={1} size="hero" />
  </Panel>
  <Panel title="Who is next">
    {onward.length
      ? <List items={onward.map(s => ({ title: s.target, note: \`Buys for $\${s.value}m a year from \${s.source}\` }))} />
      : <Text tone="muted">Nobody else buys from it.</Text>}
  </Panel>
</Right>
`,
  },
  {
    id: 'surge',
    ask: 'How high must a sea wall be in a storm?',
    answer: `<script>
const [tide, setTide] = useState(1.2)
const [wind, setWind] = useState(24)
const [crest, setCrest] = useState(5.5)
// A simple formula: the stronger the wind, the higher it pushes the water, and the larger the waves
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

## {spare >= 0 ? \`It holds, with \${spare.toFixed(1)} m between the waves and the top\` : \`It does not hold: the waves are \${Math.abs(spare).toFixed(1)} m too high\`}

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
    <text x="8" y={Y(0) + 18} fontSize="13">Mean sea level</text>
    {[['Tide', 0, tide], ['Surge', tide, water], ['Half a wave', water, water + wave / 2]].map(([name, from, to], i) => (
      <g key={name}>
        <line x1={150 + i * 74} y1={Y(from)} x2={150 + i * 74} y2={Y(to)} stroke="text" strokeWidth="3" />
        <text x={157 + i * 74} y={(Y(from) + Y(to)) / 2 + 5} fontSize="13">{name} {(to - from).toFixed(1)}</text>
      </g>
    ))}

    <line x1="430" y1={Y(crest)} x2="498" y2={Y(crest)} stroke={spare >= 0 ? 'good' : 'bad'} strokeWidth="9" strokeLinecap="round" onDrag={p => setCrest(Math.max(2, Math.min(10, Math.round((262 - p.y) / 2.1) / 10)))} />
    <text x="464" y={Y(crest) - 14} textAnchor="middle" fontWeight="700">Top at {crest.toFixed(1)} m</text>
  </svg>
</Scene>

<Left>
  <Panel title="Conditions" note="Drag the top of the wall">
    <Slider label="Wind" value={wind} min={0} max={45} step={1} unit="m/s" onChange={setWind} />
    <Slider label="Tide" value={tide} min={-1} max={2.5} step={0.1} unit="m" onChange={setTide} />
  </Panel>
</Left>

<Right>
  <Panel title="It has to be this high">
    <Stat label="Above mean sea level" value={water + wave / 2} unit="m" digits={1} size="hero" />
  </Panel>
  <Panel title="Why the wind matters most">
    <Text>Twice the wind pushes the water up four times as high. A strong storm at a spring tide is the worst.</Text>
    <Text tone="muted" size="sm">This is a simplified formula that shows how things hang together. Do not build by it.</Text>
  </Panel>
</Right>
`,
  },
  {
    id: 'overview-bad',
    base: 'overview',
    ask: 'Only show the bad news',
    answer: `<<<<<<< SEARCH
  <Panel title="News">
    <List items={news.map(e =>
=======
  <Panel title="Bad news">
    <List items={news.filter(e => e.tone === 'Bad').map(e =>
>>>>>>> REPLACE
`,
  },
  {
    id: 'overview-goals',
    base: 'overview',
    ask: 'Add quality of life on the left, and mark what is behind',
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
  <Panel title="Quality of life" note="The line is the target">
    {goals.map(g => <Meter key={g.name} label={g.name} value={g.value} target={g.target} max={100} unit="%" tone={g.value < g.target ? 'warn' : 'good'} />)}
  </Panel>
</Left>
>>>>>>> REPLACE
`,
  },
]
