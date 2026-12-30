import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  Conversation,
  type ConversationOptions,
  loadEngine,
  type Piece,
  type Writer,
  WriterError,
} from '@openagentui/core'
import { Surface } from '../src/surface.ts'
import { Talk } from '../src/talk.ts'

// On a busy computer the sandbox takes longer to load than the tests wait for a picture.
await loadEngine()

const CATALOG = {
  components: {
    Stat: { desc: 'one number', props: 'label: string; value: number', children: 'none' as const, facts: ['value'] },
    Image: {
      desc: 'a picture',
      props: 'find: string',
      children: 'none' as const,
      lookup: { find: '$pictures' as const },
    },
    Tabs: { desc: 'views', children: ['Tab'] },
    Tab: { desc: 'one of them', props: 'title: string', parents: ['Tabs'] },
    Row: { desc: 'side by side' },
    Columns: {
      desc: 'one column for each name',
      props: 'data: any[]; x: string; y: string',
      children: 'none' as const,
      distinct: [{ rows: 'data', by: ['x'], value: 'y' }],
      needs: [{ rows: 'data', names: ['x'], numbers: ['y'], belowZero: 'Leave them out' }],
    },
  },
}
/** The same with data to read. */
const WITH_DATA = {
  ...CATALOG,
  sources: {
    Orders: {
      desc: 'one row a day',
      label: 'Orders by day',
      fields: { cups: { type: 'number' as const } },
      params: 'shop?: string',
    },
    Shops: { desc: 'one row a shop', fields: { cups: { type: 'number' as const } } },
  },
}
async function until(check: () => unknown) {
  const end = Date.now() + 3000
  while (!check()) {
    if (Date.now() > end) throw new Error('Waited too long')
    await new Promise((r) => setTimeout(r, 2))
  }
}

type Answer = string | Error | ((signal: AbortSignal) => AsyncGenerator<Piece>)
function start(answers: Answer[], options: Partial<ConversationOptions> = {}) {
  const write: Writer = async function* ({ signal }) {
    const answer = answers.shift()
    if (answer instanceof Error) throw answer
    if (typeof answer === 'function') yield* answer(signal)
    else for (const part of (answer ?? '').match(/[\s\S]{1,9}/g) ?? []) yield part
  }
  const conversation = new Conversation({
    mode: 'chat',
    catalog: CATALOG,
    system: '',
    read: async () => [],
    write,
    repair: false,
    ...options,
  })
  const talk = new Talk(conversation, { catalog: options.catalog ?? CATALOG })
  const leave = talk.follow()
  const now = () => talk.snapshot()
  // What went back into the input on the way counts, too. From a server every event comes by itself, and is drawn.
  const back: string[] = []
  talk.subscribe(() => {
    const { unanswered } = now()
    if (unanswered && back.at(-1) !== unanswered) back.push(unanswered)
  })
  const said = () => now().messages.map((m) => [m.ask, m.surface.store.text(), m.live ? 'live' : (m.failed ?? 'done')])
  const idle = async () => {
    await conversation.settled()
    await until(() => now().phase === 'idle')
    await new Promise((r) => setTimeout(r, 10))
  }
  return { talk, conversation, now, said, back, idle, leave }
}
const silent = async function* (signal: AbortSignal) {
  await new Promise((r) => signal.addEventListener('abort', r))
}
const half = async function* () {
  yield 'Half an answer'
  throw new WriterError('busy')
}

test('every answer of a chat has a surface of its own, and keeps it', async () => {
  const { talk, now, said, idle, leave } = start([
    '**Yes**, of course.',
    '<script>\nconst [n, set] = useState(2)\n</script>\n\n{n * 21}\n',
  ])
  assert.equal(now().phase, 'idle')
  talk.ask('Really?')
  assert.deepEqual(said(), [['Really?', '', 'live']])
  await idle()
  const first = now().messages[0].surface
  talk.ask('And how much?')
  await idle()
  assert.deepEqual(said(), [
    ['Really?', 'Yes, of course.', 'done'],
    ['And how much?', '42', 'done'],
  ])
  assert.equal(now().messages[0].surface, first)
  assert.equal(now().messages[0].source, '**Yes**, of course.')
  assert.deepEqual(now().messages[1].surface.state, { n: 2 })
  leave()
  assert.equal(now().messages.length, 0)
})

