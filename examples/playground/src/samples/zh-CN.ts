import type { Json } from '@openagentui/core'
import { type Sample, withStandard } from './shared.ts'

/** A coffee shop with two branches. Invented numbers. */
const ORDERS = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'].flatMap((day, i) =>
  (
    [
      ['拿铁', '河滨店', 62, 28],
      ['美式', '河滨店', 48, 20],
      ['手冲', '河滨店', 17, 42],
      ['拿铁', '车站店', 85, 28],
      ['美式', '车站店', 96, 20],
      ['手冲', '车站店', 6, 42],
    ] as const
  ).map(([item, shop, cups, price]) => {
    const busy = [0.92, 0.95, 1, 1.02, 1.12, shop === '河滨店' ? 1.6 : 0.7, shop === '河滨店' ? 1.5 : 0.6][i]
    const n = Math.round(cups * busy)
    return { day, item, shop, cups: n, revenue: n * price }
  }),
)
const BEANS = [
  { name: '耶加雪菲', left: 3.2, need: 5 },
  { name: '曼特宁', left: 7.5, need: 6 },
  { name: '意式拼配', left: 11, need: 18 },
]

export const catalog = withStandard({
  language: 'zh-CN',
  components: {},
  sources: {
    Orders: {
      desc: '最近一周的销量，每天每店每种咖啡一行',
      label: '销量',
      fields: {
        day: { type: 'string', label: '日期' },
        item: { type: 'string', label: '品类' },
        shop: { type: 'string', label: '门店' },
        cups: { type: 'number', label: '杯数', unit: '杯' },
        revenue: { type: 'number', label: '收入', unit: '元' },
      },
      params: 'shop?: string',
    },
    Beans: {
      desc: '咖啡豆库存',
      label: '库存',
      fields: {
        name: { type: 'string', label: '豆子' },
        left: { type: 'number', label: '剩余', unit: '公斤' },
        need: { type: 'number', label: '下周需要', unit: '公斤' },
      },
    },
    Partners: {
      desc: '从产地到门店，经手的各家',
      label: '供应链',
      fields: {
        id: { type: 'string' },
        name: { type: 'string', label: '名称' },
        role: { type: 'string', label: '环节', values: ['庄园', '进口商', '烘焙厂', '门店'] },
        place: { type: 'string', label: '所在地' },
        monthly: { type: 'number', label: '每月经手', unit: '公斤' },
        site: { type: 'string', label: '网站' },
      },
    },
    Deliveries: {
      desc: '谁给谁供货',
      label: '供货关系',
      fields: {
        source: { type: 'string', label: '供货方' },
        target: { type: 'string', label: '收货方' },
        days: { type: 'number', label: '路上几天', unit: '天' },
        late: { type: 'boolean', label: '是否晚点' },
      },
    },
  },
  actions: { order: { desc: '请采购下单', params: 'name: string; amount: number' } },
})

