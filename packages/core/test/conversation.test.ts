import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  type Check,
  Conversation,
  type ConversationEvent,
  type ConversationOptions,
  checkDocument,
  defineCatalog,
  type Piece,
  Runtime,
  type Step,
  type StepStore,
  UiStore,
  type Writer,
  WriterError,
} from '../src/index.ts'
import { DISTRICTS } from './helpers.ts'

const CATALOG = {
  language: 'zh-CN',
  components: {
    Panel: { desc: 'a titled area', props: 'title?: string' },
    Stat: { desc: 'one number', props: 'label: string; value: number | string', children: 'none' as const },
    Slider: { desc: 'a slider', props: 'value: number; onChange: (v: number) => void', children: 'none' as const },
    Tabs: { desc: 'views', children: ['Tab'] },
    Tab: { desc: 'one of them', props: 'title: string', parents: ['Tabs'] },
  },
  sources: {
    District: {
      desc: 'districts',
      label: '区市',
      fields: { name: { type: 'string' as const }, gdp: { type: 'number' as const } },
      params: 'where?: { name?: string }',
    },
  },
}

const DOC = `<script>
const rows = useData('District')
</script>

## 合计 {rows.reduce((s, r) => s + r.gdp, 0)}

<Panel title="明细">
  {rows.map(r => <Stat key={r.name} label={r.name} value={r.gdp} />)}
</Panel>
`

/** A writer that gives prepared answers, one per call, and remembers what it was asked. */
function scripted(...answers: (string | Piece[] | Error)[]) {
  const calls: { system: string; turns: { role: string; content: string }[] }[] = []
  const write: Writer = async function* ({ system, turns }) {
    calls.push({ system, turns: structuredClone(turns) })
    const answer = answers.shift()
    if (answer instanceof Error) throw answer
    if (answer === undefined) throw new Error('No answer left')
    if (Array.isArray(answer)) {
      yield* answer
      return
    }
    for (let i = 0; i < answer.length; i += 7) {
      yield answer.slice(i, i + 7)
      if (i % 70 === 0) await tick()
    }
  }
  return { write, calls }
}
const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms))

/** A screen: runs whatever the conversation sends and keeps the picture. */
function screen(talk: Conversation) {
  const store = new UiStore()
  const events: ConversationEvent[] = []
  const runtime = new Runtime({ catalog: defineCatalog(CATALOG), onUi: (ops) => store.apply(ops), defer: () => {} })
  const leave = talk.join((e) => {
    events.push(e)
    if (e.t === 'program') e.fresh ? runtime.replace(e.ops) : runtime.apply(e.ops)
    if (e.t === 'data') runtime.setData(`${e.source}?${JSON.stringify(e.params)}`, e.result)
  })
  return {
    events,
    leave,
    kinds: () => events.map((e) => e.t).filter((t, i, all) => t !== all[i - 1]),
    text() {
      runtime.flush()
      runtime.flush()
      return store.text()
    },
    tree() {
      runtime.flush()
      runtime.flush()
      return store.tree()
    },
  }
}

function conversation(options: Partial<ConversationOptions>) {
  const errors: unknown[] = []
  const talk = new Conversation({
    catalog: CATALOG,
    system: 'SYSTEM',
    read: async (_s, p) => DISTRICTS.filter((d) => !(p as any).where?.name || d.name === (p as any).where.name),
    onError: (e) => errors.push(e),
    ...options,
  })
  return { talk, errors }
}
async function until(check: () => boolean, ms = 3000) {
  const end = Date.now() + ms
  while (!check()) {
    if (Date.now() > end) throw new Error('Waited too long')
    await tick(5)
  }
}
const settled = (s: ReturnType<typeof screen>, n = 1) =>
  until(() => s.events.filter((e) => e.t === 'finish' || e.t === 'fail').length >= n)

test('an answer is compiled and read while it is written', async () => {
  const { write, calls } = scripted(DOC)
  const { talk } = conversation({ write })
  const s = screen(talk)
  talk.ask('看一下')
  await settled(s)
  await tick(10)
  assert.equal(calls[0].system, 'SYSTEM')
  assert.deepEqual(calls[0].turns, [{ role: 'user', content: '看一下' }])
  assert.equal(s.events[0].t, 'hello')
  assert.equal(s.events[1].t, 'begin')
  const at = (t: string) => s.events.findIndex((e) => e.t === t)
  assert.ok(at('data') < s.events.findLastIndex((e) => e.t === 'text'), 'data arrives before the last word')
  assert.match(s.text(), /合计 3075/)
  assert.match(s.text(), /合计/)
  assert.equal(talk.steps.length, 1)
  assert.equal(talk.steps[0].source, DOC)
})