test('a history is drawn from its sources', async () => {
  const steps = [
    { ask: 'one', source: 'Two is {1 + 1}', by: 'model' as const },
    {
      ask: 'quote',
      source: 'It says so[^1].',
      by: 'model' as const,
      pages: [{ n: 1, url: 'https://a.example', title: 'A' }],
    },
  ]
  const { now, said, leave } = start([], {
    store: { load: async () => steps, add: async () => {}, undo: async () => {} },
  })
  // Each is drawn by itself, and the last may be there before the first.
  await until(() => now().messages.length === 2 && now().messages.every((m) => m.surface.store.text()))
  assert.deepEqual(said(), [
    ['one', 'Two is 2', 'done'],
    ['quote', 'It says so.', 'done'],
  ])
  assert.equal(now().messages[1].surface.page(1)?.title, 'A')
  leave()
})

test('what was stopped before the first word goes back where it was typed', async () => {
  const { talk, now, said, back, idle, leave } = start(['one', silent, silent, silent])
  const stop = async () => {
    await new Promise((r) => setTimeout(r, 5))
    talk.stop()
    await idle()
    assert.deepEqual(said(), [['first', 'one', 'done']])
  }
  talk.ask('first')
  await idle()
  talk.ask('second')
  await stop()
  assert.equal(now().unanswered, 'second')
  talk.edit(1, 'third')
  await stop()
  assert.equal(now().unanswered, 'third')
  // Nobody has to type again what is still there, with the answer it had.
  talk.retry()
  await stop()
  assert.equal(now().unanswered, null)
  assert.deepEqual(back, ['second', 'third'])
  leave()
})

test('a question that failed stays with the reason, until another is asked', async () => {
  const { talk, now, said, back, idle, leave } = start(['one', new WriterError('busy'), 'two'])
  talk.ask('first')
  await idle()
  talk.ask('second')
  await idle()
  assert.deepEqual(said(), [
    ['first', 'one', 'done'],
    ['second', '', 'busy'],
  ])
  assert.equal(now().notice, 'busy')
  talk.ask('second')
  await idle()
  assert.deepEqual(said(), [
    ['first', 'one', 'done'],
    ['second', 'two', 'done'],
  ])
  assert.deepEqual(back, [], 'it is not typed again as well')
  leave()
})

test('a second try takes the place of the first, unless it fails', async () => {
  const { talk, now, said, back, idle, leave } = start(['one', 'two', 'better', new WriterError('busy'), 'other'])
  talk.ask('first')
  await idle()
  talk.ask('second')
  await idle()
  talk.retry()
  await idle()
  assert.deepEqual(said()[1], ['second', 'better', 'done'])
  const kept = now().messages[1].surface
  talk.retry()
  await idle()
  assert.deepEqual(said()[1], ['second', 'better', 'done'])
  assert.equal(now().messages[1].surface, kept)
  assert.equal(now().notice, 'busy')
  talk.edit(1, 'something else')
  await idle()
  assert.deepEqual(said(), [['something else', 'other', 'done']])
  talk.undo()
  assert.deepEqual(said(), [])
  assert.deepEqual(back, [])
  leave()
})

test('a second try that says the same is another answer, and starts afresh', async () => {
  const { talk, now, idle, leave } = start(['one', 'one'])
  talk.ask('first')
  await idle()
  const { surface } = now().messages[0]
  talk.retry()
  await idle()
  assert.equal(now().messages.length, 1)
  assert.notEqual(now().messages[0].surface, surface)
  leave()
})

test('when an answer breaks off, only half of a new one stays. What it was to replace is there again', async () => {
  const { talk, now, said, back, idle, leave } = start(['one', 'two', half, half, half])
  talk.ask('first')
  await idle()
  talk.ask('second')
  await idle()
  const before = [
    ['first', 'one', 'done'],
    ['second', 'two', 'done'],
  ]
  const surfaces = now().messages.map((m) => m.surface)
  talk.retry()
  await idle()
  assert.deepEqual(said(), before)
  assert.equal(now().notice, 'busy')
  talk.edit(1, 'something else')
  await idle()
  assert.deepEqual(said(), [...before, ['something else', '', 'busy']])
  // Not drawn again: what was set in them is still set.
  assert.deepEqual(
    now().messages.map((m) => surfaces.indexOf(m.surface)),
    [0, 1, -1],
  )
  talk.ask('third')
  await idle()
  assert.deepEqual(said(), [...before, ['third', 'Half an answer', 'done']])
  assert.equal(now().notice, 'busy')
  assert.deepEqual(back, [])
  leave()
})

