import type { Example } from '../../../examples/city/shared/sample/examples.ts'

/** Finished answers for the sample flights, see examples/city/shared/sample/examples.ts for what they are good for. */
export const examples: Example[] = [
  {
    id: 'overview',
    ask: 'All flights right now',
    teach: true,
    answer: `<script>
const airports = useData('Airport', { sort: '-inbound' })
const routes = useData('Route', { sort: '-inAir' })
const [picked, setPicked] = useState(null)
const mine = r => !picked || r.source === picked || r.target === picked
// The earth shows the 40 busiest routes, and those of the city that is picked
const shown = routes.filter((r, i) => i < 40 || (picked && mine(r)))
</script>

## Most planes now head for {airports[0].name}: {airports[0].inbound}

<Scene>
  <Globe places={airports} size="departures" links={shown} focus={picked} onPick={hit => setPicked(hit.name)} />
</Scene>

<script>
// With a city picked, the numbers and both sides are about that city only
const here = airports.filter(a => !picked || a.name === picked)
const total = key => here.reduce((s, a) => s + a[key], 0)
const mean = key => here.reduce((s, a) => s + a[key] * a.departures, 0) / total('departures')
</script>

<Top>
  <Stat label={picked ? \`Heading for \${picked}\` : 'In the air now'} value={total('inbound')} unit="planes" size="lg" />
  <Stat label="Departures today" value={total('departures')} unit="flights" size="lg" />
  <Stat label="On time" value={mean('onTime')} unit="%" digits={0} size="lg" />
  <Stat label="Average delay" value={mean('delay')} unit="min" digits={0} size="lg" />
</Top>

<script>
const hours = useData('Hour')
const day = [...new Set(hours.map(h => h.hour))].map(hour => ({ hour, departures: hours.filter(h => h.hour === hour && (!picked || h.airport === picked)).reduce((s, h) => s + h.departures, 0) }))
</script>

<Left>
  <Panel title={\`\${picked ?? 'All cities'}: departures by the hour\`} note="Local time">
    <Chart type="area" data={day} x="hour" y="departures" height="sm" />
  </Panel>
  <Panel title="Where they are heading">
    <Chart type="bar" data={airports.slice(0, 6)} x="name" y="inbound" height="sm" onPick={row => setPicked(row.name)} />
  </Panel>
</Left>

<script>
const flights = useData('Flight', { sort: 'left' })
const events = useData('Event')
</script>

<Right>
  <Panel title="Landing next">
    <List items={flights.filter(mine).slice(0, 5).map(f => ({ title: \`\${f.source} → \${f.target}\`, time: \`\${f.left} h left\` }))} />
  </Panel>
  <Panel title="What to watch today">
    <List items={events.filter(e => !picked || e.airport === picked).map(e => ({ title: e.title, note: \`\${e.airport}. \${e.effect}\`, tag: e.state, tone: e.wait ? 'warn' : 'good', airport: e.airport }))} onPick={item => setPicked(item.airport)} />
  </Panel>
</Right>
`,
  },
  {
    id: 'paris',
    ask: 'Only those to Paris',
    base: 'overview',
    teach: true,
    answer: `<<<<<<< SEARCH
const routes = useData('Route', { sort: '-inAir' })
=======
const routes = useData('Route', { where: { target: 'Paris' }, sort: '-inAir' })
>>>>>>> REPLACE
<<<<<<< SEARCH
const [picked, setPicked] = useState(null)
=======
const [picked, setPicked] = useState('Paris')
>>>>>>> REPLACE
<<<<<<< SEARCH
## Most planes now head for {airports[0].name}: {airports[0].inbound}
=======
## {airports.find(a => a.name === 'Paris').inbound} planes to Paris, most from {routes[0].source}
>>>>>>> REPLACE
<<<<<<< SEARCH
onPick={hit => setPicked(hit.name)} />
=======
onPick={hit => setPicked(hit.name ?? 'Paris')} />
>>>>>>> REPLACE
<<<<<<< SEARCH
  <Panel title="Where they are heading">
    <Chart type="bar" data={airports.slice(0, 6)} x="name" y="inbound" height="sm" onPick={row => setPicked(row.name)} />
=======
  <Panel title="Where they come from">
    <Chart type="bar" data={routes.slice(0, 6)} x="source" y="inAir" height="sm" onPick={row => setPicked(row.source)} />
>>>>>>> REPLACE
<<<<<<< SEARCH
const flights = useData('Flight', { sort: 'left' })
=======
const flights = useData('Flight', { where: { target: 'Paris' }, sort: 'left' })
>>>>>>> REPLACE`,
  },
  {
    id: 'airport',
    ask: 'How busy is Shanghai?',
    teach: true,
    answer: `<script>
const name = 'Shanghai'
const airports = useData('Airport')
const out = useData('Route', { where: { source: name }, sort: '-flights' })
const back = useData('Route', { where: { target: name }, sort: '-inAir' })
const [focus, setFocus] = useState(name)
const here = airports.find(a => a.name === name)
</script>

## {Math.abs(here.change)}% {here.change < 0 ? 'fewer' : 'more'} flights than last week, {here.onTime}% on time

<Scene>
  <Globe places={airports} size="departures" links={[...out, ...back]} focus={focus} onPick={hit => setFocus(hit.name ?? name)} />
</Scene>

<Top>
  <Stat label={\`Heading for \${name}\`} value={here.inbound} unit="planes" size="lg" />
  <Stat label="Departures today" value={here.departures} unit="flights" delta={here.change} deltaLabel="on last week" size="lg" />
  <Stat label="On time" value={here.onTime} unit="%" size="lg" />
  <Stat label="Average delay" value={here.delay} unit="min" size="lg" />
</Top>

<script>
const hours = useData('Hour', { where: { airport: name } })
const peak = hours.reduce((top, h) => (h.departures > top.departures ? h : top), hours[0])
</script>

<Left>
  <Panel title={\`Busiest from \${peak.hour}:00, with \${peak.departures} flights in an hour\`}>
    <Chart type="column" data={hours} x="hour" y="departures" height="sm" />
  </Panel>
  <Panel title="Where most of them go">
    <Chart type="bar" data={out.slice(0, 6)} x="target" y="flights" height="sm" onPick={row => setFocus(row.target)} />
  </Panel>
</Left>

<script>
const flights = useData('Flight', { where: { target: name }, sort: 'left' })
const events = useData('Event', { where: { airport: name } })
// With another city picked, the right side is about the route to it. Shanghai itself, or next to it, leads back
const way = out.find(r => r.target === focus)
</script>

<Right>
  {way
    ? <Panel title={\`\${name} → \${way.target}\`}>
        <Stat label="Flight time" value={way.hours} unit="h" size="lg" />
        <Stat label="A day" value={way.flights} unit="flights" size="lg" />
        <Stat label="On time" value={way.onTime} unit="%" size="lg" />
      </Panel>
    : <Panel title="Landing next">
        <List items={flights.slice(0, 6).map(f => ({ title: f.source, note: f.delay ? \`\${f.delay} min late\` : 'On time', time: \`\${f.left} h left\` }))} />
      </Panel>}
  <Panel title="What to watch today">
    {events.length
      ? <List items={events.map(e => ({ title: e.title, note: e.effect, tag: e.state, tone: e.wait ? 'warn' : 'good' }))} />
      : <Text tone="muted">Everything is as usual.</Text>}
  </Panel>
</Right>
`,
  },
  {
    id: 'route',
    ask: 'How is the route from London to New York doing?',
    answer: `<script>
const pair = ['London', 'New York']
const cities = useData('Airport', { where: { name: pair } })
const planes = useData('Flight', { where: { source: pair, target: pair }, sort: 'left' })
const both = useData('Route', { where: { source: pair, target: pair } })
const [picked, setPicked] = useState(null)
const go = both.find(r => r.source === pair[0])
const back = both.find(r => r.source === pair[1])
</script>

## {go.hours} hours there, {Math.round((go.hours - back.hours) * 60)} minutes less on the way back

<Scene>
  <Globe places={cities} links={planes} focus={picked} onPick={hit => setPicked(hit.name)} />
</Scene>

<Top>
  <Stat label="In the air now, both ways" value={go.inAir + back.inAir} unit="planes" size="lg" />
  <Stat label="A day, each way" value={go.flights} unit="flights" size="lg" />
  <Stat label="Distance" value={go.distance} unit="km" size="lg" />
</Top>

<Left>
  <Panel title={\`On their way to \${picked ?? pair[1]}\`} note="How far they have come">
    {planes.filter(p => p.target === (picked ?? pair[1])).map(p => <Meter key={p.id} label={\`\${p.left} h left\${p.delay ? \`, \${p.delay} min late\` : ''}\`} value={p.progress} max={100} unit="%" tone={p.delay > 15 ? 'warn' : 'accent'} />)}
  </Panel>
</Left>

<script>
const others = useData('Route', { where: { target: pair[1] }, sort: '-onTime' })
const place = others.findIndex(r => r.source === pair[0]) + 1
</script>

<Right>
  <Panel title="There and back">
    <Table rows={[go, back].map(r => ({ way: \`To \${r.target}\`, hours: r.hours, onTime: r.onTime, delay: r.delay }))} columns={[{ key: 'way', label: 'Way' }, { key: 'hours', label: 'Time', unit: 'h' }, { key: 'onTime', label: 'On time', unit: '%' }, { key: 'delay', label: 'Delay', unit: 'min' }]} />
  </Panel>
  <Panel title={\`Number \${place} of \${others.length} routes to \${pair[1]} for being on time\`}>
    <Chart type="bar" data={others.slice(0, 8)} x="source" y="onTime" height="sm" />
  </Panel>
</Right>
`,
  },
  {
    id: 'ontime',
    ask: 'Which city is the most punctual?',
    answer: `<script>
const airports = useData('Airport', { sort: 'delay' })
const [picked, setPicked] = useState(null)
const [best, worst] = [airports[0], airports.at(-1)]
</script>

## {best.name} is the most punctual, {best.delay} minutes late

<Scene>
  <Chart type="bar" data={airports} x="name" y="delay" onPick={row => setPicked(row.name)} />
</Scene>

<Top>
  <Stat label={\`On time in \${best.name}\`} value={best.onTime} unit="%" size="lg" />
  <Stat label={\`On time in \${worst.name}\`} value={worst.onTime} unit="%" size="lg" />
  <Stat label="Between their average delays" value={worst.delay - best.delay} unit="min" size="lg" />
</Top>

<script>
const one = airports.find(a => a.name === picked) ?? best
</script>

<Left>
  <Panel title="Where they are">
    <Globe places={airports} size="onTime" focus={one.name} onPick={hit => setPicked(hit.name)} />
  </Panel>
  <Panel title={one.name}>
    <Stat label="On time" value={one.onTime} unit="%" size="lg" />
    <Stat label="Departures today" value={one.departures} unit="flights" size="lg" />
  </Panel>
</Left>

<script>
const events = useData('Event')
const busy = airports.toSorted((a, b) => b.departures - a.departures).slice(0, 5)
const news = events.filter(e => e.airport === one.name)
</script>

<Right>
  <Panel title="The five busiest cities">
    <Table rows={busy} columns={['name', 'departures', 'onTime']} />
  </Panel>
  <Panel title={\`\${one.name} today\`}>
    {news.length
      ? <List items={news.map(e => ({ title: e.title, note: e.effect, tag: e.state, tone: e.wait ? 'warn' : 'good' }))} />
      : <Text tone="muted">Nothing to watch.</Text>}
  </Panel>
</Right>
`,
  },
  {
    id: 'curve',
    ask: 'Why do planes not fly straight on the map?',
    answer: `<script>
const home = 'Paris'
const cities = useData('Airport')
const routes = useData('Route', { where: { source: home } })
const [to, setTo] = useState('Tokyo')
const city = name => cities.find(c => c.name === name)
const a = city(home), b = city(to)

const [sin, cos, tan] = [Math.sin, Math.cos, Math.tan].map(f => degrees => f(degrees * Math.PI / 180))
const turn = degrees => (degrees + 540) % 360 - 180
// Two ways to c, and where they are at t: the straight line on the map, and the shortest one on the ball
const straight = (c, t) => [a.lng + turn(c.lng - a.lng) * t, a.lat + (c.lat - a.lat) * t]
const short = (c, t) => {
  const all = turn(c.lng - a.lng)
  return [a.lng + all * t, Math.atan((tan(a.lat) * sin(all * (1 - t)) + tan(c.lat) * sin(all * t)) / sin(all)) * 180 / Math.PI]
}
// Goes on in small steps, and keeps how many kilometres it was so far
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

## Flying the curve to {to} saves {way.less.toLocaleString('en')} km

<script>
// While nobody touches it, the map rolls up into a ball, rests, and unrolls again
const [hand, setHand] = useState(null)
const t = useTime()
const part = Math.max(0, Math.min(1, Math.min(t % 20 - 3, 19 - t % 20) / 4))
const bend = hand ?? part * part * (3 - 2 * part)

// Near 0 it is flat, and at 1 it is a ball
const middle = short(b, 0.5)
const k = Math.max(bend, 0.01), lean = k * middle[1]
const roll = (lng, lat) => {
  const up = sin(lat * k), out = cos(lat * k) * cos(lng * k)
  return [cos(lat * k) * sin(lng * k), out * sin(lean) - up * cos(lean), out * cos(lean) + up * sin(lean)]
}
// Whatever it looks like, it fills the picture
const net = Array.from({ length: 25 }, (_, i) => Array.from({ length: 49 }, (_, j) => roll(j * 7.5 - 180, i * 7.5 - 90)))
const [left, right, top, low] = [0, 1].flatMap(i => [Math.min, Math.max].map(f => f(...net.flat().map(p => p[i]))))
const size = Math.min(620 / (right - left), 500 / (low - top))
const see = ([x, y]) => [Math.round(3200 + 10 * size * (x - (left + right) / 2)) / 10, Math.round(2650 + 10 * size * (y - (top + low) / 2)) / 10]
const dots = net.map(row => row.map(see))
// Squares of 15 degrees. Those that look away from us are behind the others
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

// Two planes leave at the same time and are equally fast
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
      <text x={lines[0][45].at[0]} y={lines[0][45].at[1] + 30} fill="purple">Straight on the map</text>
      <text x={lines[1][45].at[0]} y={lines[1][45].at[1] - 16} fill="orange">Shortest way</text>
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
  <Stat label="Shortest way" value={way.distance} unit="km" size="lg" />
  <Stat label="Straight on the map" value={way.distance + way.less} unit="km" size="lg" />
  <Stat label="Time saved" value={way.hours * way.less / way.distance} unit="h" digits={1} size="lg" />
</Top>

<Left>
  <Panel title="Roll up the map">
    <Slider label="From flat to a ball" value={Math.round(bend * 100)} min={0} max={100} unit="%" onChange={v => setHand(v / 100)} />
    <Toggle label="Moves by itself" value={hand === null} onChange={on => setHand(on ? null : bend)} />
  </Panel>
  <Panel title="As it is flown">
    <Globe places={[a, b]} links={[way]} />
  </Panel>
</Left>

<Right>
  <Panel title={\`From \${home}, saved by the curve\`}>
    <Chart type="bar" data={all.slice(0, 6).map(r => ({ name: r.target, less: r.less }))} x="name" y="less" unit="km" height="sm" onPick={row => setTo(row.name)} />
  </Panel>
  <Panel title={\`\${home} → \${to}\`}>
    <Stat label="Flight time" value={way.hours} unit="h" size="lg" />
    <Stat label="A day" value={way.flights} unit="flights" size="lg" />
  </Panel>
</Right>
`,
  },
]