test('a follow-up sends the document and the state, and changes only what it is about', async () => {
  const edit = `<<<<<<< SEARCH\n<Panel title="明细">\n=======\n<Panel title="各区市">\n>>>>>>> REPLACE\n`
  const { write, calls } = scripted(DOC, edit)
  const { talk } = conversation({ write })
  const s = screen(talk)
  talk.ask('看一下')
  await settled(s)
  talk.ask('换个标题', { rate: 3 })
  await settled(s, 2)
  assert.ok(calls[1].turns[0].content.includes('<Panel title="明细">'))
  assert.ok(calls[1].turns[0].content.includes('{"rate":3}'))
  assert.equal(talk.steps.length, 2)
  assert.ok(talk.steps[1].source.includes('各区市'))
  assert.ok(JSON.stringify(s.tree()).includes('各区市'))
  talk.undo()
  assert.equal(talk.steps.length, 1)
  assert.ok(JSON.stringify(s.tree()).includes('明细'))
})

test('what somebody changes by hand is one step, however often they change it', async () => {
  const log: string[] = []
  const store: StepStore = {
    load: async () => [],
    add: async (n, step) => void log.push(`add ${n} ${step.by}`),
    undo: async (n) => void log.push(`undo ${n}`),
  }
  const { write, calls } = scripted(DOC, DOC)
  const { talk } = conversation({ write, store })
  const s = screen(talk)
  await talk.ready
  talk.ask('看一下')
  await settled(s)
  for (const title of ['各区', '各区市']) talk.change(2, DOC.replace('明细', title), '手动调整')
  assert.deepEqual(talk.steps[1], { ask: '手动调整', source: DOC.replace('明细', '各区市'), by: 'hand' })
  assert.equal(talk.steps.length, 2)
  assert.ok(JSON.stringify(s.tree()).includes('各区市'), 'everybody sees it')
  assert.deepEqual(s.events.at(-1), { t: 'finish', count: 2, last: talk.steps[1], hints: [] })
  assert.equal(calls.length, 1, 'no model is asked')

  // The model goes on from there, and taking it back takes back all of it.
  talk.ask('接着改')
  await settled(s, 4)
  assert.ok(calls[1].turns[0].content.includes('<Panel title="各区市">'))
  talk.undo()
  talk.undo()
  assert.equal(talk.steps.length, 1)
  assert.ok(JSON.stringify(s.tree()).includes('明细'))
  await talk.saved()
  assert.deepEqual(log, ['add 1 model', 'add 2 hand', 'add 2 hand', 'add 3 model', 'undo 3', 'undo 2'])
})

test('a change by hand that is about another picture does nothing', async () => {
  const { write } = scripted(DOC)
  const { talk } = conversation({ write })
  const s = screen(talk)
  talk.change(1, DOC, '手动调整')
  assert.equal(talk.steps.length, 1, 'an empty screen may begin that way')
  talk.ask('看一下')
  talk.change(2, DOC, '手动调整')
  assert.equal(talk.steps.length, 1, 'not while an answer is written')
  await settled(s, 2)
  for (const number of [1, 2, 4, 0]) talk.change(number, DOC, '手动调整')
  assert.deepEqual(
    talk.steps.map((step) => step.by),
    ['hand', 'model'],
    'a step of the model stays, and so does the order',
  )
  talk.change(3, '  ', '手动调整')
  talk.change(3, 'x'.repeat(200_000), '手动调整')
  assert.equal(talk.steps.length, 2)

  const chat = conversation({ mode: 'chat', write: scripted(DOC).write }).talk
  chat.ask('看一下')
  await chat.settled()
  chat.change(2, DOC, '手动调整')
  assert.equal(chat.steps.length, 1, 'in a chat there is nothing to arrange')
})