test('when a repair breaks off, the answer is there again as it was', async () => {
  const first = 'All of it.\n\n<Stat label="a" value={amuont} />\n'
  const { now, said, talk, idle, leave } = start([first, half], { repair: true })
  talk.ask('How much?')
  await idle()
  assert.equal(now().notice, 'busy')
  assert.equal(now().messages[0].source, first)
  assert.match(said()[0][1]!, /^All of it\./)
  leave()
})

test('without a model, a question goes back where it was typed', () => {
  const { talk, now, leave } = start([], { write: undefined })
  talk.ask('anybody there?')
  assert.equal(now().unanswered, 'anybody there?')
  assert.match(now().notice!, /No model/)
  assert.deepEqual(now().messages, [])
  leave()
})

test('on a screen there is one surface for everything', async () => {
  const { talk, now, idle, leave } = start(
    [
      '## First',
      '<<<<<<< SEARCH\n## First\n=======\n## Second\n>>>>>>> REPLACE\n',
      '<<<<<<< SEARCH\nnowhere\n=======\nx\n>>>>>>> REPLACE\n',
    ],
    { mode: 'screen' },
  )
  const { surface } = now()
  talk.ask('one')
  await idle()
  assert.equal(surface!.store.text(), 'First')
  talk.ask('two')
  await idle()
  assert.equal(now().surface, surface)
  assert.equal(surface!.store.text(), 'Second')
  assert.deepEqual(
    now().steps.map((s) => s.source),
    ['## First', '## Second'],
  )
  talk.ask('three')
  await idle()
  assert.match(now().notice!, /did not fit/)
  leave()
})

test('what is thought before an answer can be read along, and stays with the message', async () => {
  let goOn!: () => void
  const read = new Promise<void>((r) => (goOn = r))
  const words = 'I should say yes, and why. '.match(/\S+\s/g)!
  const thinking = async function* () {
    for (const thought of words) yield { thought }
    await read
    yield { thought: 'Done.' }
    yield '**Yes**'
  }
  const { talk, now, said, idle, leave } = start([thinking, 'no'], { thoughts: true })
  const heard: string[] = []
  talk.subscribe(() => {
    const { thoughts } = now().messages.at(-1)!
    if (thoughts !== heard.at(-1)) heard.push(thoughts)
  })
  talk.ask('Really?')
  await until(() => now().messages[0].thoughts === words.join(''))
  assert.equal(now().phase, 'thinking')
  assert.equal(now().answer!.thoughts, words.join(''))
  assert.deepEqual(heard, ['', words[0], words.join('')], 'the first word at once, and then now and then')
  goOn()
  await idle()
  const [first] = now().messages
  assert.equal(first.thoughts, `${words.join('')}Done.`, 'all of it, however soon the answer comes')
  assert.deepEqual(said(), [['Really?', 'Yes', 'done']])
  assert.ok(first.firstAt! >= first.startedAt!)
  talk.ask('And this?')
  await idle()
  assert.deepEqual(
    now().messages.map((m) => m.thoughts),
    [first.thoughts, ''],
  )
  leave()
})

test('leaving in the middle of a thought leaves nothing behind', async () => {
  const thinking = async function* (signal: AbortSignal) {
    yield { thought: 'one ' }
    yield { thought: 'two' }
    yield* silent(signal)
  }
  const { talk, conversation, now, leave } = start([thinking], { thoughts: true })
  talk.ask('Really?')
  await until(() => now().messages[0].thoughts === 'one ')
  leave()
  await new Promise((r) => setTimeout(r, 120))
  assert.deepEqual([now().answer, now().messages], [null, []])
  conversation.stop()
})

