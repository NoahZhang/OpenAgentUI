import type { Json } from '@openagentui/core'
import { type Sample, withStandard } from './shared.ts'

/** A coffee shop with two branches. Invented numbers. */
const ORDERS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].flatMap((day, i) =>
  (
    [
      ['Latte', 'Riverside', 62, 4.8],
      ['Americano', 'Riverside', 48, 3.5],
      ['Pour-over', 'Riverside', 17, 6.2],
      ['Latte', 'Station', 85, 4.8],
      ['Americano', 'Station', 96, 3.5],
      ['Pour-over', 'Station', 6, 6.2],
    ] as const
  ).map(([item, shop, cups, price]) => {
    const busy = [0.92, 0.95, 1, 1.02, 1.12, shop === 'Riverside' ? 1.6 : 0.7, shop === 'Riverside' ? 1.5 : 0.6][i]
    const n = Math.round(cups * busy)
    return { day, item, shop, cups: n, revenue: Math.round(n * price) }
  }),
)
const BEANS = [
  { name: 'Yirgacheffe', left: 3.2, need: 5 },
  { name: 'Mandheling', left: 7.5, need: 6 },
  { name: 'House blend', left: 11, need: 18 },
]
const PARTNERS = [
  {
    id: 'kochere',
    name: 'Kochere Estate',
    role: 'Farm',
    place: 'Ethiopia',
    monthly: 60,
    site: 'https://example.com/kochere',
  },
  {
    id: 'huila',
    name: 'Huila Estate',
    role: 'Farm',
    place: 'Colombia',
    monthly: 90,
    site: 'https://example.com/huila',
  },
  { id: 'gayo', name: 'Gayo Estate', role: 'Farm', place: 'Indonesia', monthly: 45, site: 'https://example.com/gayo' },
  {
    id: 'harbour',
    name: 'Harbour Trading',
    role: 'Importer',
    place: 'Port',
    monthly: 195,
    site: 'https://example.com/harbour',
  },
  {
    id: 'roaster',
    name: 'North Street Roasters',
    role: 'Roaster',
    place: 'North Street',
    monthly: 160,
    site: 'https://example.com/roaster',
  },
  { id: 'river', name: 'Riverside', role: 'Shop', place: 'River Road', monthly: 66, site: 'https://example.com/river' },
  {
    id: 'station',
    name: 'Station',
    role: 'Shop',
    place: 'Station Square',
    monthly: 82,
    site: 'https://example.com/station',
  },
]
const DELIVERIES = [
  { source: 'kochere', target: 'harbour', days: 38, late: false },
  { source: 'huila', target: 'harbour', days: 31, late: false },
  { source: 'gayo', target: 'harbour', days: 19, late: true },
  { source: 'harbour', target: 'roaster', days: 2, late: false },
  { source: 'roaster', target: 'river', days: 1, late: false },
  { source: 'roaster', target: 'station', days: 1, late: false },
]

export const catalog = withStandard({
  language: 'en',
  components: {},
  sources: {
    Orders: {
      desc: 'Sales of the last week, one row per day, shop and kind of coffee',
      label: 'Sales',
      fields: {
        day: { type: 'string', label: 'Day' },
        item: { type: 'string', label: 'Coffee' },
        shop: { type: 'string', label: 'Shop' },
        cups: { type: 'number', label: 'Sold', unit: 'cups' },
        revenue: { type: 'number', label: 'Revenue', unit: '$' },
      },
      params: 'shop?: string',
    },
    Beans: {
      desc: 'Coffee beans in stock',
      label: 'Stock',
      fields: {
        name: { type: 'string', label: 'Beans' },
        left: { type: 'number', label: 'Left', unit: 'kg' },
        need: { type: 'number', label: 'Needed next week', unit: 'kg' },
      },
    },
    Partners: {
      desc: 'Everyone the beans pass through, from the farm to the shop',
      label: 'Supply chain',
      fields: {
        id: { type: 'string' },
        name: { type: 'string', label: 'Name' },
        role: { type: 'string', label: 'Role', values: ['Farm', 'Importer', 'Roaster', 'Shop'] },
        place: { type: 'string', label: 'Place' },
        monthly: { type: 'number', label: 'Handled per month', unit: 'kg' },
        site: { type: 'string', label: 'Website' },
      },
    },
    Deliveries: {
      desc: 'Who supplies whom',
      label: 'Deliveries',
      fields: {
        source: { type: 'string', label: 'From' },
        target: { type: 'string', label: 'To' },
        days: { type: 'number', label: 'Days on the way' },
        late: { type: 'boolean', label: 'Late' },
      },
    },
  },
  actions: { order: { desc: 'Ask purchasing to order', params: 'name: string; amount: number' } },
})