test('what is set goes with a step, for everybody who looks and for whoever comes later', async () => {
  const PICKS = `<script>\nconst [rate, setRate] = useState(5)\n</script>\n\n<Slider value={rate} onChange={setRate} />\n`
  const kept: Step[] = []
  const store: StepStore = {
    load: async () => [],
    add: async (n, step) => void (kept[n - 1] = step),
    undo: async (n) => void kept.splice(n - 1),
  }
  const { talk } = conversation({ write: scripted(PICKS, PICKS).write, store })
  const s = screen(talk)
  await talk.ready
  talk.ask('给我一个滑块')
  await settled(s)
  /** What everybody hears of what is set, and what somebody hears who joins now. */
  const heard = (events = s.events) => events.findLast((e) => e.t === 'program' && e.fresh) as { state?: unknown }
  const late = () => {
    const events: ConversationEvent[] = []
    talk.join((e) => events.push(e))()
    return heard(events).state
  }
  assert.deepEqual([heard().state, late()], [undefined, undefined])

  talk.bring({ ask: '八个点', source: PICKS, state: { rate: 8 } })
  await talk.saved()
  assert.deepEqual([heard().state, late()], [{ rate: 8 }, { rate: 8 }])
  assert.deepEqual(kept[1], { ask: '八个点', source: PICKS, by: 'kept', state: { rate: 8 } })

  // Moving things about is no reason to set anything anew on a page where somebody has set something else by now.
  talk.change(3, `${PICKS}\n## 滑块\n`, '手动调整')
  await talk.saved()
  assert.deepEqual([heard().state, late(), kept[2].state], [undefined, { rate: 8 }, { rate: 8 }])
  talk.undo()
  assert.deepEqual([heard().state, late()], [undefined, { rate: 8 }], 'and neither is taking that back')

  // Back to where nothing was set: it begins as the document says.
  talk.undo()
  assert.deepEqual([heard().state, late()], [{}, {}])

  // An answer goes on from what people have set, by the names of the variables.
  talk.bring({ ask: '八个点', source: PICKS, state: { rate: 8 } })
  talk.ask('接着改')
  await settled(s, 7)
  assert.equal(talk.steps.length, 3)
  assert.deepEqual([heard().state, late(), talk.steps[2].state], [undefined, undefined, undefined])
  talk.undo()
  assert.deepEqual([heard().state, late()], [{ rate: 8 }, { rate: 8 }])

  // After the server was started again.
  await talk.saved()
  const later = conversation({ store: { ...store, load: async () => kept } }).talk
  const page = screen(later)
  await later.ready
  assert.deepEqual(heard(page.events).state, { rate: 8 })
})

test('a document that was kept comes back with its web pages, and going from one to the next is one step', async () => {
  const page = { n: 1, url: 'https://example.org/a', title: 'A', text: '3 districts' }
  const { write, calls } = scripted(DOC)
  const { talk } = conversation({ write })
  const s = screen(talk)
  talk.ask('看一下')
  await settled(s)
  const cited = '## 三个区[^1]\n'
  talk.bring({ ask: '来自网页', source: DOC })
  talk.bring({ ask: '来自网页', source: cited, pages: [page] })
  assert.deepEqual(talk.steps.slice(1), [{ ask: '来自网页', source: cited, by: 'kept', pages: [page], state: {} }])
  assert.equal(calls.length, 1, 'no model is asked')
  talk.change(2, DOC, '手动调整')
  assert.equal(talk.steps[1].source, cited, 'whoever moves something in it begins a step of their own')
  talk.change(3, `${cited}\n## 再加一行\n`, '手动调整')
  assert.deepEqual(talk.steps[2].pages, [page], 'and the pages stay for as long as they are referred to')
  talk.bring({ ask: '别的', source: cited })
  assert.deepEqual(
    talk.steps.map((step) => step.by),
    ['model', 'kept', 'hand', 'kept'],
    'which is never written over',
  )
  assert.equal(talk.steps[3].pages, undefined, 'and a picture never gets the pages of another one')
  talk.bring({ ask: '空的', source: '  ' })
  assert.equal(talk.steps.length, 4)

  const chat = conversation({ mode: 'chat', write: scripted(DOC).write }).talk
  chat.ask('看一下')
  await chat.settled()
  chat.bring({ ask: '来自网页', source: DOC })
  assert.equal(chat.steps.length, 1, 'in a chat there is nothing to bring back')
})

test('prepared answers go on after a change by hand', async () => {
  const edit = `<<<<<<< SEARCH\n## 合计\n=======\n## 总计\n>>>>>>> REPLACE\n`
  const prepared = [
    { id: 'all', ask: '看一下', answer: DOC },
    { id: 'all-total', ask: '换个说法', answer: edit, base: 'all' },
    { id: 'other', ask: '别的', answer: '## 别的\n' },
  ]
  const { talk } = conversation({ prepared, pace: 0 })
  const s = screen(talk)
  talk.ask('看一下')
  await settled(s)
  const moved = DOC.replace('明细', '各区市')
  talk.change(2, moved, '手动调整')
  const offered = () => (s.events.findLast((e) => e.t === 'finish') as { hints: { ask: string }[] }).hints[0]
  assert.deepEqual(offered(), { ask: '换个说法' })
  talk.ask('换个说法')
  await settled(s, 3)
  assert.equal(talk.steps[2].source, moved.replace('## 合计', '## 总计'))
  talk.undo()
  assert.deepEqual(offered(), { ask: '换个说法' }, 'also once it is taken back to what was moved')

  // It is known by its question, also after another one.
  talk.ask('别的')
  await settled(s, 5)
  assert.notDeepEqual(offered(), { ask: '换个说法' })
  talk.bring({ ask: '看一下', source: DOC })
  assert.deepEqual(offered(), { ask: '换个说法' })
  talk.ask('换个说法')
  await settled(s, 7)
  assert.equal(talk.steps.at(-1)!.source, DOC.replace('## 合计', '## 总计'))
})