test('while there is nothing to see of an answer, it is known what data it reads', async () => {
  let goOn!: () => void
  const looked = new Promise<void>((r) => (goOn = r))
  const answer = async function* () {
    yield `<script>
const here = useData('Orders', { shop: 'a' })
const there = useData('Orders', { shop: 'b' })
const shops = useData('Shops')
const rows = [...here, ...there, ...shops]
`
    await looked
    yield '</script>\n\n<Image find="a cup" />\n\n{rows.length} rows\n'
    await until(() => now().answer!.drawnAt)
  }
  const { talk, now, said, idle, leave } = start([answer], { catalog: WITH_DATA })
  talk.ask('How many?')
  await until(() => now().answer?.reads.length === 2)
  assert.deepEqual(said(), [['How many?', '', 'live']])
  assert.equal(now().phase, 'writing')
  assert.equal(now().answer!.drawnAt, undefined)
  goOn()
  await idle()
  assert.equal(said()[0][1], '0 rows')
  // Each once, by the name people know if there is one. What a component looks up is no data.
  assert.deepEqual(now().answer!.reads, ['Orders by day', 'Shops'])
  assert.deepEqual(now().messages[0].reads, ['Orders by day', 'Shops'])
  leave()
})

test('what moves in the last picture is not taken for the next one', async () => {
  let goOn!: () => void
  const pressed = new Promise<void>((r) => (goOn = r))
  const answers: Answer[] = [
    `<script>
const [size, setSize] = useState(1)
</script>

<svg viewBox="0 0 9 9">
  <circle r={size} onClick={() => setSize(size + 1)} />
</svg>
`,
    async function* () {
      await pressed
      yield '## Next\n'
      await until(() => now().answer!.drawnAt)
    },
  ]
  const { talk, now, idle, leave } = start(answers, { mode: 'screen' })
  talk.ask('one')
  await idle()
  const surface = now().surface!
  const circle = () => {
    const [svg] = surface.store.get('root')!.kids
    return surface.store.get(surface.store.get(svg)!.kids[0])!.props
  }
  talk.ask('two')
  surface.handler((circle().onClick as { $h: string }).$h)({})
  await until(() => circle().r === 2)
  assert.equal(now().phase, 'thinking')
  assert.equal(now().answer!.drawnAt, undefined)
  assert.equal(talk.updates, 0)
  goOn()
  await idle()
  assert.equal(surface.store.text(), 'Next')
  leave()
})

test('an answer that only takes something away is drawn as well', async () => {
  const answers: Answer[] = [
    'One\n\nTwo\n',
    async function* () {
      yield '<<<<<<< SEARCH\nTwo\n=======\n>>>>>>> REPLACE\n'
      await until(() => now().answer!.drawnAt)
    },
  ]
  const { talk, now, idle, leave } = start(answers, { mode: 'screen' })
  talk.ask('one')
  await idle()
  talk.ask('two')
  await idle()
  assert.equal(now().surface!.store.text(), 'One')
  assert.ok(now().answer!.drawnAt)
  leave()
})

test('how long an answer took and what it read does not change when it is taken back', async () => {
  const answers = [
    "{useData('Shops').length} shops\n",
    "<<<<<<< SEARCH\n shops\n=======\n shops and {useData('Orders').length} orders\n>>>>>>> REPLACE\n",
  ]
  const { talk, now, idle, leave } = start(answers, { mode: 'screen', catalog: WITH_DATA })
  talk.ask('first')
  await idle()
  talk.ask('second')
  await idle()
  const { answer } = now()
  assert.ok(answer!.endedAt! >= answer!.startedAt)
  assert.deepEqual(answer!.reads, ['Orders by day'], 'and not the shops, which were there')
  talk.undo()
  assert.equal(now().steps.length, 1)
  assert.deepEqual(now().answer, answer)
  leave()
})

test('what stands in the wrong place between two changes is not held against the answer', async () => {
  const change = (a: string, b: string) => `<<<<<<< SEARCH\n${a}\n=======\n${b}\n>>>>>>> REPLACE\n`
  const answers: Answer[] = [
    '<Tabs>\n  <Tab title="A">one</Tab>\n</Tabs>\n',
    async function* () {
      yield change('<Tabs>', '<Row>')
      await until(() => first() === 'Row')
      yield change('  <Tab title="A">one</Tab>\n</Tabs>', '  one\n</Row>')
    },
    'a repair that nobody should ask for',
  ]
  const { talk, now, idle, leave } = start(answers, { mode: 'screen', repair: true })
  const first = () => {
    const { store } = now().surface!
    return store.get(store.get('root')!.kids[0])?.type
  }
  talk.ask('one')
  await idle()
  assert.equal(first(), 'Tabs')
  talk.ask('no tabs please')
  await idle()
  assert.equal(now().steps.at(-1)!.source, '<Row>\n  one\n</Row>\n')
  assert.equal(answers.length, 1)
  leave()
})

