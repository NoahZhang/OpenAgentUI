import assert from 'node:assert/strict'
import { once } from 'node:events'
import { type TestContext, test } from 'node:test'
import type { Worker } from 'node:worker_threads'
import { type CheckOptions, checkDocument, defineCatalog, type Json } from '@openagentui/core'
import { checkInThread } from '../src/index.ts'

const catalog = defineCatalog({
  components: {
    Stat: { desc: 'one number', props: 'label: string; value: number | string', children: 'none', facts: ['value'] },
  },
  sources: {
    Shop: { desc: 'the shops', fields: { name: { type: 'string' }, opened: { type: 'string' } } },
    Sales: { desc: 'what a shop sold', fields: { cups: { type: 'number' } }, params: 'shop: string' },
  },
})
const read = async (source: string, params: Json): Promise<unknown> => {
  // Rows can be more than data. Only what is left of them as JSON reaches a page.
  if (source === 'Shop') return [{ name: 'Harbour', opened: new Date(Date.UTC(2024, 4, 1)), save() {} }]
  if ((params as { shop: string }).shop !== 'Harbour') throw new Error('no such shop')
  return [{ cups: 5200 }]
}
const FINE = `<script>
const shops = useData('Shop')
const sales = useData('Sales', { shop: shops[0].name })
</script>

<Stat label="Cups" value={sales[0].cups} />
`
/** It never comes to an end, and its steps are so slow that the sandbox hardly gets to look at the clock. */
const ENDLESS = `<script>
const shops = useData('Shop')
</script>

{(() => {
  let list = Array.from({ length: 10000 }, (_, i) => ({ i, name: shops[0].name + i }))
  for (;;) list = JSON.parse(JSON.stringify(list))
})()}
`
const STUCK = /did not come to an end/

test('a thread finds what is found right here, and asks for the same data', async () => {
  const page = { n: 1, url: 'https://example.com/1', title: 'Coffee', site: 'example.com', text: 'We sold 5,300 cups.' }
  const cases: [source: string, finds: RegExp | null, more?: Partial<CheckOptions>][] = [
    [FINE, null],
    [
      FINE.replace('sales[0].cups', 'sales[0].cups * rate').replace('<Stat', '<Stta x={1} />\n\n<Stat'),
      /Stta[\s\S]*rate/,
    ],
    // Data that is away is no mistake in the document, and not the same as no rows.
    [FINE.replace('shops[0].name', "'Hill'").replace('sales[0].cups', "sales.length || JSON.parse('')"), null],
    // A date leaves the server as text, so it is no date for the program either.
    [FINE.replace('sales[0].cups', 'shops[0].opened.getFullYear()'), /getFullYear/],
    [FINE.replace('sales[0].cups', "shops[0].opened.slice(0, 4) + '!'"), null],
    ['They sold 5300 cups.\n', /no source for 5300/, { pages: [page] }],
    ['They sold 5300 cups[^1].\n', null, { pages: [page] }],
    ['<Stat label="Cups" value={4711} />\n', /4711/],
    ['<Stat label="Cups" value={4711} />\n', null, { asked: 'What are 4711 cups worth?' }],
    ["{layout([{ id: 'a' }, { id: 'b' }], [['a', 'b']]).nodes.length}\n", null],
    ['{(() => { for (;;); })()}\n', /takes too long/],
    ['{[1, 2, 3, 4].map(n => <Stat key={n} label="n" value={n} />)}\n', /too many/, { limits: { elements: 3 } }],
  ]
  const done = await Promise.all(
    cases.map(async ([source, finds, more]) => {
      const [here, there] = await Promise.all(
        [checkDocument, checkInThread].map(async (check) => {
          const asked: string[] = []
          const { problems } = await check(source, {
            catalog,
            ...more,
            read: (name, params) => {
              asked.push(name + JSON.stringify(params))
              return read(name, params)
            },
          })
          return { problems, asked }
        }),
      )
      return { source, finds, here, there }
    }),
  )
  for (const { source, finds, here, there } of done) {
    if (finds) assert.match(here.problems.join('\n'), finds, source)
    else assert.deepEqual(here.problems, [], source)
    assert.deepEqual(there, here)
  }
})