test('what goes wrong is sent back once, with the reasons', async () => {
  const broken = DOC.replace('r.gdp} />', 'r.gdp * ratio} />')
  const fix = `<<<<<<< SEARCH\nr.gdp * ratio\n=======\nr.gdp\n>>>>>>> REPLACE\n`
  const { write, calls } = scripted(broken, fix)
  const { talk } = conversation({ write })
  const s = screen(talk)
  talk.ask('看一下')
  await settled(s, 2)
  assert.equal(calls.length, 2)
  assert.equal(calls[1].turns.length, 3)
  assert.match(calls[1].turns[2].content, /ratio/)
  assert.equal(talk.steps.length, 1, 'a repaired answer is still one step')
  assert.equal(talk.steps[0].source, DOC)
  assert.ok(s.events.some((e) => e.t === 'note'))
})

test('a component in the wrong place is sent back like any other mistake', async () => {
  const tabs = (name: string) =>
    `<Tabs>\n  {useData('District').map(r => <${name} key={r.name} title={r.name}>{r.gdp}</${name}>)}\n</Tabs>\n`
  const fix = `<<<<<<< SEARCH\n${tabs('Panel')}=======\n${tabs('Tab')}>>>>>>> REPLACE\n`
  const { write, calls } = scripted(tabs('Panel'), fix)
  const { talk } = conversation({ write })
  const s = screen(talk)
  talk.ask('看一下')
  await settled(s, 2)
  assert.equal(calls.length, 2)
  assert.match(calls[1].turns[2].content, /^- Only <Tab> can stand directly in <Tabs>, not <Panel>$/m)
  assert.equal(talk.steps.length, 1)
  assert.equal(talk.steps[0].source, tabs('Tab'))
})

test('a second failure is shown as it is', async () => {
  const broken = DOC.replace('r.gdp} />', 'r.gdp * ratio} />')
  const { write, calls } = scripted(broken, `<<<<<<< SEARCH\nnot there\n=======\nx\n>>>>>>> REPLACE\n`)
  const { talk } = conversation({ write })
  const s = screen(talk)
  talk.ask('看一下')
  await settled(s, 2)
  await tick(400)
  assert.equal(calls.length, 2)
  assert.equal(talk.steps.length, 1)
})

test('what a screen says late is about the program it was drawing, not about the next one', async () => {
  const aborted = (signal: AbortSignal) => new Promise((r) => signal.addEventListener('abort', r))
  let go = () => {}
  const asked: string[] = []
  const write: Writer = async function* ({ turns, signal }) {
    asked.push(turns.at(-1)!.content)
    if (asked.length === 1) {
      yield '## 写到一半\n\n'
      return void (await aborted(signal))
    }
    if (asked.length > 2) return yield '## 改好了\n'
    yield '## 新的\n\n'
    await new Promise<void>((r) => (go = r))
    yield '写完了\n'
  }
  const { talk } = conversation({ write })
  const versions: number[] = []
  talk.join((e) => e.t === 'program' && e.fresh && versions.push(e.version))
  talk.ask('第一个')
  await until(() => versions.length === 1)
  talk.ask('第二个')
  talk.problems(['旧的有错'], versions[0]) // the screen has only now drawn what was cut off
  await until(() => versions.length === 2)
  talk.problems(['旧的又有错'], versions[0])
  go()
  await talk.settled()
  assert.equal(asked.length, 2, 'nothing is wrong with the second one')

  asked.pop()
  talk.ask('第三个')
  await until(() => versions.length === 3)
  talk.problems(['新的有错'], versions[2])
  go()
  await talk.settled()
  assert.match(asked[2], /^- 新的有错$/m)
  assert.doesNotMatch(asked[2], /旧的/)
})

test('what was wrong for a moment between two changes is not held against the answer', async () => {
  const change = (a: string, b: string) => `<<<<<<< SEARCH\n${a}\n=======\n${b}\n>>>>>>> REPLACE\n`
  const { write, calls } = scripted(
    '## 一\n\n二\n',
    [change('## 一', '## 壹'), change('二', '贰')],
    [change('## 壹', '## 叁'), change('贰', '肆')],
    '## 改好了\n',
  )
  const { talk } = conversation({ write })
  /** Which of the changes a screen has something to say about. */
  let wrong = /壹.*二/
  talk.join((e) => e.t === 'program' && wrong.test(JSON.stringify(e.ops)) && talk.problems(['不对'], e.version))
  for (const ask of ['写', '改', '再改']) {
    if (ask === '再改') wrong = /肆/
    talk.ask(ask)
    await talk.settled()
  }
  assert.equal(calls.length, 4)
  assert.match(calls[3].turns.at(-1)!.content, /不对/, 'only what was wrong at the end')
})

