import type { Example } from './examples.ts'

export const chatExamples: Example[] = [
  {
    id: 'short',
    ask: 'What does GDP actually measure?',
    teach: true,
    answer: `GDP is the value of everything produced in a place within a year, counted once: the bread, but not again the flour that went into it.

It says how much is made and sold there. It does not say who gets the money, what was used up on the way, or how people live. Work that nobody pays for, such as looking after your own children, is not in it at all.
`,
  },
  {
    id: 'fastest',
    ask: 'Which district is growing fastest, and will it stay that way?',
    teach: true,
    answer: `<script>
const trend = useData('DistrictTrend')
const names = [...new Set(trend.map(t => t.district))]
const of = name => trend.filter(t => t.district === name)
const last = names.map(name => ({ name, now: of(name).at(-1).gdpGrowth, before: of(name)[0].gdpGrowth })).sort((a, b) => b.now - a.now)
const [first, second] = last
</script>

**{first.name}**, with {first.now}% in the last quarter. {second.name} comes next with {second.now}%.

<Chart type="line" data={trend} x="quarter" y="gdpGrowth" group="district" unit="%" />

<script>
const rising = last.filter(d => d.now > d.before)
</script>

Whether it stays that way cannot be told from these figures. What they do show: growth is higher than two years ago in {rising.length} of {names.length} districts, and {first.name} {first.now > first.before ? \`has gained \${(first.now - first.before).toFixed(1)} points in that time\` : 'is slower than it was then'}.
`,
  },
  {
    id: 'price',
    ask: 'What would a pay rise of 3% cost Headland Medical?',
    teach: true,
    answer: `<script>
const firm = useData('Enterprise', { where: { name: 'Headland Medical' } })[0]
</script>

What it pays its people is not in the data, only its revenue of \${firm.revenue}m. Set the share that goes into wages, and you see what a rise would cost:

<script>
const [share, setShare] = useState(30)
const [rise, setRise] = useState(3)
const cost = firm.revenue * share / 100 * rise / 100
</script>

<Box tone="none" border>
  <Slider label="Wages, share of revenue" value={share} min={5} max={60} step={1} unit="%" onChange={setShare} />
  <Slider label="Pay rise" value={rise} min={0} max={10} step={0.5} unit="%" onChange={setRise} />
  <Stat label="More per year" value={cost} unit="$m" digits={2} size="lg" />
</Box>

In many factories wages come to somewhere between 15 and 35% of revenue. For this company somebody in its finance department will know.
`,
  },
  {
    id: 'depend',
    ask: 'Who would suffer if Blue Bay Composites had to close?',
    answer: `<script>
const name = 'Blue Bay Composites'
const links = useData('Supply')
const direct = links.filter(l => l.source === name).sort((a, b) => b.value - a.value)
const share = l => l.value / links.filter(x => x.target === l.target).reduce((s, x) => s + x.value, 0) * 100
</script>

First of all **{direct[0].target}**: {share(direct[0]).toFixed(0)}% of what it buys in the city comes from {name}. {direct.length > 1 ? \`For \${direct[1].target} it is \${share(direct[1]).toFixed(0)}%.\` : ''}

<script>
const next = links.filter(l => direct.some(d => d.target === l.source))
</script>

<Graph
  links={[...direct, ...next].map(l => ({ ...l, label: \`$\${l.value}m\`, tone: l.source === name ? 'warn' : 'neutral' }))}
  picked={name}
  height="sm"
/>

<script>
const news = useData('Event', { where: { enterprise: name } })
</script>

{next.length ? \`After them it would reach \${[...new Set(next.map(l => l.target))].join(' and ')}, but only if they could not find another supplier.\` : 'It would end there.'} {news.length ? \`There is a reason to keep an eye on it: "\${news[0].title}" (\${news[0].date}).\` : ''}
`,
  },
  {
    id: 'plan',
    ask: 'Help me prepare a visit to the four companies with bad news',
    answer: `<script>
const bad = useData('Event', { where: { tone: 'Bad' } })
</script>

These are the {bad.length} of them, with what to ask about. Tick them off as you go:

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
      <Text size="sm" tone="muted">{s.firm.district}, revenue {s.firm.growth > 0 ? 'up' : 'down'} {Math.abs(s.firm.growth)}%</Text>
      {s.title}. {s.impact}.
    </Box>
  ))}
</Grid>

{done.length === stops.length ? 'All done.' : \`\${stops.length - done.length} to go.\`} Three questions fit all of them:

1. How long can you carry this without outside help?
2. Which of your suppliers or customers should know about it?
3. What could the city do within a month?
`,
  },
]