test('a program that does not come to an end is closed, and meanwhile everything else goes on', async () => {
  let turns = 0
  let before = 0
  const other = setInterval(() => turns++, 5)
  const { problems } = await checkInThread(
    ENDLESS,
    {
      catalog,
      read: (...what) => {
        before = turns
        return read(...what)
      },
    },
    { patience: 300 },
  )
  clearInterval(other)
  assert.equal(problems.length, 1)
  assert.match(problems[0], STUCK)
  assert.ok(turns - before > 3, `somebody else had ${turns - before} turns`)
})

/** A check with a clock that only moves when the test says so, one third of its patience at a time. */
async function stepped(t: TestContext, options: Partial<CheckOptions>) {
  t.mock.timers.enable({ apis: ['setInterval'] })
  const result = checkInThread(FINE, { catalog, read, ...options })
  const [thread] = (await once(process, 'worker')) as [Worker]
  for (let i = 0; i < 9; i++) t.mock.timers.tick(1000) // a thread that takes long to start is not the fault of the program
  return {
    result,
    /** Waits for the answer to the ping that this step brings. */
    step: async () => {
      const heard = once(thread, 'message')
      t.mock.timers.tick(1000)
      await heard
    },
  }
}

test('waiting for data is not being stuck, however long it takes', async (t) => {
  const requests: (() => void)[] = []
  const { result, step } = await stepped(t, {
    read: (...what) => new Promise((done) => requests.push(() => done(read(...what)))),
  })
  for (const n of [1, 2]) {
    while (requests.length < n) await new Promise((r) => setTimeout(r, 2))
    for (let i = 0; i < 20; i++) await step()
    requests[n - 1]()
  }
  assert.deepEqual((await result).problems, [])
})

for (const [time, finds] of [
  [250, STUCK],
  [2000, /^$/],
] as const)
  test(`after five seconds without a word, a program that may take ${time} ms ${time > 1000 ? 'goes on' : 'counts as stuck'}`, async (t) => {
    const requests: (() => void)[] = []
    const { result } = await stepped(t, {
      limits: { time },
      read: (...what) => new Promise((done) => requests.push(() => done(read(...what)))),
    })
    while (requests.length < 1) await new Promise((r) => setTimeout(r, 2))
    for (let i = 0; i < 5; i++) t.mock.timers.tick(1000) // nothing is heard in between, as if it was busy
    requests[0]()
    while (requests.length < 2 && finds !== STUCK) await new Promise((r) => setTimeout(r, 2))
    requests[1]?.()
    assert.match((await result).problems.join(), finds)
  })

test('data that never comes does not keep a thread forever', async (t) => {
  const { result, step } = await stepped(t, { read: () => new Promise(() => {}) })
  const failed = assert.rejects(result, /its data did not arrive/)
  for (let i = 0; i < 51; i++) await step()
  t.mock.timers.tick(1000)
  await failed
})

test('there are never more than four threads, and those that got stuck make room for the next', async (t) => {
  let now = 0
  let most = 0
  const count = (thread: Worker) => {
    most = Math.max(most, ++now)
    thread.on('exit', () => now--)
  }
  process.on('worker', count)
  t.after(() => process.off('worker', count))
  const endless = Array.from({ length: 4 }, () => checkInThread(ENDLESS, { catalog, read }, { patience: 300 }))
  const fine = Array.from({ length: 4 }, () => checkInThread(FINE, { catalog, read }))
  for (const check of endless) assert.match((await check).problems.join(), STUCK)
  for (const check of fine) assert.deepEqual((await check).problems, [])
  assert.deepEqual([most, now], [4, 0])
})

test('what cannot be handed over to a thread is an error, and takes nobody the place', async () => {
  const strange = { ...catalog, extra: () => {} }
  for (let i = 0; i < 5; i++)
    await assert.rejects(checkInThread(FINE, { catalog: strange, read }), { name: 'DataCloneError' })
  assert.deepEqual((await checkInThread(FINE, { catalog, read })).problems, [])
})