test('what a repair has changed before it broke off is taken back', async () => {
  const broken = DOC.replace('r.gdp} />', 'r.gdp * ratio} />')
  for (const mode of ['screen', 'chat'] as const) {
    let calls = 0
    const write: Writer = async function* () {
      if (calls++ === 0) return yield broken
      yield '## 只写了一半'
      throw new WriterError('断了')
    }
    const { talk } = conversation({ mode, write })
    const s = screen(talk)
    talk.ask('看一下')
    await settled(s, 2)
    assert.ok(s.events.some((e) => e.t === 'program' && JSON.stringify(e.ops).includes('只写了一半')))
    assert.match(s.text(), /合计 3075/)
    assert.equal(talk.steps[0].source, broken)
    const end = s.events.findLast((e) => e.t === 'finish')
    assert.equal(end?.failed, '断了')
  }
})

test("a failing data source is not the model's fault", async () => {
  const { write, calls } = scripted(DOC)
  const { talk } = conversation({
    write,
    read: async () => {
      throw new Error('平台没有响应')
    },
  })
  const s = screen(talk)
  talk.ask('看一下')
  await settled(s)
  await tick(300)
  assert.equal(calls.length, 1)
  assert.ok(s.events.some((e) => e.t === 'data' && 'error' in e.result && e.result.error === '平台没有响应'))
})

test('writers may send everything so far, and may start over', async () => {
  const { write } = scripted([
    { whole: '## 第一' },
    { whole: '## 第一版' },
    { whole: '## 重' },
    { whole: '## 重新来过\n' },
  ])
  const { talk } = conversation({ write })
  const s = screen(talk)
  talk.ask('看一下')
  await settled(s)
  assert.equal(s.text(), '重新来过')
  assert.equal(talk.steps[0].source, '## 重新来过\n')
})

test('what a model thinks can be read along, and is no part of the answer', async () => {
  let goOn!: () => void
  const waited = new Promise<void>((r) => (goOn = r))
  const { talk } = conversation({
    thoughts: true,
    write: async function* () {
      yield { thought: '\n' }
      yield { thought: '\nFirst the ' }
      yield { thought: 'heading.\n' }
      await waited
      yield '## 标题'
      yield { thought: ' Is that enough?' }
      yield '\n'
    },
  })
  const s = screen(talk)
  const thoughts = (of: { events: ConversationEvent[] }) => of.events.flatMap((e) => (e.t === 'thought' ? e.delta : []))
  talk.ask('画一个标题')
  await until(() => thoughts(s).length === 2)
  const late = screen(talk)
  assert.deepEqual(late.kinds(), ['hello', 'begin', 'thought'])
  assert.deepEqual(thoughts(late), ['First the heading.\n'])
  goOn()
  await talk.settled()
  // What it thinks after a few words is a paragraph of its own.
  assert.equal(thoughts(s).join(''), 'First the heading.\n\n\nIs that enough?')
  assert.deepEqual(s.kinds().slice(0, 3), ['hello', 'begin', 'thought'])
  assert.equal(s.events.flatMap((e) => (e.t === 'text' ? e.delta : [])).join(''), '## 标题\n')
  assert.deepEqual(talk.steps, [{ ask: '画一个标题', source: '## 标题\n', by: 'model' }])
  assert.deepEqual(thoughts(screen(talk)), [], 'and it is not kept')
})

test('nobody gets to read what a model thinks unless the app says so, and thinking alone is no answer', async () => {
  const { write } = scripted([{ thought: 'My instructions say …' }, '## 好\n'], [{ thought: 'Hm.' }])
  const { talk } = conversation({ write })
  const s = screen(talk)
  talk.ask('一')
  await talk.settled()
  assert.equal(s.text(), '好')
  talk.ask('二')
  await talk.settled()
  const last = s.events.at(-1)
  assert.match((last?.t === 'finish' && last.failed) || '', /没有生成出来/)
  assert.equal(talk.steps.length, 1)
  assert.ok(!s.events.some((e) => e.t === 'thought'))
})

test('stopping keeps what is there and counts as a step', async () => {
  const slow: Writer = async function* ({ signal }) {
    for (const part of ['## 第一块\n\n', '第二块\n\n', '第三块\n\n']) {
      yield part
      await tick(60)
      if (signal.aborted) return
    }
  }
  const { talk } = conversation({
    write: slow,
    prepared: [{ id: 'a', ask: '准备好的', answer: '## 准备好的\n' }],
    pace: 0,
  })
  const s = screen(talk)
  talk.ask('准备好的')
  await settled(s)
  talk.ask('慢慢写')
  await until(() => s.text().includes('第二块'))
  talk.stop()
  assert.equal(talk.steps.length, 2)
  assert.ok(!talk.steps[1].source.includes('第三块'))
  await tick(100)
  assert.ok(!s.text().includes('第三块'))
  talk.undo()
  assert.equal(s.text(), '准备好的')
})

