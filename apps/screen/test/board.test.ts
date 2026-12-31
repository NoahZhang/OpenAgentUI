import assert from 'node:assert/strict'
import { test } from 'node:test'
import { play } from '../../../examples/city/test/play.ts'
import { FLIGHTS } from '../flights/kind.ts'
import { drawnIn, settingOf } from '../src/board.ts'

const DOC = `<script>
const [bend, setBend] = useState(40)
const [count, setCount] = useState(3)
const [year, setYear] = useState(2025)
const [city, setCity] = useState('Rome')
const [shops, setShops] = useState(['a'])
const [on, setOn] = useState(false)
const [text, setText] = useState('')
const [times, setTimes] = useState(0)
</script>

## Bent by {bend}%

<Scene>
<Globe places={useData('Airport')} />
</Scene>

<Left>
<Panel title="Bend it">
<Slider label="Bend" value={bend} min={0} max={200} unit="%" onChange={setBend} />
<NumberInput label="Planes" value={count} min={1} onChange={setCount} />
<Toggle label="By itself" value={on} onChange={setOn} />
</Panel>
<Panel title="Where">
<Segmented label="Year" value={year} options={[{ value: 2025, label: 'Last' }, { value: 2026, label: 'This' }]} onChange={setYear} />
<Select label="City" value={city} options={['Rome', 'Oslo']} onChange={setCity} />
<MultiSelect label="Shops" value={shops} options={['a', 'b', 'c']} onChange={setShops} />
</Panel>
</Left>

<Right>
<Panel title="More">
<TextInput label="Name" value={text} onChange={setText} />
<Button onClick={() => setTimes(times + 1)}>Once more</Button>
<Button disabled onClick={() => setTimes(9)}>Not now</Button>
<Stat label="Times" value={times} />
</Panel>
</Right>
`
const drawn = () => {
  const { store, runtime, problems, settle } = play('en', DOC, undefined, FLIGHTS)
  assert.deepEqual(
    problems().filter((d) => d.level === 'error'),
    [],
  )
  const control = (label: string) => drawnIn(store).controls.find((c) => c.label === label)!
  /** As a phone does it. Gives back whether that was possible. */
  const set = (label: string, value: unknown) => {
    const to = settingOf(store, control(label).id, value as never)
    if (!to) return false
    runtime.event(to.handler, to.args)
    settle()
    return true
  }
  return { store, control, set, value: (label: string) => (control(label) as { value?: unknown }).value }
}

test('a phone gets to know what a document states, what can be set in it, and its panels', () => {
  const { store } = drawn()
  const { heading, controls, panels } = drawnIn(store)
  assert.equal(heading, 'Bent by 40%')
  assert.deepEqual(
    panels.map((p) => p.title),
    ['Bend it', 'Where', 'More'],
  )
  assert.deepEqual(
    controls.map(({ id: _, ...rest }) => rest),
    [
      { label: 'Bend', in: 'Bend it', kind: 'number', value: 40, min: 0, max: 200, step: 10, unit: '%' },
      { label: 'Planes', in: 'Bend it', kind: 'number', value: 3, min: 1 },
      { label: 'By itself', in: 'Bend it', kind: 'switch', value: false },
      {
        label: 'Year',
        in: 'Where',
        kind: 'one',
        value: '2025',
        options: [
          { value: '2025', label: 'Last' },
          { value: '2026', label: 'This' },
        ],
      },
      {
        label: 'City',
        in: 'Where',
        kind: 'one',
        value: 'Rome',
        options: ['Rome', 'Oslo'].map((name) => ({ value: name, label: name })),
      },
      {
        label: 'Shops',
        in: 'Where',
        kind: 'some',
        value: ['a'],
        options: ['a', 'b', 'c'].map((name) => ({ value: name, label: name })),
      },
      { label: 'Name', in: 'More', kind: 'text', value: '' },
      { label: 'Once more', in: 'More', kind: 'button' },
    ],
  )
})

test('what it sets is what somebody at the screen could have set, and nothing else', () => {
  const { store, set, value } = drawn()
  assert.ok(set('Bend', 75))
  assert.deepEqual([value('Bend'), drawnIn(store).heading], [75, 'Bent by 75%'])
  assert.ok(set('Bend', 1e9))
  assert.equal(value('Bend'), 200, 'not beyond its end')
  assert.ok(set('Year', '2026'))
  assert.equal(value('Year'), '2026')
  assert.ok(set('Shops', ['c', 'a']))
  assert.deepEqual(value('Shops'), ['c', 'a'])
  assert.ok(set('By itself', true) && set('Name', 'Mia') && set('Once more', null) && set('Once more', null))
  assert.deepEqual([value('By itself'), value('Name')], [true, 'Mia'])
  assert.match(store.text(), /Once more/)
  const [times] = [...store.get('root')!.kids].flatMap((id) => find(store, id, 'Stat'))
  assert.equal(times.props.value, 2)

  for (const [label, wrong] of [
    ['Bend', 'far'],
    ['Bend', Number.NaN],
    ['Year', '1999'],
    ['Year', 2026],
    ['Shops', ['a', 'z']],
    ['Shops', 'a'],
    ['By itself', 'yes'],
    ['Name', 5],
  ] as const)
    assert.equal(set(label, wrong), false, `${label} to ${wrong}`)
  const scene = store.get('root')!.kids.find((id) => store.get(id)!.type === 'Scene')!
  assert.equal(settingOf(store, scene, true), undefined, 'that is nothing to set')
  assert.equal(settingOf(store, 'gone', true), undefined)
})

function find(
  store: ReturnType<typeof drawn>['store'],
  id: string,
  type: string,
): { props: Record<string, unknown> }[] {
  const node = store.get(id)
  return node ? [...(node.type === type ? [node] : []), ...node.kids.flatMap((kid) => find(store, kid, type))] : []
}