const PARTNERS = [
  {
    id: 'kochere',
    name: '科契尔庄园',
    role: '庄园',
    place: '埃塞俄比亚',
    monthly: 60,
    site: 'https://example.com/kochere',
  },
  { id: 'huila', name: '慧兰庄园', role: '庄园', place: '哥伦比亚', monthly: 90, site: 'https://example.com/huila' },
  { id: 'gayo', name: '迦佑庄园', role: '庄园', place: '印度尼西亚', monthly: 45, site: 'https://example.com/gayo' },
  { id: 'harbour', name: '海港贸易', role: '进口商', place: '港口', monthly: 195, site: 'https://example.com/harbour' },
  { id: 'roaster', name: '北街烘焙', role: '烘焙厂', place: '北街', monthly: 160, site: 'https://example.com/roaster' },
  { id: 'river', name: '河滨店', role: '门店', place: '河滨路', monthly: 66, site: 'https://example.com/river' },
  { id: 'station', name: '车站店', role: '门店', place: '车站广场', monthly: 82, site: 'https://example.com/station' },
]
const DELIVERIES = [
  { source: 'kochere', target: 'harbour', days: 38, late: false },
  { source: 'huila', target: 'harbour', days: 31, late: false },
  { source: 'gayo', target: 'harbour', days: 19, late: true },
  { source: 'harbour', target: 'roaster', days: 2, late: false },
  { source: 'roaster', target: 'river', days: 1, late: false },
  { source: 'roaster', target: 'station', days: 1, late: false },
]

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
    name: '咖啡店日报',
    source: `<script>
const [shop, setShop] = useState('河滨店')
const orders = useData('Orders')
const mine = orders.filter(o => o.shop === shop)
const cups = mine.reduce((s, o) => s + o.cups, 0)
const revenue = mine.reduce((s, o) => s + o.revenue, 0)
const days = [...new Set(orders.map(o => o.day))]
const best = days
  .map(day => ({ day, cups: mine.filter(o => o.day === day).reduce((s, o) => s + o.cups, 0) }))
  .sort((a, b) => b.cups - a.cups)[0]
</script>

## {shop}{best.day}最忙，卖了 {best.cups} 杯

<Segmented value={shop} onChange={setShop} options={['河滨店', '车站店']} />

<Row>
  <Stat label="一周销量" value={cups} unit="杯" size="lg" />
  <Stat label="一周收入" value={revenue} unit="元" size="lg" />
  <Stat label="平均每杯" value={revenue / cups} unit="元" digits={1} size="lg" />
</Row>

<Panel title="每天卖了多少">
  <Chart type="column" data={mine} x="day" y="cups" group="item" stack />
</Panel>

<script>
const beans = useData('Beans')
const short = beans.filter(b => b.left < b.need)
</script>

### {short.length} 种豆子不够下周用

{short.map(b => (
  <Row key={b.name} cols="3:1">
    <Meter label={b.name} value={b.left} max={b.need} unit="公斤" tone="warn" />
    <Button onClick={() => dispatch('order', { name: b.name, amount: b.need - b.left })}>补 {(b.need - b.left).toFixed(1)} 公斤</Button>
  </Row>
))}
`,
  },
  {
    name: '手冲比例',
    source: `<script>
const [grams, setGrams] = useState(15)
const [ratio, setRatio] = useState(15)
const water = grams * ratio
const cups = Math.max(1, Math.round(water / 220))
</script>

## {grams} 克粉配 {water} 毫升水，大约 {cups} 杯

<Slider label="咖啡粉" value={grams} min={8} max={40} step={1} unit="克" onChange={setGrams} />

<Segmented label="浓淡" value={ratio} onChange={setRatio} options={[{ value: 13, label: '浓' }, { value: 15, label: '适中' }, { value: 17, label: '淡' }]} />

1. 倒 **{grams * 2} 毫升**，等 30 秒，让粉吸饱水。
2. 慢慢画圈，倒到 **{Math.round(water * 0.6)} 毫升**。
3. 水位降到一半时倒完剩下的 **{water - Math.round(water * 0.6)} 毫升**。

> 水温 92 °C 左右。偏苦就把粉磨粗一点。
`,
  },
  {
    name: '供应链',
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

## 所有豆子都要经过{partners.find(p => p.role === '进口商').name}

<Graph
  nodes={partners.map(p => ({ id: p.id, label: p.name, note: p.place, group: p.role, tone: late.some(d => d.source === p.id) ? 'warn' : 'neutral' }))}
  links={deliveries.map(d => ({ ...d, label: d.days + ' 天', tone: d.late ? 'warn' : 'neutral' }))}
  picked={picked}
  onPick={p => setPicked(p.id)}
/>

<Row>
  <Stat label={now.name + '每月经手'} value={now.monthly} unit="公斤" />
  <Stat label="从几家进货" value={inbound.length} unit="家" />
  <Stat label="给几家供货" value={outbound.length} unit="家" />
</Row>

{late.map(d => (
  <Callout key={d.source} tone="warn" title={nameOf(d.source) + '的货晚了'}>原定 {d.days} 天到{nameOf(d.target)}，{inbound.length ? '先用库存顶上。' : '后面的几家都要等它。'}</Callout>
))}

点图上的任意一家看它的情况。
`,
  },
  {
    name: '咖啡的层次',
    source: `<script>
const DRINKS = {
  浓缩: { 浓缩: 30 },
  美式: { 浓缩: 30, 热水: 150 },
  拿铁: { 浓缩: 30, 牛奶: 170, 奶泡: 20 },
  卡布奇诺: { 浓缩: 30, 牛奶: 80, 奶泡: 70 },
  澳白: { 浓缩: 40, 牛奶: 110, 奶泡: 6 },
}
const PARTS = [
  { name: '浓缩', color: '#5b3420', say: '高压萃取出来的，体积最小，味道最重。' },
  { name: '热水', color: '#8a5a38', say: '只是把浓缩冲淡，不改变风味。' },
  { name: '牛奶', color: '#d3a981', say: '加热到 60 度左右最甜，再热就有熟味。' },
  { name: '奶泡', color: '#f6ecdf', say: '越厚，入口越轻，也越快变凉。' },
]
const [drink, setDrink] = useState('拿铁')
const [picked, setPicked] = useState('牛奶')
const amount = name => DRINKS[drink][name] ?? 0
const total = PARTS.reduce((s, p) => s + amount(p.name), 0)
// 每一层的底边：下面几层的总量
const layers = PARTS.map((p, i) => ({
  ...p,
  ml: amount(p.name),
  below: PARTS.slice(0, i).reduce((s, x) => s + amount(x.name), 0),
}))
const now = layers.find(l => l.name === picked && l.ml > 0) ?? layers[0]
</script>

## {drink}：{total} 毫升里，{now.name}占 {Math.round(now.ml / total * 100)}%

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

**{now.name}**：{now.say}
`,
  },
  {
    name: '单摆',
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

## 摆长 {length} 厘米，来回一次 {period.toFixed(2)} 秒

<svg viewBox="0 0 480 310">
  <path d={\`M \${left.x} \${left.y} A \${size} \${size} 0 0 \${swing > 0 ? 0 : 1} \${right.x} \${right.y}\`} fill="none" stroke="line" strokeWidth="2" strokeDasharray="3 6" />
  <line x1={TOP.x} y1={TOP.y} x2={TOP.x} y2={TOP.y + size} stroke="line" strokeDasharray="2 5" />
  <line x1="180" y1={TOP.y} x2="300" y2={TOP.y} stroke="muted" strokeWidth="4" strokeLinecap="round" />
  <line x1={TOP.x} y1={TOP.y} x2={ball.x} y2={ball.y} stroke="text" strokeWidth="2" />
  <circle
    cx={ball.x} cy={ball.y} r="17" fill="blue"
    onDrag={p => setHeld(Math.max(-60, Math.min(60, Math.atan2(p.x - TOP.x, p.y - TOP.y) * 180 / Math.PI)))}
    onDragEnd={() => { setSwing(held ?? swing); setSince(t); setHeld(null) }}>
    <title>按住拖动</title>
  </circle>
  <text x="464" y="296" textAnchor="end" fill="muted" fontSize="13">拖动小球，松手就摆</text>
</svg>

<Slider label="摆长" value={length} min={30} max={170} step={5} unit="厘米" onChange={setLength} />

{\`$$T = 2\\\\pi\\\\sqrt{\\\\frac{L}{g}} = 2\\\\pi\\\\sqrt{\\\\frac{\${(length / 100).toFixed(2)}}{9.81}} = \${period.toFixed(2)}\\\\text{ 秒}$$\`}

摆得高一点还是低一点，来回一次的时间几乎不变。只有摆长会改变它：长到 4 倍，时间才变成 2 倍。
`,
  },
  {
    name: '四季的太阳',
    source: `<script>
const [day, setDay] = useState(172)
const [lat, setLat] = useState(37)
const [hour, setHour] = useState(9)
const rad = Math.PI / 180
const tilt = n => 23.44 * Math.sin(2 * Math.PI * (284 + n) / 365)
// 太阳在 h 点钟时离地平线多少度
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

## {date.getMonth() + 1} 月 {date.getDate()} 日，白天 {(half * 2).toFixed(1)} 小时

<svg viewBox="0 0 640 330">
  <defs>
    <clipPath id="sky"><rect x="40" y="0" width="560" height="210" /></clipPath>
  </defs>
  <rect x={X(12 - half)} y="14" width={X(12 + half) - X(12 - half)} height="196" fill="orange" opacity="0.12" />
  <g clipPath="url(#sky)" fill="none" stroke="muted" strokeDasharray="4 5" opacity="0.6">
    <polyline points={curve(172)} />
    <polyline points={curve(355)} />
  </g>
  <text x={X(12)} y={Y(height(12, 172)) - 8} textAnchor="middle" fontSize="12" fill="muted">夏至</text>
  <text x={X(12)} y={Y(height(12, 355)) - 8} textAnchor="middle" fontSize="12" fill="muted">冬至</text>

  <polyline points={curve(day)} fill="none" stroke="line" strokeWidth="2" />
  <g clipPath="url(#sky)">
    <polyline points={curve(day)} fill="none" stroke="orange" strokeWidth="4" />
  </g>
  <line x1="40" y1="210" x2="600" y2="210" stroke="muted" strokeWidth="2" />
  {[0, 6, 12, 18, 24].map(h => (
    <g key={h}>
      <line x1={X(h)} y1="294" x2={X(h)} y2="300" stroke="muted" />
      <text x={X(h)} y="318" textAnchor="middle" fontSize="13" fill="muted">{h} 点</text>
    </g>
  ))}

  <line x1={X(hour)} y1={Y(up)} x2={X(hour)} y2="210" stroke="orange" strokeDasharray="2 4" />
  <circle cx={X(hour)} cy={Y(up)} r="13" fill={up > 0 ? 'orange' : 'muted'} stroke="panel" strokeWidth="3"
    onDrag={p => setHour(Math.max(0, Math.min(24, (p.x - 40) / 560 * 24)))} />
  <text x={X(hour) + (hour > 18 ? -20 : 20)} y={up > 0 ? Math.min(Y(up) + 5, 200) : Math.max(Y(up) + 5, 230)} textAnchor={hour > 18 ? 'end' : 'start'} fontWeight="700">
    {clock(hour)} {up > 0 ? \`高 \${up.toFixed(0)}°\` : '在地平线下'}
  </text>
</svg>

<Row>
  <Slider label="日期" value={day} min={1} max={365} unit="天" onChange={setDay} />
  <Slider label="纬度" value={lat} min={0} max={66} unit="°" onChange={setLat} />
</Row>

拖动太阳看一天里的变化。日出 {clock(12 - half)}，日落 {clock(12 + half)}（按太阳时，不算时差）。
`,
  },
  {
    name: '登山路线',
    source: `<script>
// 地形：离山顶越远越低，两边鼓起山梁，再切出几条沟。高度从 0 到 1
const hill = (x, y) => Math.exp(-(x * x + y * y) / 3600)
const land = (x, y) => {
  const far = Math.hypot(x, y)
  const rock = 0.87 * Math.exp(-((far / 114) ** 1.3)) + 0.12 * hill(x + 80, y - 30) + 0.24 * hill(x - 60, y - 60)
  const gully = Math.abs(Math.sin(x / 40 + 1.7 * Math.sin(y / 47)) * Math.sin(y / 37 + 1.3 * Math.sin(x / 41 + 2.3)))
  const shore = Math.hypot(x + 14, y - 10) / (186 + 14 * Math.sin(x / 38 + 2.4) * Math.cos(y / 44))
  return rock * (1 - 0.5 * gully * Math.min(1, far / 100)) + 0.08 * (1 - shore ** 3)
}
// 从斜上方看过去，落在图上的哪里
const tenth = n => Math.round(n * 10) / 10
const see = (x, y, z) => [tenth(392 + x), tenth(306 + y / 2 - 272 * z)]

// 路线：从左边山脚出发，拐两个弯到山顶
const LAST = 360
const trail = Array.from({ length: LAST + 1 }, (_, i) => {
  const far = 164 * (1 - i / LAST), a = Math.PI / 2 + 0.8 * Math.cos(i / 52.5 + 1.1)
  return [far * Math.cos(a), far * Math.sin(a)]
})
const sum = [0]
for (const [x, y] of trail) sum.push(sum[sum.length - 1] + land(x, y))
// 路比地面平缓：每一点取前后几步的平均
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
  return \`\${Math.floor(all / 60)} 小时 \${all % 60} 分\`
}
</script>

## 走到山顶要 {time(LAST)}

<script>
// 从山顶朝 64 个方向往外走，每降一层记下走到了哪里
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
// 同一层的点连起来，就是一片。背着光的那几面再压暗一点
const sheets = Array.from({ length: 36 }, (_, n) => {
  const edge = rays.map(r => r[n]), middle = see(0, 0, n / 35)
  const shade = edge.map((p, i) => {
    const a = edge[(i + 61) % 64], b = edge[(i + 3) % 64]
    return a[1] - b[1] > (a[0] - b[0]) / 2 ? middle : p
  })
  return { n, edge: edge.join(' '), shade: shade.join(' ') }
})
const chart = km.map((d, i) => [3 + 170 * d / km[LAST], 150 - 44 * (metres[i] - 1240) / 1620])

// 越高越亮。到了山顶，换成朝霞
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
// 没人碰就自己走一遍。八秒后停表，人在山顶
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
  <text x={line[0][0] - 14} y={line[0][1] + 5} textAnchor="end" fontWeight="600" fill="#fff">起点</text>
  <text x="412" y="39" fontWeight="600">终点</text>

  <text x="0" y="56" fontSize="44" fontWeight="600" textLength="112">{Math.round(metres[at]).toLocaleString('en')}</text>
  <text x="119" y="56" fontSize="18" fontWeight="600">米</text>
  <text x="2" y="84" fontSize="14" fill="muted">走了 {km[at].toFixed(1)} 公里，{time(at)}</text>

  <g onDrag={walk}>
    <title>按住拖动</title>
    <circle cx={line[at][0]} cy={line[at][1]} r="40" fill="#fff" opacity="0" />
    <circle cx={line[at][0]} cy={line[at][1]} r="10" fill="#fff" />
    <circle cx={line[at][0]} cy={line[at][1]} r="6.5" fill="#F0641E" />
  </g>
</svg>

拖着橙色的点，沿路线上山。整座山是一条公式算出来的，没有图片。

时间按徒步常用的估法：每 5 公里算 1 小时，每爬高 600 米再加 1 小时。
`,
  },
  {
    name: '数字背后的树',
    source: `<script>
// 冰拿铁一杯的成本，拆到每一项
const COSTS = [
  { id: 'cup', name: '一杯冰拿铁' },
  { id: 'coffee', name: '咖啡', parent: 'cup' },
  { id: 'milk', name: '牛奶', parent: 'cup', cost: 2.4 },
  { id: 'rest', name: '其他', parent: 'cup' },
  { id: 'beans', name: '豆子', parent: 'coffee', cost: 2.7 },
  { id: 'roast', name: '烘焙损耗', parent: 'coffee', cost: 0.4 },
  { id: 'pack', name: '杯子和吸管', parent: 'rest', cost: 0.9 },
  { id: 'ice', name: '冰', parent: 'rest', cost: 0.2 },
]
const sum = id => COSTS.filter(c => c.parent === id).reduce((s, c) => s + (c.cost ?? sum(c.id)), 0)
const rows = COSTS.map(c => ({ ...c, cost: c.cost ?? sum(c.id) }))
const g = layout(rows, [], { kind: 'tree', width: 600, size: [104, 46], levelGap: 44 })
const [over, setOver] = useState('beans')
const chain = []
for (let at = rows.find(r => r.id === over); at; at = rows.find(r => r.id === at.parent)) chain.push(at.id)
const now = rows.find(r => r.id === over)
</script>

## {now.name}占一杯成本的 {Math.round(now.cost / rows[0].cost * 100)}%

<svg viewBox={\`-4 -4 \${g.width + 8} \${g.height + 8}\`}>
  {g.links.map(l => (
    <path key={l.target} d={l.path} fill="none" stroke={chain.includes(l.target) ? 'accent' : 'line'} strokeWidth={2 + rows.find(r => r.id === l.target).cost * 2.4} strokeLinecap="round" />
  ))}
  {g.nodes.map(n => (
    <g key={n.id} onClick={() => setOver(n.id)}>
      <rect x={n.x - n.width / 2} y={n.y - n.height / 2} width={n.width} height={n.height} rx="8" fill="panel" stroke={chain.includes(n.id) ? 'accent' : 'line'} strokeWidth="1.5" />
      <text x={n.x} y={n.y - 4} textAnchor="middle">{n.name}</text>
      <text x={n.x} y={n.y + 15} textAnchor="middle" fontSize="13" fill="muted">{n.cost.toFixed(1)} 元</text>
    </g>
  ))}
</svg>

线越粗，占的成本越多。位置是 \`layout()\` 排的，样子是自己画的。
`,
  },
  {
    name: '组件一览',
    invented: true,
    source: `<script>
const [n, setN] = useState(40)
const [on, setOn] = useState(true)
const [size, setSize] = useState('中杯')
const [extras, setExtras] = useState(['燕麦奶'])
const [day, setDay] = useState('')
const [name, setName] = useState('')
const [many, setMany] = useState(2)
const [ticked, setTicked] = useState(['磨豆机'])
const orders = useData('Orders', { shop: '车站店' })
const partners = useData('Partners')
const tick = name => setTicked(ticked.includes(name) ? ticked.filter(x => x !== name) : [...ticked, name])
</script>

# 一级标题

正文可以有 **重点**、*强调*、\`代码\` 和[链接](https://example.com)。

<Row>
  <Stat label="数字" value={n * 12} unit="杯" delta={4.2} deltaLabel="比上周" />
  <Stat label="下降" value={n} unit="%" delta={-1.5} />
  <Stat label="文字也可以" value={size} />
</Row>

<Row cols="1:1">
  <Panel title="控件">
    <Slider label="滑块" value={n} min={0} max={100} onChange={setN} />
    <Row>
      <Select label="下拉" value={size} options={['小杯', '中杯', '大杯']} onChange={setSize} />
      <MultiSelect label="多选" value={extras} options={['燕麦奶', '香草糖浆', '加一份浓缩', '去冰']} placeholder="什么都不加" onChange={setExtras} />
    </Row>
    <Row>
      <DateInput label="日期" value={day} onChange={setDay} />
      <NumberInput label="数量" value={many} min={1} max={9} onChange={setMany} />
    </Row>
    <TextInput label="文字" value={name} placeholder="写个名字" onChange={setName} />
    <Toggle label="加热" value={on} onChange={setOn} />
    <Row>
      <Button tone="main" onClick={() => setN(50)}>恢复默认</Button>
      <Button onClick={() => setN(n + 5)}>加 5</Button>
      <Button tone="quiet" onClick={() => setN(0)}>清零</Button>
    </Row>
  </Panel>
  <Panel title="提示和标签" note={on ? '热的' : '冰的'}>
    <Row>
      <Badge>普通</Badge>
      <Badge tone="good">正常</Badge>
      <Badge tone="warn">留意</Badge>
      <Badge tone="bad">停售</Badge>
    </Row>
    <Callout tone="info">普通说明。</Callout>
    <Callout tone="warn" title="留意">牛奶只剩两箱。</Callout>
    <Box tone="accent">带底色的一小块。</Box>
    <Meter label="完成度" value={n} target={60} />
    <List items={[{ title: '新到一批豆子', note: '埃塞俄比亚', tag: '已入库', tone: 'good', time: '09:20' }, { title: '磨豆机保养', tag: '待办', time: '14:00' }]} />
  </Panel>
</Row>

<Row cols="1:1">
  <Panel title="折线">
    <Chart type="line" data={orders} x="day" y="cups" group="item" />
  </Panel>
  <Panel title="占比">
    <Chart type="pie" data={orders.filter(o => o.day === '周一')} x="item" y="cups" />
  </Panel>
</Row>

<Panel title="热力图">
  <Chart type="heatmap" data={orders} x="day" group="item" y="cups" />
</Panel>

<Tabs>
  <Tab title="明细">
    <Table rows={orders} />
  </Tab>
  <Tab title="开店清单">
    <Grid min="sm">
      {['磨豆机', '咖啡机', '收银台'].map(name => (
        <Box key={name} tone={ticked.includes(name) ? 'good' : 'neutral'}>
          <Checkbox label={name} value={ticked.includes(name)} onChange={() => tick(name)} />
        </Box>
      ))}
    </Grid>
  </Tab>
  <Tab title="供货方">
    {partners.map(p => <Box key={p.id} dir="row" justify="between" tone="none"><Link to={p.site}>{p.name}</Link><Text tone="muted">{p.place}</Text></Box>)}
  </Tab>
</Tabs>

<Row cols="1:1:1">
  <Panel title="经过">
    <Timeline items={[{ time: '08:00', title: '开门', tone: 'good' }, { time: '09:20', title: '到货', note: '两袋豆子' }, { time: '11:45', title: '咖啡机报警', tone: 'warn' }]} />
  </Panel>
  <Panel title="进度">
    <Steps items={[{ title: '下单', status: 'done' }, { title: '烘焙', note: '还要两小时', status: 'now' }, { title: '送到店里', status: 'todo' }]} />
  </Panel>
  <Panel title="关系">
    <Graph kind="tree" height="sm" links={[{ source: '老板', target: '店长' }, { source: '店长', target: '咖啡师' }, { source: '店长', target: '收银' }]} />
  </Panel>
</Row>

<Details title="折叠起来的内容">
  平时只看得到标题，点开才显示。里面可以放任何东西，比如公式：$\\bar{x} = \\frac{1}{n}\\sum_{i=1}^{n} x_i$
</Details>
`,
  },
  {
    name: '网页',
    source: `## 听一听 A 音

组件和示意图都做不到的，例如声音，可以写一个完整的网页。它在单独的框里运行，不能联网。

\`\`\`html run title="音高" height=190
<body style="margin:0;height:100vh;display:grid;place-content:center;justify-items:center;gap:14px;font:16px system-ui">
<output id="say" style="font-size:28px;font-variant-numeric:tabular-nums">440 赫兹</output>
<input id="pitch" type="range" min="110" max="880" value="440" style="width:min(80vw,420px)" aria-label="音高">
<button id="play" style="padding:8px 20px;font:inherit">播放</button>
<script>
let audio, tone
const pitch = document.getElementById('pitch'), say = document.getElementById('say'), play = document.getElementById('play')
pitch.oninput = () => {
  say.textContent = pitch.value + ' 赫兹'
  if (tone) tone.frequency.value = pitch.value
}
play.onclick = () => {
  if (tone) { tone.stop(); tone = null; play.textContent = '播放'; return }
  audio ??= new AudioContext()
  const volume = audio.createGain()
  volume.gain.value = 0.15
  tone = audio.createOscillator()
  tone.frequency.value = pitch.value
  tone.connect(volume).connect(audio.destination)
  tone.start()
  play.textContent = '停下'
}
</script>
</body>
\`\`\`

高一个八度，频率就翻一倍：440 赫兹上面的 A 是 880 赫兹。
`,
  },
]