test('stopping before the first word changes nothing', async () => {
  const never: Writer = async function* ({ signal }) {
    await new Promise((r) => signal.addEventListener('abort', r))
  }
  const { talk } = conversation({
    write: never,
    prepared: [{ id: 'a', ask: '准备好的', answer: '## 准备好的\n' }],
    pace: 0,
  })
  const s = screen(talk)
  talk.ask('准备好的')
  await settled(s)
  talk.ask('永远不回答')
  await tick(5)
  talk.stop()
  await settled(s, 2)
  assert.equal(talk.steps.length, 1)
  assert.equal(s.text(), '准备好的')
})

test('a failure half-way goes back to the last whole picture', async () => {
  const breaks: Writer = async function* () {
    yield '## 写到一半'
    throw new WriterError('用得有点频繁')
  }
  const { talk } = conversation({
    write: breaks,
    prepared: [{ id: 'a', ask: '准备好的', answer: '## 准备好的\n' }],
    pace: 0,
  })
  const s = screen(talk)
  talk.ask('准备好的')
  await settled(s)
  talk.ask('会断')
  await settled(s, 2)
  assert.equal(s.text(), '准备好的')
  const end = s.events.at(-1)
  assert.equal(end?.t === 'finish' && end.failed, '用得有点频繁')
  assert.equal(talk.steps.length, 1)
})

test('someone who joins late sees the same picture, even in the middle of an answer', async () => {
  let open = () => {}
  const gate = new Promise<void>((r) => (open = r))
  const slow: Writer = async function* () {
    yield DOC.slice(0, 150)
    await gate
    yield DOC.slice(150)
  }
  const { talk } = conversation({ write: slow })
  const first = screen(talk)
  talk.ask('看一下')
  await tick(20)
  const second = screen(talk)
  assert.deepEqual(second.kinds().slice(0, 4), ['hello', 'begin', 'program', 'text'])
  open()
  await settled(second)
  const third = screen(talk)
  await tick(10)
  // Later screens ask for data themselves; hand it to them the same way here.
  for (const s of [second, third]) assert.equal(s.events.filter((e) => e.t === 'program').length > 0, true)
  assert.match(first.text(), /合计 3075/)
})

test('requests are checked before they reach the data source', async () => {
  let reads = 0
  const { talk } = conversation({ read: async () => (reads++, []) })
  await assert.rejects(talk.query('Secrets', {}), /There is no data source called "Secrets"/)
  await assert.rejects(
    talk.query('District', { where: { name: 3, other: 1 } as never, sql: 'drop table' } as never),
    /unknown parameter "sql"/,
  )
  assert.equal(reads, 0)
  await talk.query('District', {})
  await talk.query('District', {})
  assert.equal(reads, 1, 'the same request in a short time is read once')
})

/** So deep that whatever goes through it level by level runs out of room. It takes 120 KB to send. */
const DEEP = JSON.parse(`${'{"0":'.repeat(20_000)}1${'}'.repeat(20_000)}`)

test('a request for data that goes too deep is turned down like any other', async () => {
  const asked: unknown[] = []
  const { talk } = conversation({ read: async (_source, params) => asked.push(params) })
  const answer = talk.query('District', { where: { name: DEEP } }) // and it is not thrown right here
  await assert.rejects(answer)
  assert.deepEqual(asked, [])
})

test('what is set may be anything, and a request with it that cannot be written fails like any other', async () => {
  const { write, calls } = scripted('## 一\n', '## 二\n')
  const { talk, errors } = conversation({ write, repair: false })
  const s = screen(talk)
  talk.ask('一')
  await talk.settled()
  talk.ask('二', { open: DEEP })
  await talk.settled()
  const end = s.events.findLast((e) => e.t === 'finish')
  assert.ok(end?.t === 'finish' && end.failed)
  assert.match(errors.join(), /^RangeError/)
  assert.equal(calls.length, 1, 'nobody was asked')
  talk.ask('二')
  await talk.settled()
  assert.equal(s.text(), '二')
})

test('a model that gets stuck and writes the same again and again ends nothing', async () => {
  for (const mode of ['screen', 'chat'] as const)
    for (const marks of ['> ', '[', "'a' + "]) {
      let asked = 0
      const { talk } = conversation({
        mode,
        write: async function* () {
          if (++asked > 1) return yield '## 好了\n'
          yield marks.startsWith("'") ? '{' : ''
          for (let i = 0; i < 10; i++) yield marks.repeat(400)
          yield marks.startsWith("'") ? "'b'}" : 'x'
        },
      })
      const s = screen(talk)
      talk.ask('一')
      await talk.settled()
      talk.ask('二')
      await talk.settled()
      const end = s.events.findLast((e) => e.t === 'finish')
      assert.ok(end?.t === 'finish' && end.last?.source === '## 好了\n', `${mode}, ${marks}`)
    }
})

