import type { Example } from '../../../examples/city/shared/sample/examples.ts'

/** Finished answers for the sample flights, see examples/city/shared/sample/examples.ts for what they are good for. */
export const examples: Example[] = [
  {
    id: 'overview',
    ask: '看看此刻全球的航班',
    teach: true,
    answer: `<script>
const airports = useData('Airport', { sort: '-inbound' })
const routes = useData('Route', { sort: '-inAir' })
const [picked, setPicked] = useState(null)
const mine = r => !picked || r.source === picked || r.target === picked
// 地球上画最忙的 40 条航线，再加上选中的城市有的
const shown = routes.filter((r, i) => i < 40 || (picked && mine(r)))
</script>

## 此刻飞往{airports[0].name}的飞机最多，有 {airports[0].inbound} 架

<Scene>
  <Globe places={airports} size="departures" links={shown} focus={picked} onPick={hit => setPicked(hit.name)} />
</Scene>

<script>
// 点了一座城市，数字和两边都只看它
const here = airports.filter(a => !picked || a.name === picked)
const total = key => here.reduce((s, a) => s + a[key], 0)
const mean = key => here.reduce((s, a) => s + a[key] * a.departures, 0) / total('departures')
</script>

<Top>
  <Stat label={picked ? \`正飞往\${picked}\` : '此刻在天上'} value={total('inbound')} unit="架" size="lg" />
  <Stat label="今天起飞" value={total('departures')} unit="班" size="lg" />
  <Stat label="准点" value={mean('onTime')} unit="%" digits={0} size="lg" />
  <Stat label="平均晚点" value={mean('delay')} unit="分钟" digits={0} size="lg" />
</Top>

<script>
const hours = useData('Hour')
const day = [...new Set(hours.map(h => h.hour))].map(hour => ({ hour, departures: hours.filter(h => h.hour === hour && (!picked || h.airport === picked)).reduce((s, h) => s + h.departures, 0) }))
</script>

<Left>
  <Panel title={\`\${picked ?? '全球'}，今天每小时起飞\`} note="当地时间">
    <Chart type="area" data={day} x="hour" y="departures" height="sm" />
  </Panel>
  <Panel title="正飞往哪里">
    <Chart type="bar" data={airports.slice(0, 6)} x="name" y="inbound" height="sm" onPick={row => setPicked(row.name)} />
  </Panel>
</Left>

<script>
const flights = useData('Flight', { sort: 'left' })
const events = useData('Event')
</script>

<Right>
  <Panel title="接下来降落">
    <List items={flights.filter(mine).slice(0, 5).map(f => ({ title: \`\${f.source} → \${f.target}\`, time: \`还有 \${f.left} 小时\` }))} />
  </Panel>
  <Panel title="今天要留意">
    <List items={events.filter(e => !picked || e.airport === picked).map(e => ({ title: e.title, note: \`\${e.airport}，\${e.effect}\`, tag: e.state, tone: e.wait ? 'warn' : 'good', airport: e.airport }))} onPick={item => setPicked(item.airport)} />
  </Panel>
</Right>
`,
  },
  {
    id: 'paris',
    ask: '只看飞往巴黎的',
    base: 'overview',
    teach: true,
    answer: `<<<<<<< SEARCH
const routes = useData('Route', { sort: '-inAir' })
=======
const routes = useData('Route', { where: { target: '巴黎' }, sort: '-inAir' })
>>>>>>> REPLACE
<<<<<<< SEARCH
const [picked, setPicked] = useState(null)
=======
const [picked, setPicked] = useState('巴黎')
>>>>>>> REPLACE
<<<<<<< SEARCH
## 此刻飞往{airports[0].name}的飞机最多，有 {airports[0].inbound} 架
=======
## {airports.find(a => a.name === '巴黎').inbound} 架飞机正飞往巴黎，来自{routes[0].source}的最多
>>>>>>> REPLACE
<<<<<<< SEARCH
onPick={hit => setPicked(hit.name)} />
=======
onPick={hit => setPicked(hit.name ?? '巴黎')} />
>>>>>>> REPLACE
<<<<<<< SEARCH
  <Panel title="正飞往哪里">
    <Chart type="bar" data={airports.slice(0, 6)} x="name" y="inbound" height="sm" onPick={row => setPicked(row.name)} />
=======
  <Panel title="从哪里飞来">
    <Chart type="bar" data={routes.slice(0, 6)} x="source" y="inAir" height="sm" onPick={row => setPicked(row.source)} />
>>>>>>> REPLACE
<<<<<<< SEARCH
const flights = useData('Flight', { sort: 'left' })
=======
const flights = useData('Flight', { where: { target: '巴黎' }, sort: 'left' })
>>>>>>> REPLACE`,
  },
  {
    id: 'airport',
    ask: '上海现在忙不忙',
    teach: true,
    answer: `<script>
const name = '上海'
const airports = useData('Airport')
const out = useData('Route', { where: { source: name }, sort: '-flights' })
const back = useData('Route', { where: { target: name }, sort: '-inAir' })
const [focus, setFocus] = useState(name)
const here = airports.find(a => a.name === name)
</script>

## {name}比上周同日{here.change < 0 ? '少飞' : '多飞'} {Math.abs(here.change)}%，仍有 {here.onTime}% 准点

<Scene>
  <Globe places={airports} size="departures" links={[...out, ...back]} focus={focus} onPick={hit => setFocus(hit.name ?? name)} />
</Scene>

<Top>
  <Stat label={\`正飞往\${name}\`} value={here.inbound} unit="架" size="lg" />
  <Stat label="今天起飞" value={here.departures} unit="班" delta={here.change} deltaLabel="比上周同日" size="lg" />
  <Stat label="准点" value={here.onTime} unit="%" size="lg" />
  <Stat label="平均晚点" value={here.delay} unit="分钟" size="lg" />
</Top>

<script>
const hours = useData('Hour', { where: { airport: name } })
const peak = hours.reduce((top, h) => (h.departures > top.departures ? h : top), hours[0])
</script>

<Left>
  <Panel title={\`\${peak.hour} 点最忙，一小时 \${peak.departures} 班\`}>
    <Chart type="column" data={hours} x="hour" y="departures" height="sm" />
  </Panel>
  <Panel title="飞往哪里最多">
    <Chart type="bar" data={out.slice(0, 6)} x="target" y="flights" height="sm" onPick={row => setFocus(row.target)} />
  </Panel>
</Left>

<script>
const flights = useData('Flight', { where: { target: name }, sort: 'left' })
const events = useData('Event', { where: { airport: name } })
// 点另一座城市，右边看飞往它的航线；点上海或者旁边，回到上海
const way = out.find(r => r.target === focus)
</script>

<Right>
  {way
    ? <Panel title={\`\${name} → \${way.target}\`}>
        <Stat label="要飞" value={way.hours} unit="小时" size="lg" />
        <Stat label="每天" value={way.flights} unit="班" size="lg" />
        <Stat label="准点" value={way.onTime} unit="%" size="lg" />
      </Panel>
    : <Panel title="接下来降落">
        <List items={flights.slice(0, 6).map(f => ({ title: f.source, note: f.delay ? \`晚点 \${f.delay} 分钟\` : '准点', time: \`还有 \${f.left} 小时\` }))} />
      </Panel>}
  <Panel title="今天要留意">
    {events.length
      ? <List items={events.map(e => ({ title: e.title, note: e.effect, tag: e.state, tone: e.wait ? 'warn' : 'good' }))} />
      : <Text tone="muted">今天一切正常。</Text>}
  </Panel>
</Right>
`,
  },
  {
    id: 'route',
    ask: '伦敦飞纽约这条线怎么样',
    answer: `<script>
const pair = ['伦敦', '纽约']
const cities = useData('Airport', { where: { name: pair } })
const planes = useData('Flight', { where: { source: pair, target: pair }, sort: 'left' })
const both = useData('Route', { where: { source: pair, target: pair } })
const [picked, setPicked] = useState(null)
const go = both.find(r => r.source === pair[0])
const back = both.find(r => r.source === pair[1])
</script>

## {pair[0]}飞{pair[1]}要 {go.hours} 小时，回来能快 {Math.round((go.hours - back.hours) * 60)} 分钟

<Scene>
  <Globe places={cities} links={planes} focus={picked} onPick={hit => setPicked(hit.name)} />
</Scene>

<Top>
  <Stat label="此刻在天上，两个方向" value={go.inAir + back.inAir} unit="架" size="lg" />
  <Stat label="每天，每个方向" value={go.flights} unit="班" size="lg" />
  <Stat label="距离" value={go.distance} unit="公里" size="lg" />
</Top>

<Left>
  <Panel title={\`正飞往\${picked ?? pair[1]}\`} note="已经飞了多少">
    {planes.filter(p => p.target === (picked ?? pair[1])).map(p => <Meter key={p.id} label={\`还有 \${p.left} 小时\${p.delay ? \`，晚点 \${p.delay} 分钟\` : ''}\`} value={p.progress} max={100} unit="%" tone={p.delay > 15 ? 'warn' : 'accent'} />)}
  </Panel>
</Left>

<script>
const others = useData('Route', { where: { target: pair[1] }, sort: '-onTime' })
const place = others.findIndex(r => r.source === pair[0]) + 1
</script>

<Right>
  <Panel title="去和回">
    <Table rows={[go, back].map(r => ({ way: \`飞往\${r.target}\`, hours: r.hours, onTime: r.onTime, delay: r.delay }))} columns={[{ key: 'way', label: '方向' }, { key: 'hours', label: '时长', unit: '小时' }, { key: 'onTime', label: '准点', unit: '%' }, { key: 'delay', label: '晚点', unit: '分' }]} />
  </Panel>
  <Panel title={\`飞往\${pair[1]}的 \${others.length} 条航线里，准点排第 \${place}\`}>
    <Chart type="bar" data={others.slice(0, 8)} x="source" y="onTime" height="sm" />
  </Panel>
</Right>
`,
  },
  {
    id: 'ontime',
    ask: '哪座城市最准点',
    answer: `<script>
const airports = useData('Airport', { sort: 'delay' })
const [picked, setPicked] = useState(null)
const [best, worst] = [airports[0], airports.at(-1)]
</script>

## {best.name}最准点，平均只晚 {best.delay} 分钟

<Scene>
  <Chart type="bar" data={airports} x="name" y="delay" onPick={row => setPicked(row.name)} />
</Scene>

<Top>
  <Stat label={\`\${best.name}准点\`} value={best.onTime} unit="%" size="lg" />
  <Stat label={\`\${worst.name}准点\`} value={worst.onTime} unit="%" size="lg" />
  <Stat label="平均晚点相差" value={worst.delay - best.delay} unit="分钟" size="lg" />
</Top>

<script>
const one = airports.find(a => a.name === picked) ?? best
</script>

<Left>
  <Panel title="它们在哪里">
    <Globe places={airports} size="onTime" focus={one.name} onPick={hit => setPicked(hit.name)} />
  </Panel>
  <Panel title={one.name}>
    <Stat label="准点" value={one.onTime} unit="%" size="lg" />
    <Stat label="今天起飞" value={one.departures} unit="班" size="lg" />
  </Panel>
</Left>

<script>
const events = useData('Event')
const busy = airports.toSorted((a, b) => b.departures - a.departures).slice(0, 5)
const news = events.filter(e => e.airport === one.name)
</script>

<Right>
  <Panel title="最忙的五座城市">
    <Table rows={busy} columns={['name', 'departures', 'onTime']} />
  </Panel>
  <Panel title={\`\${one.name}今天\`}>
    {news.length
      ? <List items={news.map(e => ({ title: e.title, note: e.effect, tag: e.state, tone: e.wait ? 'warn' : 'good' }))} />
      : <Text tone="muted">没有需要留意的事。</Text>}
  </Panel>
</Right>
`,
  },
  {
    id: 'curve',
    ask: '飞机为什么不走直线',
    answer: `<script>
const home = '巴黎'
const cities = useData('Airport')
const routes = useData('Route', { where: { source: home } })
const [to, setTo] = useState('东京')
const city = name => cities.find(c => c.name === name)
const a = city(home), b = city(to)

const [sin, cos, tan] = [Math.sin, Math.cos, Math.tan].map(f => degrees => f(degrees * Math.PI / 180))
const turn = degrees => (degrees + 540) % 360 - 180
// 去 c 的两条路，走到 t 时的经纬度：地图上画的直线，和球面上最短的
const straight = (c, t) => [a.lng + turn(c.lng - a.lng) * t, a.lat + (c.lat - a.lat) * t]
const short = (c, t) => {
  const all = turn(c.lng - a.lng)
  return [a.lng + all * t, Math.atan((tan(a.lat) * sin(all * (1 - t)) + tan(c.lat) * sin(all * t)) / sin(all)) * 180 / Math.PI]
}
// 切成小段往前走，记下每一步飞了多少公里
const fly = (way, c, steps) => {
  let km = 0, was = way(c, 0)
  return Array.from({ length: steps + 1 }, (_, i) => {
    const at = way(c, i / steps)
    km += 6371 * Math.acos(Math.min(1, sin(at[1]) * sin(was[1]) + cos(at[1]) * cos(was[1]) * cos(at[0] - was[0])))
    was = at
    return { at, km }
  })
}
const all = routes.map(r => ({ ...r, less: Math.round(fly(straight, city(r.target), 24).at(-1).km / 10) * 10 - r.distance })).sort((x, y) => y.less - x.less)
const way = all.find(r => r.target === to)
</script>

## 弯着飞到{to}，比直着飞少 {way.less.toLocaleString('en')} 公里

<script>
// 没人碰的时候，地图自己慢慢卷成球，停一会儿，再摊平
const [hand, setHand] = useState(null)
const t = useTime()
const part = Math.max(0, Math.min(1, Math.min(t % 20 - 3, 19 - t % 20) / 4))
const bend = hand ?? part * part * (3 - 2 * part)

// k 接近 0 时是平的，等于 1 时刚好是一个球
const middle = short(b, 0.5)
const k = Math.max(bend, 0.01), lean = k * middle[1]
const roll = (lng, lat) => {
  const up = sin(lat * k), out = cos(lat * k) * cos(lng * k)
  return [cos(lat * k) * sin(lng * k), out * sin(lean) - up * cos(lean), out * cos(lean) + up * sin(lean)]
}
// 不管卷成什么样，都正好放满画面
const net = Array.from({ length: 25 }, (_, i) => Array.from({ length: 49 }, (_, j) => roll(j * 7.5 - 180, i * 7.5 - 90)))
const [left, right, top, low] = [0, 1].flatMap(i => [Math.min, Math.max].map(f => f(...net.flat().map(p => p[i]))))
const size = Math.min(620 / (right - left), 500 / (low - top))
const see = ([x, y]) => [Math.round(3200 + 10 * size * (x - (left + right) / 2)) / 10, Math.round(2650 + 10 * size * (y - (top + low) / 2)) / 10]
const dots = net.map(row => row.map(see))
// 一格 15 度，朝着我们的在前，背过去的在后
const sheet = front => {
  let d = ''
  for (let i = 0; i < 24; i += 2) for (let j = 0; j < 48; j += 2) {
    if (net[i + 1][j + 1][2] > 0 !== front) continue
    d += \`M\${[[0, 0], [0, 1], [0, 2], [1, 2], [2, 2], [2, 1], [2, 0], [1, 0]].map(([y, x]) => dots[i + y][j + x]).join('L')}Z\`
  }
  return d
}
const spot = (lng, lat) => roll(turn(lng - middle[0]), lat)
const lines = [straight, short].map(f => fly(f, b, 90).map(p => ({ km: p.km, at: see(spot(...p.at)) })))

// 两架飞机同时出发，一样快
const km = t % 10 / 8 * lines[0].at(-1).km
const planes = lines.map(line => {
  const i = Math.min(89, line.findLastIndex(p => p.km <= km))
  const [[x, y], [u, v]] = [line[i].at, line[i + 1].at]
  return \`translate(\${x} \${y}) rotate(\${Math.round(Math.atan2(v - y, u - x) * 180 / Math.PI)}) scale(10)\`
})
const PLANE = 'M1 0L.7 .13H.3L-.2 .93H-.4L-.14 .13L-.62 .1L-.84 .38H-1L-.9 0L-1 -.38H-.84L-.62 -.1L-.14 -.13L-.4 -.93H-.2L.3 -.13H.7Z'
const ends = [lines[1][0].at, lines[1][90].at]
</script>

<Scene>
  <svg viewBox="0 0 640 530">
    <defs>
      <radialGradient id="ball" cx="0.4" cy="0.35" r="0.65">
        <stop offset="0.3" stopColor="purple" stopOpacity="0" />
        <stop offset="1" stopColor="purple" stopOpacity="0.3" />
      </radialGradient>
    </defs>
    <path d={sheet(false)} fill="soft" stroke="line" />
    <path d={sheet(true)} fill="panel" stroke="line" />
    <circle cx="320" cy="265" r={size} fill="url(#ball)" opacity={Math.max(0, bend * 8 - 7)} />
    {all.map(r => ({ name: r.target, at: spot(city(r.target).lng, city(r.target).lat) })).filter(({ at }) => at[2] > 0).map(({ name, at }) => (
      <circle key={name} cx={see(at)[0]} cy={see(at)[1]} r="4" fill="purple" opacity="0.5" onClick={() => setTo(name)}>
        <title>{name}</title>
      </circle>
    ))}
    <polyline points={lines[0].map(p => p.at)} fill="none" stroke="purple" strokeWidth="3" strokeLinecap="round" strokeDasharray="0.1 8" />
    <polyline points={lines[1].map(p => p.at)} fill="none" stroke="orange" strokeWidth="4" strokeLinecap="round" />
    <g textAnchor="middle" fontSize="16" fontWeight="600" stroke="panel" strokeWidth="5" strokeLinejoin="round" paintOrder="stroke">
      <text x={lines[0][45].at[0]} y={lines[0][45].at[1] + 30} fill="purple">地图上的直线</text>
      <text x={lines[1][45].at[0]} y={lines[1][45].at[1] - 16} fill="orange">最短的路</text>
    </g>
    {[a, b].map((c, i) => (
      <g key={c.id}>
        <circle cx={ends[i][0]} cy={ends[i][1]} r="7" fill="panel" stroke="text" strokeWidth="3" />
        <text x={ends[i][0] + (ends[i][0] < ends[1 - i][0] ? -15 : 15)} y={ends[i][1] + 6} textAnchor={ends[i][0] < ends[1 - i][0] ? 'end' : 'start'} fontSize="17" fontWeight="600">{c.name}</text>
      </g>
    ))}
    {planes.map((place, i) => <path key={i} d={PLANE} transform={place} fill={i ? 'orange' : 'purple'} stroke="panel" strokeWidth="0.4" strokeLinejoin="round" paintOrder="stroke" />)}
  </svg>
</Scene>

<Top>
  <Stat label="最短的路" value={way.distance} unit="公里" size="lg" />
  <Stat label="地图上的直线" value={way.distance + way.less} unit="公里" size="lg" />
  <Stat label="能早到" value={way.hours * way.less / way.distance} unit="小时" digits={1} size="lg" />
</Top>

<Left>
  <Panel title="把地图卷起来">
    <Slider label="从平铺到一个球" value={Math.round(bend * 100)} min={0} max={100} unit="%" onChange={v => setHand(v / 100)} />
    <Toggle label="自己动" value={hand === null} onChange={on => setHand(on ? null : bend)} />
  </Panel>
  <Panel title="真的飞起来">
    <Globe places={[a, b]} links={[way]} />
  </Panel>
</Left>

<Right>
  <Panel title={\`从\${home}出发，弯着飞少多少\`}>
    <Chart type="bar" data={all.slice(0, 6).map(r => ({ name: r.target, less: r.less }))} x="name" y="less" unit="公里" height="sm" onPick={row => setTo(row.name)} />
  </Panel>
  <Panel title={\`\${home} → \${to}\`}>
    <Stat label="要飞" value={way.hours} unit="小时" size="lg" />
    <Stat label="每天" value={way.flights} unit="班" size="lg" />
  </Panel>
</Right>
`,
  },
]