test('what is wrong with half an answer is not held against the next one', async () => {
  for (const mode of ['screen', 'chat'] as const) {
    const answers: Answer[] = [
      async function* (signal) {
        yield '## Half\n\n<script>\nconst a = nothing.he' // only a mistake once it is known that nothing follows
        yield* silent(signal)
      },
      async function* () {
        await new Promise((r) => setTimeout(r, 30)) // by now the half has been drawn
        yield '## Fine\n'
      },
      'a repair that nobody should ask for',
    ]
    const { talk, now, idle, leave } = start(answers, { mode, repair: true })
    talk.ask('one')
    await until(() => talk.program.length)
    talk.ask('two')
    await idle()
    assert.equal(now().steps.at(-1)!.source, '## Fine\n', mode)
    assert.equal(answers.length, 1, mode)
    leave()
  }
})

test('nothing is reported about an answer from long ago', async () => {
  const reported: string[] = []
  const { conversation, talk, now, idle, leave } = start(['## Fine\n'])
  conversation.problems = (list) => void reported.push(...list)
  conversation.restore([{ ask: 'one', source: '## Old\n\n{nothing.here}\n', by: 'model' }])
  await until(() => now().messages[0]?.surface.store.text())
  await new Promise((r) => setTimeout(r, 10))
  talk.ask('two')
  await idle()
  assert.deepEqual(reported, [])
  leave()
})

test('what can be wrong for a moment while an answer is written is not reported', async () => {
  const reported: string[] = []
  const wrong = `<Tabs><Row>one</Row></Tabs>

<Columns data={[{ of: 'River', n: 1 }, { of: 'River', n: 2 }]} x="of" y="n" />

<Columns data={[{ of: 'River' }]} x="of" y="n" />

<Columns data={[{ of: 'River', n: -1 }]} x="of" y="n" />
`
  const { conversation, talk, idle, leave } = start([wrong, `${wrong}\n{nothing.here}\n`])
  conversation.problems = (list) => void reported.push(...list)
  talk.ask('one')
  await idle()
  assert.deepEqual(reported, [])
  talk.ask('two')
  await idle()
  assert.deepEqual(reported, ['expression: "nothing" is not defined'])
  leave()
})

test('a surface can be handed the text itself, as it grows', async () => {
  const asked: unknown[] = []
  const surface = new Surface({
    catalog: CATALOG,
    query: async (source, params) => (asked.push([source, params]), [{ url: 'https://pics.example/1.jpg' }]),
  })
  const doc = '## Pandas\n\n<Image find="red panda" />\n\n{3 * 14}\n'
  for (let i = 0; i < doc.length; i += 5) surface.write(doc.slice(0, i), false)
  surface.write(doc)
  surface.write(doc) // the same again changes nothing
  await until(() => surface.store.text().includes('42'))
  assert.equal(surface.store.text(), 'Pandas42')
  assert.deepEqual(asked, [['$pictures', { find: 'red panda' }]])
  const found = await surface.lookup('$pictures', 'red panda')
  assert.deepEqual(found, { value: [{ url: 'https://pics.example/1.jpg' }] })
  assert.equal(asked.length, 1, 'looked up once')
  // Another text takes the place of the first.
  surface.write('Something else')
  await until(() => surface.store.text() === 'Something else')
  surface.close()
})

test('what somebody else looks up is waited for instead of looked up again', async () => {
  const surface = new Surface({ catalog: CATALOG, query: () => assert.fail('not needed') })
  surface.expect('$pictures', { find: 'sea' })
  const found = surface.lookup('$pictures', 'sea')
  surface.provide('$pictures', { find: 'sea' }, { error: 'offline' })
  assert.deepEqual(await found, { error: 'offline' })
  surface.close()
})