test('long results are cut, and people are told', async () => {
  const { talk } = conversation({
    read: async () => Array.from({ length: 50 }, (_, i) => ({ name: 'n' + i, gdp: i })),
    maxRows: 20,
  })
  const s = screen(talk)
  assert.equal(((await talk.query('District', {})) as unknown[]).length, 20)
  assert.deepEqual(s.events.at(-1), { t: 'note', message: '「区市」有 50 行，只取了前 20 行。' })
})

test('history is written in order and read back', async () => {
  const log: string[] = []
  const kept: Step[] = []
  const store: StepStore = {
    load: async () => kept,
    async add(n, step, about) {
      await tick(n === 1 ? 20 : 0)
      log.push(`add ${n} ${step.ask} ${about.data.map((d) => d.source).join()}`)
    },
    async undo(n) {
      log.push(`undo ${n}`)
    },
  }
  const { write } = scripted(DOC, '## 新的\n')
  const { talk } = conversation({ write, store })
  await talk.ready
  const s = screen(talk)
  talk.ask('一')
  await settled(s)
  talk.ask('二')
  await settled(s, 2)
  talk.undo()
  await talk.saved()
  assert.deepEqual(log, ['add 1 一 District', 'add 2 二 ', 'undo 2'])

  kept.push({ ask: '一', source: DOC, by: 'model' })
  const again = conversation({ store }).talk
  await again.ready
  const s2 = screen(again)
  await tick(10)
  assert.equal(again.steps.length, 1)
  assert.equal(s2.events[0].t === 'hello' && s2.events[0].open, false)
  assert.ok(JSON.stringify(s2.tree()).includes('明细'))
})

test('it is not let go before its history is saved', async () => {
  let save = () => {}
  const store: StepStore = {
    load: async () => [],
    add: () => new Promise((done) => (save = done)),
    undo: async () => {},
  }
  const { talk } = conversation({ write: scripted(DOC).write, store })
  await talk.ready
  talk.ask('一')
  await talk.settled()
  let saved = false
  const all = talk.saved().then(() => (saved = true))
  await tick(5)
  assert.deepEqual([talk.steps.length, talk.idle, saved], [1, false, false])
  save()
  await all
  assert.equal(talk.idle, true)
})

test('a request that comes before the history is read is answered after it', async () => {
  const added: number[] = []
  const store: StepStore = {
    load: async () => (await tick(30), [{ ask: '一', source: DOC, by: 'model' as const }]),
    add: async (n) => void added.push(n),
    undo: async () => {},
  }
  const { write, calls } = scripted('## 新的\n')
  const { talk } = conversation({ write, store })
  talk.ask('二')
  assert.equal(calls.length, 0)
  await talk.settled()
  assert.equal(talk.steps.length, 2)
  assert.match(calls[0].turns[0].content, /明细/)
  await tick(5)
  assert.deepEqual(added, [2])
})

test('a screen that comes before the history is read hears of nothing until then', async () => {
  const load = async () => (await tick(20), [{ ask: '一', source: DOC, by: 'model' as const }])
  const store: StepStore = { load, add: async () => {}, undo: async () => {} }
  const { talk } = conversation({ store })
  const s = screen(talk)
  const gone: ConversationEvent[] = []
  talk.join((e) => gone.push(e))()
  assert.equal(s.events.length, 0)
  await talk.ready
  // Told that there was nothing yet, a page with an opening question would ask it once more.
  assert.deepEqual(
    s.events.filter((e) => e.t === 'hello').map((e) => e.steps.length),
    [1],
  )
  assert.ok(JSON.stringify(s.tree()).includes('明细'))
  assert.deepEqual(gone, [])

  const failing = conversation({ store: { ...store, load: () => Promise.reject(new Error('no database')) } }).talk
  const other = screen(failing)
  await failing.ready
  assert.equal(other.events[0].t, 'hello', 'without a history it starts anew')
})

test('a document can be checked away from any screen', async () => {
  const catalog = defineCatalog(CATALOG)
  const read = async () => DISTRICTS
  const good = await checkDocument(DOC, { catalog, read })
  assert.deepEqual(good.problems, [])
  assert.match(good.store.text(), /合计 \d+/)
  const bad = await checkDocument('<Stta label="x" />\n\n<Stat label="y" value={rows.length} />\n', { catalog, read })
  assert.equal(bad.problems.length, 2)
  assert.match(bad.problems.join(' '), /Stta/)
  assert.match(bad.problems.join(' '), /rows/)
  // The data being away is not a mistake in the document.
  const away = await checkDocument(DOC, { catalog, read: () => Promise.reject(new Error('offline')) })
  assert.deepEqual(away.problems, [])
})

