import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  Conversation,
  type ConversationEvent,
  type ConversationOptions,
  type Step,
  type Turn,
  type Writer,
  WriterError,
} from '../src/index.ts'

const CATALOG = {
  components: {
    Stat: { desc: 'one number', props: 'label: string; value: number', children: 'none' as const, facts: ['value'] },
    Slider: { desc: 'a slider', props: 'value: number; onChange: (v: number) => void', children: 'none' as const },
    Image: {
      desc: 'a picture',
      props: 'find: string',
      children: 'none' as const,
      lookup: { find: '$pictures' as const },
    },
  },
  sources: { Orders: { desc: 'orders', label: 'Orders', fields: { amount: { type: 'number' as const } } } },
}
const LOAN = `A loan costs more than it lends.

<script>
const [rate, setRate] = useState(5)
</script>

<Slider value={rate} onChange={setRate} />

You pay {(1000 * rate) / 100} a year.
`
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

type Answer = string | Error | ((signal: AbortSignal) => AsyncGenerator<string>)
function start(answers: Answer[], options: Partial<ConversationOptions> = {}) {
  const calls: Turn[][] = []
  const write: Writer = async function* ({ turns, signal }) {
    calls.push(structuredClone(turns))
    const answer = answers.shift()
    if (answer instanceof Error) throw answer
    if (typeof answer === 'function') yield* answer(signal)
    else yield answer ?? ''
  }
  const stored: string[] = []
  const talk = new Conversation({
    mode: 'chat',
    catalog: CATALOG,
    system: 'SYSTEM',
    read: async (source) => (source === '$pictures' ? [{ url: 'https://pics.example/1.jpg' }] : [{ amount: 7 }]),
    write,
    store: {
      load: async () => [],
      add: async (n, step) => void stored.push(`+${n} ${step.ask}`),
      undo: async (n) => void stored.push(`-${n}`),
    },
    ...options,
  })
  const events: ConversationEvent[] = []
  talk.join((e) => events.push(e))
  const of = <T extends ConversationEvent['t']>(t: T) =>
    events.filter((e): e is Extract<ConversationEvent, { t: T }> => e.t === t)
  const ask = async (text: string, state = {}) => {
    talk.ask(text, state)
    await talk.settled()
  }
  return { talk, calls, events, of, ask, stored }
}

test('a chat remembers what was said, and what was set in the last answer', async () => {
  const { talk, calls, of, ask, stored } = start(['Hello!', LOAN, 'Because of interest.'])
  await talk.ready
  await ask('Hi')
  await ask('What does a loan cost?')
  await ask('Why?', { rate: 7 })
  assert.deepEqual(calls[1], [
    { role: 'user', content: 'Hi' },
    { role: 'assistant', content: 'Hello!' },
    { role: 'user', content: 'What does a loan cost?' },
  ])
  assert.equal(calls[2].length, 5)
  assert.equal(calls[2][3].content, LOAN)
  assert.equal(calls[2][4].content, 'People have set it to: {"rate":7}\n\nWhy?')
  assert.deepEqual(
    of('begin').map((e) => e.number),
    [1, 2, 3],
  )
  assert.deepEqual(
    of('finish').map((e) => [e.count, e.last?.ask]),
    [
      [1, 'Hi'],
      [2, 'What does a loan cost?'],
      [3, 'Why?'],
    ],
  )
  await wait(5)
  assert.deepEqual(stored, ['+1 Hi', '+2 What does a loan cost?', '+3 Why?'])
})

test('a change may be about an answer further up, and gives a new one', async () => {
  const change = '<<<<<<< SEARCH\nuseState(5)\n=======\nuseState(3)\n>>>>>>> REPLACE\n'
  const { talk, ask } = start([LOAN, 'You are welcome.', change])
  await talk.ready
  await ask('What does a loan cost?')
  await ask('Thanks')
  await ask('Start at 3')
  assert.equal(talk.steps.length, 3)
  assert.equal(talk.steps[0].source, LOAN, 'what was said stays as it was')
  assert.equal(talk.steps[2].source, LOAN.replace('useState(5)', 'useState(3)'))
})

test('old answers are left out when there is no more room for them', async () => {
  const { talk, calls, ask } = start(['a'.repeat(300), 'b'.repeat(300), 'c'], { memory: 500 })
  await talk.ready
  await ask('one')
  await ask('two')
  await ask('three')
  assert.deepEqual(
    calls[2].map((t) => t.content[0]),
    ['t', 'b', 't'],
  )
})

test('an answer can be written again, and a question can be asked differently', async () => {
  const { talk, calls, of, ask, stored } = start(['one', 'two', 'two again', 'other'])
  await talk.ready
  await ask('first')
  await ask('second')
  talk.retry()
  await talk.settled()
  assert.deepEqual(
    talk.steps.map((s) => s.source),
    ['one', 'two again'],
  )
  assert.equal(calls[2].length, 3, 'the answer that was not good is not shown to the model')
  assert.equal(of('begin').at(-1)?.number, 2)
  talk.edit(1, 'something else')
  await talk.settled()
  assert.deepEqual(
    talk.steps.map((s) => `${s.ask}: ${s.source}`),
    ['something else: other'],
  )
  assert.deepEqual(calls[3], [{ role: 'user', content: 'something else' }])
  await wait(5)
  // The same number may be written again. Whatever came after it is taken away.
  assert.deepEqual(stored, ['+1 first', '+2 second', '+2 second', '-2', '+1 something else'])
  talk.edit(5, 'nothing there')
  assert.equal(talk.steps.length, 1)
})