export async function query(source: string, params: Json): Promise<unknown> {
  await new Promise((r) => setTimeout(r, 250)) // as if it came from somewhere
  if (source === 'Beans') return BEANS
  if (source === 'Partners') return PARTNERS
  if (source === 'Deliveries') return DELIVERIES
  const { shop } = params as { shop?: string }
  return ORDERS.filter((o) => !shop || o.shop === shop)
}

export const samples: Sample[] = [
  {
    name: 'Coffee shop report',
    source: `<script>
const [shop, setShop] = useState('Riverside')
const orders = useData('Orders')
const mine = orders.filter(o => o.shop === shop)
const cups = mine.reduce((s, o) => s + o.cups, 0)
const revenue = mine.reduce((s, o) => s + o.revenue, 0)
const days = [...new Set(orders.map(o => o.day))]
const best = days
  .map(day => ({ day, cups: mine.filter(o => o.day === day).reduce((s, o) => s + o.cups, 0) }))
  .sort((a, b) => b.cups - a.cups)[0]
</script>

## {shop} was busiest on {best.day}, with {best.cups} cups

<Segmented value={shop} onChange={setShop} options={['Riverside', 'Station']} />

<Row>
  <Stat label="Sold this week" value={cups} unit="cups" size="lg" />
  <Stat label="Revenue this week" value={revenue} unit="$" size="lg" />
  <Stat label="Per cup" value={revenue / cups} unit="$" digits={2} size="lg" />
</Row>

<Panel title="Sold each day">
  <Chart type="column" data={mine} x="day" y="cups" group="item" stack />
</Panel>

<script>
const beans = useData('Beans')
const short = beans.filter(b => b.left < b.need)
</script>

### {short.length} kinds of beans will not last next week

{short.map(b => (
  <Row key={b.name} cols="3:1">
    <Meter label={b.name} value={b.left} max={b.need} unit="kg" tone="warn" />
    <Button onClick={() => dispatch('order', { name: b.name, amount: b.need - b.left })}>Order {(b.need - b.left).toFixed(1)} kg</Button>
  </Row>
))}
`,
  },
  {
    name: 'Pour-over calculator',
    source: `<script>
const [grams, setGrams] = useState(15)
const [ratio, setRatio] = useState(15)
const water = grams * ratio
const cups = Math.max(1, Math.round(water / 220))
</script>

## {grams} g of coffee, {water} ml of water: about {cups} {cups === 1 ? 'cup' : 'cups'}

<Slider label="Coffee" value={grams} min={8} max={40} step={1} unit="g" onChange={setGrams} />

<Segmented label="Strength" value={ratio} onChange={setRatio} options={[{ value: 13, label: 'Strong' }, { value: 15, label: 'Medium' }, { value: 17, label: 'Mild' }]} />

1. Pour **{grams * 2} ml** and wait 30 seconds, until the coffee has soaked it up.
2. Pour in slow circles up to **{Math.round(water * 0.6)} ml**.
3. When it has sunk by half, pour the remaining **{water - Math.round(water * 0.6)} ml**.

> Water at about 92 °C. If it tastes bitter, grind a little coarser.
`,
  },
  {
    name: 'Supply chain',
    source: `<script>
const partners = useData('Partners')
const deliveries = useData('Deliveries')
const [picked, setPicked] = useState('harbour')
const now = partners.find(p => p.id === picked)
const inbound = deliveries.filter(d => d.target === picked)
const outbound = deliveries.filter(d => d.source === picked)
const late = deliveries.filter(d => d.late)
const nameOf = id => partners.find(p => p.id === id)?.name
</script>

## All beans pass through {partners.find(p => p.role === 'Importer').name}

<Graph
  nodes={partners.map(p => ({ id: p.id, label: p.name, note: p.place, group: p.role, tone: late.some(d => d.source === p.id) ? 'warn' : 'neutral' }))}
  links={deliveries.map(d => ({ ...d, label: d.days + (d.days === 1 ? ' day' : ' days'), tone: d.late ? 'warn' : 'neutral' }))}
  picked={picked}
  onPick={p => setPicked(p.id)}
/>

<Row>
  <Stat label={now.name + ', per month'} value={now.monthly} unit="kg" />
  <Stat label="Supplied by" value={inbound.length} />
  <Stat label="Supplies" value={outbound.length} />
</Row>

{late.map(d => (
  <Callout key={d.source} tone="warn" title={'The delivery from ' + nameOf(d.source) + ' is late'}>It should take {d.days} days to {nameOf(d.target)}.</Callout>
))}

Click anyone in the picture to see how they are doing.
`,
  },
  {
    name: 'Layers of a coffee',
    source: `<script>
const DRINKS = {
  Espresso: { Espresso: 30 },
  Americano: { Espresso: 30, Water: 150 },
  Latte: { Espresso: 30, Milk: 170, Foam: 20 },
  Cappuccino: { Espresso: 30, Milk: 80, Foam: 70 },
  'Flat white': { Espresso: 40, Milk: 110, Foam: 6 },
}
const PARTS = [
  { name: 'Espresso', color: '#5b3420', say: 'Made under high pressure. The smallest part, and the strongest taste.' },
  { name: 'Water', color: '#8a5a38', say: 'Only makes the espresso longer, without changing its flavour.' },
  { name: 'Milk', color: '#d3a981', say: 'Sweetest at about 60 °C. Any hotter, and it tastes cooked.' },
  { name: 'Foam', color: '#f6ecdf', say: 'The thicker it is, the lighter it feels, and the sooner it gets cold.' },
]
const [drink, setDrink] = useState('Latte')
const [picked, setPicked] = useState('Milk')
const amount = name => DRINKS[drink][name] ?? 0
const total = PARTS.reduce((s, p) => s + amount(p.name), 0)
// Every layer stands on all that is below it
const layers = PARTS.map((p, i) => ({
  ...p,
  ml: amount(p.name),
  below: PARTS.slice(0, i).reduce((s, x) => s + amount(x.name), 0),
}))
const now = layers.find(l => l.name === picked && l.ml > 0) ?? layers[0]
</script>

## {drink}: {Math.round(now.ml / total * 100)}% of its {total} ml is {now.name.toLowerCase()}

<Segmented value={drink} onChange={setDrink} options={Object.keys(DRINKS)} />

<svg viewBox="0 0 480 280">
  <defs>
    <clipPath id="cup">
      <path d="M 90 30 L 290 30 L 268 236 Q 266 250 252 250 L 128 250 Q 114 250 112 236 Z" />
    </clipPath>
  </defs>

  <g clipPath="url(#cup)">
    <rect x="80" y="20" width="220" height="240" fill="soft" />
    {layers.map(l => (
      <rect
        key={l.name}
        smooth
        x="80"
        y={250 - l.below - l.ml}
        width="220"
        height={l.ml}
        fill={l.color}
        opacity={l.name === now.name ? 1 : 0.72}
        onClick={() => setPicked(l.name)}
      />
    ))}
  </g>
  <path d="M 90 30 L 112 236 Q 114 250 128 250 L 252 250 Q 266 250 268 236 L 290 30" fill="none" stroke="muted" strokeWidth="3" strokeLinejoin="round" />
  <path d="M 286 74 C 340 70 340 176 274 170" fill="none" stroke="muted" strokeWidth="3" />

  {layers.filter(l => l.ml > 0).map(l => (
    <g key={l.name} smooth transform={\`translate(0 \${250 - l.below - l.ml / 2})\`} onClick={() => setPicked(l.name)}>
      <line x1="330" y1="0" x2="352" y2="0" stroke="line" strokeWidth="2" />
      <text x="360" y="5" fontWeight={l.name === now.name ? 700 : 400} fill={l.name === now.name ? 'accent' : 'text'}>{l.name} {l.ml} ml</text>
    </g>
  ))}
</svg>

**{now.name}**: {now.say}
`,
  },
  {
    name: 'Pendulum',
    source: `<script>
const [length, setLength] = useState(100)
const [swing, setSwing] = useState(26)
const [since, setSince] = useState(0)
const [held, setHeld] = useState(null)
const t = useTime(held === null)
const period = 2 * Math.PI * Math.sqrt(length / 981)
const angle = held ?? swing * Math.cos(2 * Math.PI * (t - since) / period)

const TOP = { x: 240, y: 26 }
const size = length * 1.5
const at = deg => ({
  x: TOP.x + size * Math.sin(deg * Math.PI / 180),
  y: TOP.y + size * Math.cos(deg * Math.PI / 180),
})
const ball = at(angle)
const [left, right] = [at(-swing), at(swing)]
</script>

## {length} cm long, there and back in {period.toFixed(2)} seconds

<svg viewBox="0 0 480 310">
  <path d={\`M \${left.x} \${left.y} A \${size} \${size} 0 0 \${swing > 0 ? 0 : 1} \${right.x} \${right.y}\`} fill="none" stroke="line" strokeWidth="2" strokeDasharray="3 6" />
  <line x1={TOP.x} y1={TOP.y} x2={TOP.x} y2={TOP.y + size} stroke="line" strokeDasharray="2 5" />
  <line x1="180" y1={TOP.y} x2="300" y2={TOP.y} stroke="muted" strokeWidth="4" strokeLinecap="round" />
  <line x1={TOP.x} y1={TOP.y} x2={ball.x} y2={ball.y} stroke="text" strokeWidth="2" />
  <circle
    cx={ball.x} cy={ball.y} r="17" fill="blue"
    onDrag={p => setHeld(Math.max(-60, Math.min(60, Math.atan2(p.x - TOP.x, p.y - TOP.y) * 180 / Math.PI)))}
    onDragEnd={() => { setSwing(held ?? swing); setSince(t); setHeld(null) }}>
    <title>Hold and drag</title>
  </circle>
  <text x="464" y="296" textAnchor="end" fill="muted" fontSize="13">Drag the ball and let go</text>
</svg>

<Slider label="Length" value={length} min={30} max={170} step={5} unit="cm" onChange={setLength} />

{\`$$T = 2\\\\pi\\\\sqrt{\\\\frac{L}{g}} = 2\\\\pi\\\\sqrt{\\\\frac{\${(length / 100).toFixed(2)}}{9.81}} = \${period.toFixed(2)}\\\\text{ s}$$\`}

How far it swings hardly matters for the time it takes. Only the length does: four times as long takes twice the time.
`,
  },
  {
    name: 'Sun through the year',
    source: `<script>
const [day, setDay] = useState(172)
const [lat, setLat] = useState(37)
const [hour, setHour] = useState(9)
const rad = Math.PI / 180
const tilt = n => 23.44 * Math.sin(2 * Math.PI * (284 + n) / 365)
// How many degrees the sun is above the horizon at h o'clock
const height = (h, n) => Math.asin(
  Math.sin(lat * rad) * Math.sin(tilt(n) * rad) +
  Math.cos(lat * rad) * Math.cos(tilt(n) * rad) * Math.cos((h - 12) * 15 * rad)
) / rad
const half = Math.acos(Math.max(-1, Math.min(1, -Math.tan(lat * rad) * Math.tan(tilt(day) * rad)))) / rad / 15
const clock = h => \`\${Math.floor(h)}:\${String(Math.floor(h % 1 * 60)).padStart(2, '0')}\`
const date = new Date(2026, 0, day)

const X = h => 40 + h / 24 * 560
const Y = deg => 210 - deg * 2.1
const curve = n => Array.from({ length: 97 }, (_, i) => \`\${X(i / 4).toFixed(1)},\${Y(height(i / 4, n)).toFixed(1)}\`).join(' ')
const up = height(hour, day)
</script>

## {date.toLocaleDateString('en', { month: 'long', day: 'numeric' })} has {(half * 2).toFixed(1)} hours of daylight

<svg viewBox="0 0 640 330">
  <defs>
    <clipPath id="sky"><rect x="40" y="0" width="560" height="210" /></clipPath>
  </defs>
  <rect x={X(12 - half)} y="14" width={X(12 + half) - X(12 - half)} height="196" fill="orange" opacity="0.12" />
  <g clipPath="url(#sky)" fill="none" stroke="muted" strokeDasharray="4 5" opacity="0.6">
    <polyline points={curve(172)} />
    <polyline points={curve(355)} />
  </g>
  <text x={X(12)} y={Y(height(12, 172)) - 8} textAnchor="middle" fontSize="12" fill="muted">June</text>
  <text x={X(12)} y={Y(height(12, 355)) - 8} textAnchor="middle" fontSize="12" fill="muted">December</text>

  <polyline points={curve(day)} fill="none" stroke="line" strokeWidth="2" />
  <g clipPath="url(#sky)">
    <polyline points={curve(day)} fill="none" stroke="orange" strokeWidth="4" />
  </g>
  <line x1="40" y1="210" x2="600" y2="210" stroke="muted" strokeWidth="2" />
  {[0, 6, 12, 18, 24].map(h => (
    <g key={h}>
      <line x1={X(h)} y1="294" x2={X(h)} y2="300" stroke="muted" />
      <text x={X(h)} y="318" textAnchor="middle" fontSize="13" fill="muted">{h}:00</text>
    </g>
  ))}

  <line x1={X(hour)} y1={Y(up)} x2={X(hour)} y2="210" stroke="orange" strokeDasharray="2 4" />
  <circle cx={X(hour)} cy={Y(up)} r="13" fill={up > 0 ? 'orange' : 'muted'} stroke="panel" strokeWidth="3"
    onDrag={p => setHour(Math.max(0, Math.min(24, (p.x - 40) / 560 * 24)))} />
  <text x={X(hour) + (hour > 18 ? -20 : 20)} y={up > 0 ? Math.min(Y(up) + 5, 200) : Math.max(Y(up) + 5, 230)} textAnchor={hour > 18 ? 'end' : 'start'} fontWeight="700">
    {clock(hour)} {up > 0 ? \`\${up.toFixed(0)}° high\` : 'below the horizon'}
  </text>
</svg>

<Row>
  <Slider label="Day of the year" value={day} min={1} max={365} onChange={setDay} />
  <Slider label="Latitude" value={lat} min={0} max={66} unit="°" onChange={setLat} />
</Row>

Drag the sun through the day. It rises at {clock(12 - half)} and sets at {clock(12 + half)}, by the sun and not by the clock.
`,
  },
  {
    name: 'Mountain trail',
    source: `<script>
// The ground: lower the further from the summit, with two shoulders and a few gullies. From 0 to 1
const hill = (x, y) => Math.exp(-(x * x + y * y) / 3600)
const land = (x, y) => {
  const far = Math.hypot(x, y)
  const rock = 0.87 * Math.exp(-((far / 114) ** 1.3)) + 0.12 * hill(x + 80, y - 30) + 0.24 * hill(x - 60, y - 60)
  const gully = Math.abs(Math.sin(x / 40 + 1.7 * Math.sin(y / 47)) * Math.sin(y / 37 + 1.3 * Math.sin(x / 41 + 2.3)))
  const shore = Math.hypot(x + 14, y - 10) / (186 + 14 * Math.sin(x / 38 + 2.4) * Math.cos(y / 44))
  return rock * (1 - 0.5 * gully * Math.min(1, far / 100)) + 0.08 * (1 - shore ** 3)
}
// Where a place is in the drawing, seen from above at an angle
const tenth = n => Math.round(n * 10) / 10
const see = (x, y, z) => [tenth(392 + x), tenth(306 + y / 2 - 272 * z)]

// The trail: from the foot on the left, round two bends, to the summit
const LAST = 360
const trail = Array.from({ length: LAST + 1 }, (_, i) => {
  const far = 164 * (1 - i / LAST), a = Math.PI / 2 + 0.8 * Math.cos(i / 52.5 + 1.1)
  return [far * Math.cos(a), far * Math.sin(a)]
})
const sum = [0]
for (const [x, y] of trail) sum.push(sum[sum.length - 1] + land(x, y))
// A trail is smoother than the ground: the average of a few steps before and after
const height = trail.map((_, i) => {
  const near = Math.min(27, i, LAST - i)
  return (sum[i + near + 1] - sum[i - near]) / (2 * near + 1)
})
const line = trail.map(([x, y], i) => see(x, y, height[i]))
const metres = height.map(h => 1240 + 1620 * (h - height[0]) / (height[LAST] - height[0]))
const km = [0]
for (let i = 1; i <= LAST; i++) km[i] = km[i - 1] + 0.02 * Math.hypot(trail[i][0] - trail[i - 1][0], trail[i][1] - trail[i - 1][1])
const time = i => {
  const all = Math.round((km[i] / 5 + (metres[i] - 1240) / 600) * 60)
  return \`\${Math.floor(all / 60)} h \${all % 60} min\`
}
</script>

## {time(LAST)} to the summit

<script>
// From the summit outward in 64 directions, noting where each layer ends
const rays = Array.from({ length: 64 }, (_, i) => {
  const dx = Math.cos(i * Math.PI / 32), dy = Math.sin(i * Math.PI / 32), found = []
  let was = 1, n = 35
  for (let far = 9; n >= 0; far += 9) {
    const now = land(dx * far, dy * far)
    for (; n >= 0 && now < n / 36; n--) {
      const r = far - 9 * (n / 36 - now) / (was - now)
      found[n] = see(dx * r, dy * r, n / 35)
    }
    was = Math.min(was, now)
  }
  return found
})
// The ends of one layer, joined up, are a sheet. Sides away from the light are darker
const sheets = Array.from({ length: 36 }, (_, n) => {
  const edge = rays.map(r => r[n]), middle = see(0, 0, n / 35)
  const shade = edge.map((p, i) => {
    const a = edge[(i + 61) % 64], b = edge[(i + 3) % 64]
    return a[1] - b[1] > (a[0] - b[0]) / 2 ? middle : p
  })
  return { n, edge: edge.join(' '), shade: shade.join(' ') }
})
const chart = km.map((d, i) => [3 + 170 * d / km[LAST], 150 - 44 * (metres[i] - 1240) / 1620])

// Lighter towards the top, and the colours of dawn at the summit
const DAY = [[52, 28, 158], [84, 56, 206], [140, 118, 232], [206, 197, 246], [255, 255, 255]]
const DAWN = [[52, 28, 158], [104, 64, 208], [196, 122, 212], [255, 184, 150], [255, 247, 234]]
const paint = (colors, n) => {
  const i = Math.floor(n / 9)
  return \`rgb(\${colors[i].map((c, j) => Math.round(c + (colors[i + 1][j] - c) * (n / 9 - i)))})\`
}

const [spot, setSpot] = useState(null)
const walk = p => {
  const away = line.map(([x, y]) => Math.hypot(x - p.x, y - p.y))
  setSpot(away.indexOf(Math.min(...away)))
}
// It climbs once by itself. After eight seconds the clock stops, at the summit
const rested = useTick(8) > 0
const seconds = useTime(spot === null && !rested)
const part = rested ? 1 : Math.min(1, seconds / 7)
const at = spot ?? Math.round(LAST * part * part * (3 - 2 * part))
const top = at > LAST - 6
const light = top ? DAWN : DAY
</script>

<svg viewBox="0 0 640 432">
  <defs>
    {[['haze', '#8C76E8', 0.5], ['sun', '#FFAE6B', 1]].map(([id, color, strong]) => (
      <radialGradient key={id} id={id}>
        <stop offset="0" stopColor={color} stopOpacity={strong} />
        <stop offset="1" stopColor={color} stopOpacity="0" />
      </radialGradient>
    ))}
  </defs>
  <circle cx="392" cy="150" r="148" fill="url(#haze)" />
  <circle smooth={1.4} cx="392" cy="150" r="148" fill="url(#sun)" opacity={top ? 1 : 0} />

  <g smooth={1.4}>
    {sheets.map(({ n, edge, shade }) => (
      <g key={n}>
        <polygon points={edge} transform="translate(0 4)" fill={paint(light, n * 0.8)} />
        <polygon points={edge} fill={paint(light, n)} stroke="#fff" strokeOpacity="0.4" strokeWidth="0.7" />
        <polygon points={shade} fill="#1B0E5C" opacity="0.2" />
      </g>
    ))}
  </g>

  <g fill="none" strokeLinecap="round" strokeLinejoin="round">
    <polyline points={line} stroke="#fff" strokeWidth="2.6" strokeDasharray="0.1 7" />
    <polyline points={line.slice(0, at + 1)} transform="translate(1.5 4)" stroke="#1B0E5C" strokeOpacity="0.4" strokeWidth="6" />
    <polyline points={line.slice(0, at + 1)} stroke="#F0641E" strokeWidth="5" />
    <polyline points={chart} stroke="line" strokeWidth="2.5" />
    <polyline points={chart.slice(0, at + 1)} stroke="#F0641E" strokeWidth="2.5" />
  </g>
  <circle cx={line[0][0]} cy={line[0][1]} r="5" fill="#fff" stroke="#F0641E" strokeWidth="2.5" />
  <text x={line[0][0] - 14} y={line[0][1] + 5} textAnchor="end" fontWeight="600" fill="#fff">Start</text>
  <text x="412" y="39" fontWeight="600">Summit</text>

  <text x="0" y="56" fontSize="44" fontWeight="600" textLength="112">{Math.round(metres[at]).toLocaleString('en')}</text>
  <text x="119" y="56" fontSize="18" fontWeight="600">m</text>
  <text x="2" y="84" fontSize="14" fill="muted">{km[at].toFixed(1)} km and {time(at)} so far</text>

  <g onDrag={walk}>
    <title>Hold and drag</title>
    <circle cx={line[at][0]} cy={line[at][1]} r="40" fill="#fff" opacity="0" />
    <circle cx={line[at][0]} cy={line[at][1]} r="10" fill="#fff" />
    <circle cx={line[at][0]} cy={line[at][1]} r="6.5" fill="#F0641E" />
  </g>
</svg>

Drag the orange dot up the trail. The mountain is one formula, not a picture.

The time is a rule of thumb: an hour for every 5 km, plus one for every 600 m up.
`,
  },
  {
    name: 'A tree behind a number',
    source: `<script>
// What an iced latte costs to make, down to every part of it
const COSTS = [
  { id: 'cup', name: 'Iced latte' },
  { id: 'coffee', name: 'Coffee', parent: 'cup' },
  { id: 'milk', name: 'Milk', parent: 'cup', cost: 0.36 },
  { id: 'rest', name: 'The rest', parent: 'cup' },
  { id: 'beans', name: 'Beans', parent: 'coffee', cost: 0.41 },
  { id: 'roast', name: 'Lost in roasting', parent: 'coffee', cost: 0.06 },
  { id: 'pack', name: 'Cup and straw', parent: 'rest', cost: 0.14 },
  { id: 'ice', name: 'Ice', parent: 'rest', cost: 0.03 },
]
const sum = id => COSTS.filter(c => c.parent === id).reduce((s, c) => s + (c.cost ?? sum(c.id)), 0)
const rows = COSTS.map(c => ({ ...c, cost: c.cost ?? sum(c.id) }))
const g = layout(rows, [], { kind: 'tree', width: 600, size: [116, 46], levelGap: 44 })
const [over, setOver] = useState('beans')
const chain = []
for (let at = rows.find(r => r.id === over); at; at = rows.find(r => r.id === at.parent)) chain.push(at.id)
const now = rows.find(r => r.id === over)
</script>

## {now.name}: {Math.round(now.cost / rows[0].cost * 100)}% of what a cup costs

<svg viewBox={\`-4 -4 \${g.width + 8} \${g.height + 8}\`}>
  {g.links.map(l => (
    <path key={l.target} d={l.path} fill="none" stroke={chain.includes(l.target) ? 'accent' : 'line'} strokeWidth={2 + rows.find(r => r.id === l.target).cost * 16} strokeLinecap="round" />
  ))}
  {g.nodes.map(n => (
    <g key={n.id} onClick={() => setOver(n.id)}>
      <rect x={n.x - n.width / 2} y={n.y - n.height / 2} width={n.width} height={n.height} rx="8" fill="panel" stroke={chain.includes(n.id) ? 'accent' : 'line'} strokeWidth="1.5" />
      <text x={n.x} y={n.y - 4} textAnchor="middle">{n.name}</text>
      <text x={n.x} y={n.y + 15} textAnchor="middle" fontSize="13" fill="muted">\${n.cost.toFixed(2)}</text>
    </g>
  ))}
</svg>

The thicker a line, the larger its share. \`layout()\` worked out where everything goes; how it looks is drawn by hand.
`,
  },
  {
    name: 'All components',
    invented: true,
    source: `<script>
const [n, setN] = useState(40)
const [on, setOn] = useState(true)
const [size, setSize] = useState('Medium')
const [extras, setExtras] = useState(['Oat milk'])
const [day, setDay] = useState('')
const [name, setName] = useState('')
const [many, setMany] = useState(2)
const [ticked, setTicked] = useState(['Grinder'])
const orders = useData('Orders', { shop: 'Station' })
const partners = useData('Partners')
const tick = name => setTicked(ticked.includes(name) ? ticked.filter(x => x !== name) : [...ticked, name])
</script>

# Heading

Text can have **strong words**, *emphasis*, \`code\` and [links](https://example.com).

<Row>
  <Stat label="A number" value={n * 12} unit="cups" delta={4.2} deltaLabel="on last week" />
  <Stat label="Going down" value={n} unit="%" delta={-1.5} />
  <Stat label="Text works too" value={size} />
</Row>

<Row cols="1:1">
  <Panel title="Controls">
    <Slider label="Slider" value={n} min={0} max={100} onChange={setN} />
    <Row>
      <Select label="Select" value={size} options={['Small', 'Medium', 'Large']} onChange={setSize} />
      <MultiSelect label="Several" value={extras} options={['Oat milk', 'Vanilla syrup', 'Another shot', 'No ice']} placeholder="Nothing extra" onChange={setExtras} />
    </Row>
    <Row>
      <DateInput label="Day" value={day} onChange={setDay} />
      <NumberInput label="Amount" value={many} min={1} max={9} onChange={setMany} />
    </Row>
    <TextInput label="Text" value={name} placeholder="Write a name" onChange={setName} />
    <Toggle label="Heating" value={on} onChange={setOn} />
    <Row>
      <Button tone="main" onClick={() => setN(50)}>Reset</Button>
      <Button onClick={() => setN(n + 5)}>Add 5</Button>
      <Button tone="quiet" onClick={() => setN(0)}>Clear</Button>
    </Row>
  </Panel>
  <Panel title="Notes and labels" note={on ? 'hot' : 'cold'}>
    <Row>
      <Badge>Plain</Badge>
      <Badge tone="good">Fine</Badge>
      <Badge tone="warn">Watch</Badge>
      <Badge tone="bad">Sold out</Badge>
    </Row>
    <Callout tone="info">Something worth knowing.</Callout>
    <Callout tone="warn" title="Careful">Only two boxes of milk left.</Callout>
    <Box tone="accent">A small area on a background.</Box>
    <Meter label="Done" value={n} target={60} />
    <List items={[{ title: 'New beans have arrived', note: 'Ethiopia', tag: 'In stock', tone: 'good', time: '09:20' }, { title: 'Service the grinder', tag: 'To do', time: '14:00' }]} />
  </Panel>
</Row>

<Row cols="1:1">
  <Panel title="Lines">
    <Chart type="line" data={orders} x="day" y="cups" group="item" />
  </Panel>
  <Panel title="Shares">
    <Chart type="pie" data={orders.filter(o => o.day === 'Mon')} x="item" y="cups" />
  </Panel>
</Row>

<Panel title="Heat map">
  <Chart type="heatmap" data={orders} x="day" group="item" y="cups" />
</Panel>

<Tabs>
  <Tab title="Details">
    <Table rows={orders} />
  </Tab>
  <Tab title="Before opening">
    <Grid min="sm">
      {['Grinder', 'Espresso machine', 'Till'].map(name => (
        <Box key={name} tone={ticked.includes(name) ? 'good' : 'neutral'}>
          <Checkbox label={name} value={ticked.includes(name)} onChange={() => tick(name)} />
        </Box>
      ))}
    </Grid>
  </Tab>
  <Tab title="Suppliers">
    {partners.map(p => <Box key={p.id} dir="row" justify="between" tone="none"><Link to={p.site}>{p.name}</Link><Text tone="muted">{p.place}</Text></Box>)}
  </Tab>
</Tabs>

<Row cols="1:1:1">
  <Panel title="What happened">
    <Timeline items={[{ time: '08:00', title: 'Opened', tone: 'good' }, { time: '09:20', title: 'Delivery', note: 'Two bags of beans' }, { time: '11:45', title: 'Espresso machine reports a fault', tone: 'warn' }]} />
  </Panel>
  <Panel title="How far it is">
    <Steps items={[{ title: 'Ordered', status: 'done' }, { title: 'Roasting', note: 'Two more hours', status: 'now' }, { title: 'On its way to the shop', status: 'todo' }]} />
  </Panel>
  <Panel title="Who belongs to whom">
    <Graph kind="tree" height="sm" links={[{ source: 'Owner', target: 'Manager' }, { source: 'Manager', target: 'Barista' }, { source: 'Manager', target: 'Cashier' }]} />
  </Panel>
</Row>

<Details title="Folded up">
  Only the title shows until somebody opens it. Anything can be in here, such as a formula: $\\bar{x} = \\frac{1}{n}\\sum_{i=1}^{n} x_i$
</Details>
`,
  },
  {
    name: 'HTML page',
    source: `## What an A sounds like

For what neither components nor drawings can do, such as sound, a whole HTML page can be written. It runs in a frame of its own, without a network.

\`\`\`html run title="Pitch" height=190
<body style="margin:0;height:100vh;display:grid;place-content:center;justify-items:center;gap:14px;font:16px system-ui">
<output id="say" style="font-size:28px;font-variant-numeric:tabular-nums">440 Hz</output>
<input id="pitch" type="range" min="110" max="880" value="440" style="width:min(80vw,420px)" aria-label="Pitch">
<button id="play" style="padding:8px 20px;font:inherit">Play</button>
<script>
let audio, tone
const pitch = document.getElementById('pitch'), say = document.getElementById('say'), play = document.getElementById('play')
pitch.oninput = () => {
  say.textContent = pitch.value + ' Hz'
  if (tone) tone.frequency.value = pitch.value
}
play.onclick = () => {
  if (tone) { tone.stop(); tone = null; play.textContent = 'Play'; return }
  audio ??= new AudioContext()
  const volume = audio.createGain()
  volume.gain.value = 0.15
  tone = audio.createOscillator()
  tone.frequency.value = pitch.value
  tone.connect(volume).connect(audio.destination)
  tone.start()
  play.textContent = 'Stop'
}
</script>
</body>
\`\`\`

One octave higher is twice the frequency: the next A above 440 Hz is at 880 Hz.
`,
  },
]