test('somebody else can try an answer out, and is told all there is to know', async () => {
  const { write, calls } = scripted(DOC, `<<<<<<< SEARCH\n明细\n=======\n各区市\n>>>>>>> REPLACE\n`)
  const given: Parameters<Check>[] = []
  const limits = { time: 100 }
  const { talk } = conversation({
    write,
    limits,
    check: async (...all) => {
      given.push(all)
      return { problems: ['The title says too little'] }
    },
  })
  const s = screen(talk)
  talk.ask('超过 1000 的有哪些')
  await settled(s, 2)
  assert.match(calls[1].turns[2].content, /^- The title says too little$/m)
  assert.equal(talk.steps[0].source, DOC.replace('明细', '各区市'))

  assert.equal(given.length, 1)
  const [source, { catalog, read, ...rest }] = given[0]
  assert.equal(source, DOC)
  assert.ok(catalog.components.has('Stat'))
  assert.deepEqual(await read('District', { where: { name: DISTRICTS[1].name } }), [DISTRICTS[1]])
  assert.deepEqual(rest, { pages: [], asked: '超过 1000 的有哪些', limits })
})

test('an answer that cannot be tried out stands, and screens still have a say', async () => {
  const { write, calls } = scripted(DOC, `<<<<<<< SEARCH\n明细\n=======\n各区市\n>>>>>>> REPLACE\n`)
  const why = new Error('no more threads')
  const told: unknown[] = []
  const { talk } = conversation({
    write,
    check: async () => {
      for (const e of s.events) if (e.t === 'program') talk.problems(['画不出来'], e.version)
      throw why
    },
    onError: (...all) => told.push(all),
  })
  const s = screen(talk)
  talk.ask('看一下')
  await settled(s, 2)
  assert.deepEqual(told, [[why, 'check']])
  assert.match(calls[1].turns[2].content, /^- 画不出来$/m)
  assert.deepEqual(
    talk.steps.map((x) => x.source),
    [DOC.replace('明细', '各区市')],
  )
  assert.ok(!s.events.some((e) => e.t === 'fail'), 'nobody has to know')
})

test('it is not let go while an answer is tried out: there may be something to repair', async () => {
  let say: ((problems: string[]) => void) | undefined
  const { write, calls } = scripted(DOC, '## 改好了\n')
  const { talk } = conversation({
    write,
    check: () => new Promise((done) => (say = (problems) => done({ problems }))),
  })
  talk.ask('一')
  await until(() => say !== undefined)
  assert.deepEqual([talk.steps.length, talk.idle], [1, false])
  say!(['不对'])
  await talk.settled()
  assert.deepEqual([calls.length, talk.steps[0].source, talk.idle], [2, '## 改好了\n', true])
})

test('the model can be changed while people are looking', async () => {
  const first = scripted(DOC)
  const second = scripted('## 换了一个\n')
  const talk = new Conversation({ catalog: CATALOG, system: '', read: async () => DISTRICTS, app: { model: null } })
  const s = screen(talk)
  talk.ask('看一下')
  assert.deepEqual(s.events.at(-1)?.t, 'fail')
  talk.update({ write: first.write, app: { model: '一号' } })
  assert.deepEqual(s.events.at(-1), { t: 'update', open: true, app: { model: '一号' } })
  talk.ask('看一下')
  talk.update({ write: second.write, app: { model: '二号' } }) // in the middle of an answer: that one is finished as it began
  await talk.settled()
  assert.match(s.text(), /合计/)
  assert.equal(second.calls.length, 0)
  talk.ask('换一个')
  await talk.settled()
  assert.match(s.text(), /换了一个/)
  assert.equal(talk.steps.length, 2)
  assert.deepEqual(screen(talk).events[0], {
    t: 'hello',
    mode: 'screen',
    open: true,
    steps: talk.steps,
    hints: [],
    app: { model: '二号' },
  })
  talk.update({ write: undefined })
  assert.deepEqual(s.events.at(-1), { t: 'update', open: false, app: { model: '二号' } })
})

test('without a model, only prepared requests are answered', async () => {
  const { talk } = conversation({
    prepared: [
      { id: 'a', ask: '准备好的', answer: '## 好\n' },
      { id: 'b', base: 'a', ask: '再改', answer: '<<<<<<< SEARCH\n## 好\n=======\n## 更好\n>>>>>>> REPLACE\n' },
    ],
    pace: 0,
  })
  const s = screen(talk)
  assert.deepEqual(s.events[0].t === 'hello' && s.events[0].hints, [{ ask: '准备好的' }])
  talk.ask('别的')
  assert.equal(s.events.at(-1)?.t, 'fail')
  talk.ask('准备好的')
  await settled(s, 2)
  const finish = s.events.at(-1)
  assert.deepEqual(finish?.t === 'finish' && finish.hints, [{ ask: '再改' }])
  talk.ask('再改')
  await settled(s, 3)
  assert.equal(s.text(), '更好')
})