test('when a second try fails, the first answer stays', async () => {
  const { talk, of, ask, stored } = start(['one', new WriterError('busy')])
  await talk.ready
  await ask('first')
  talk.retry()
  await talk.settled()
  assert.deepEqual(
    talk.steps.map((s) => s.source),
    ['one'],
  )
  const end = of('finish').at(-1)
  assert.equal(end?.last?.source, 'one')
  assert.equal(end?.failed, 'busy')
  await wait(5)
  assert.deepEqual(stored, ['+1 first'])
})

test('half an answer in words is worth keeping, none at all is not', async () => {
  const breaks = async function* () {
    yield 'It is because '
    throw new WriterError('offline')
  }
  const { talk, of, ask } = start([breaks, new WriterError('offline')])
  await talk.ready
  await ask('Why?')
  assert.deepEqual(
    talk.steps.map((s) => s.source),
    ['It is because '],
  )
  await ask('Why?')
  assert.equal(talk.steps.length, 1)
  // The reason comes with the end, and not after it.
  assert.deepEqual(
    of('finish').map((e) => [e.count, e.failed]),
    [
      [1, 'offline'],
      [1, 'offline'],
    ],
  )
})

test('everything can be taken back in a chat', async () => {
  const { talk, ask, of } = start(['one'])
  await talk.ready
  await ask('first')
  talk.undo()
  assert.equal(talk.steps.length, 0)
  assert.deepEqual(of('finish').at(-1), { t: 'finish', count: 0, hints: [] })
})

test('someone who joins in the middle gets what was said and what is being written', async () => {
  let go = () => {}
  const gate = new Promise<void>((r) => (go = r))
  const slow = async function* () {
    yield 'Let me see. '
    await gate
    yield 'Yes.'
  }
  const { talk, ask } = start(['one', slow])
  await talk.ready
  await ask('first')
  talk.ask('second')
  await wait(10)
  const late: ConversationEvent[] = []
  talk.join((e) => late.push(e))
  assert.deepEqual(
    late.map((e) => e.t),
    ['hello', 'begin', 'program', 'text'],
  )
  const [hello, begin] = late
  assert.ok(hello.t === 'hello' && hello.mode === 'chat' && hello.steps.length === 1)
  assert.ok(begin.t === 'begin' && begin.number === 2)
  go()
  await talk.settled()
  const after: ConversationEvent[] = []
  talk.join((e) => after.push(e))
  assert.deepEqual(
    after.map((e) => e.t),
    ['hello'],
    'finished answers are drawn from their source',
  )
})

test('what a component looks up is on its way before the component is there', async () => {
  const { of, talk, ask } = start(['Here is one:\n\n<Image find="red panda" />\n'])
  await talk.ready
  await ask('Show me a red panda')
  await wait(5)
  assert.deepEqual(of('expect')[0], { t: 'expect', source: '$pictures', params: { find: 'red panda' } })
  assert.deepEqual(of('data')[0].result, { value: [{ url: 'https://pics.example/1.jpg' }] })
  // Only what the catalog mentions can be looked up.
  await assert.rejects(talk.query('$secrets', { find: 'x' }), /no data source/)
  await assert.rejects(talk.query('$pictures', { find: 'x', more: 1 }), /unknown parameter/)
})

test('web pages of the whole chat can be quoted', async () => {
  const text = 'Visitors: 5.2 million.'
  const search = {
    find: async () => [{ url: 'https://a.example/1', title: 'Visitors', text }],
  }
  const calls: string[] = []
  const answers = ['There were 5.2 million visitors[^1].', 'Thanks to you.', 'As I said, 5.2 million[^1].']
  const write: Writer = async function* ({ system, tools, signal }) {
    calls.push(system)
    if (calls.length === 1) await tools!.find((t) => t.name === 'web_search')!.run({ query: 'visitors' }, signal)
    yield answers[calls.length - 1]
  }
  const { talk, ask } = start([], { write, search, repair: false })
  await talk.ready
  await ask('How many visitors?')
  await ask('Thanks')
  await ask('How many again?')
  assert.deepEqual(
    talk.steps.map((s) => s.pages?.map((p) => p.n)),
    [[1], undefined, [1]],
  )
})

test('a history kept elsewhere can be put back', async () => {
  const { talk, of, events } = start([])
  await talk.ready
  const steps: Step[] = [{ ask: 'Hi', source: 'Hello!', by: 'model' }]
  talk.restore(steps)
  assert.deepEqual(events.at(-2), { t: 'hello', mode: 'chat', open: true, steps, hints: [] })
  assert.deepEqual(of('program'), [])
})
