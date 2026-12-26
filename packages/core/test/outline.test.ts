import assert from 'node:assert/strict'
import { test } from 'node:test'
import { compile, outline } from '../src/index.ts'
import { catalog } from './helpers.ts'

test('an outline says what each block shows, follows and changes', () => {
  const { program } = compile(
    `<script>
const rows = useData('District', { where: { name: '东湾区' } })
const [rate, setRate] = useState(5)
const total = rows.reduce((s, r) => s + r.gdp, 0)
const next = total * (1 + rate / 100)
</script>

## 合计 {total}

<Panel title="试一试">
  <Slider value={rate} onChange={setRate} />
  <Stat label="明年" value={next} />
  {rows.map(r => <Stat key={r.name} label={r.name} value={r.gdp} />)}
</Panel>

<Button onClick={() => dispatch('focus', { name: '东湾区' })}>看一看</Button>
`,
    catalog,
  )
  assert.deepEqual(outline(program), {
    blocks: [
      { type: 'Panel', title: '试一试' },
      { type: 'Slider', in: 0, follows: ['rate'], changes: ['rate'] },
      { type: 'Stat', title: '明年', in: 0, shows: ['District'], follows: ['rate'] },
      { type: 'Stat', in: 0, shows: ['District'] },
      { type: 'Button' },
    ],
    data: [{ name: 'rows', source: 'District', params: { where: { name: '东湾区' } } }],
    inputs: [{ name: 'rate', initial: 5 }],
    actions: ['focus'],
  })
})

test('an outline follows requests written inside another expression', () => {
  const { program } = compile(
    `<script>\nconst me = useData('District', { where: { name: '东湾区' } })[0]\n</script>\n\n<Stat label="GDP" value={me.gdp} />\n`,
    catalog,
  )
  assert.deepEqual(outline(program).data, [{ name: 'me', source: 'District', params: { where: { name: '东湾区' } } }])
  assert.deepEqual(outline(program).blocks, [{ type: 'Stat', title: 'GDP', shows: ['District'] }])
})
