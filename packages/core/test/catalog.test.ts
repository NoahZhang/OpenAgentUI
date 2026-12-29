import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  checkParams,
  coerce,
  coerceParams,
  type DistinctRows,
  defineCatalog,
  type Json,
  type NeededFields,
  parseFields,
  systemPrompt,
} from '../src/index.ts'
import { catalog } from './helpers.ts'

const type = (source: string) => parseFields(`x: ${source}`).get('x')!.of

test('prop types accept what models tend to write and refuse the rest', () => {
  const ok = (t: string, v: unknown) => {
    const r = coerce(type(t), v)
    return r.ok ? r.value : 'refused'
  }
  assert.equal(ok('number', '12.5'), 12.5)
  assert.equal(ok('number', '12 亿'), 'refused')
  assert.equal(ok('string', 3), '3')
  assert.equal(ok('string | number', 3), 3)
  assert.equal(ok('boolean', 'true'), true)
  assert.equal(ok("'a' | 'b'", 'b'), 'b')
  assert.equal(ok("'a' | 'b'", 'c'), 'refused')
  assert.equal(ok('1 | 2 | 3', '2'), 2)
  assert.deepEqual(ok('number[]', ['1', 2, 'x']), [1, 2])
  assert.deepEqual(ok('{ key: string; label?: string }[]', [{ key: 'a' }, { label: 'b' }]), [{ key: 'a' }])
  assert.deepEqual(ok('string | { key: string }', { key: 'a' }), { key: 'a' })
  assert.deepEqual(ok('(v: number) => void', { $h: 'u1:onChange' }), { $h: 'u1:onChange' })
  assert.equal(ok('(v: number) => void', 'alert(1)'), 'refused')
})

test('a typo in a catalog fails at startup, with the place', () => {
  assert.throws(() => defineCatalog({ components: { A: { desc: '', props: 'x: strng' } } }), /strng/)
  assert.throws(() => defineCatalog({ components: { lower: { desc: '' } } }), /capital/)
  assert.throws(
    () => defineCatalog({ components: {}, actions: { order: { desc: '', params: 'copies: nmber' } } }),
    /nmber/,
  )
  const steps = (children: string[], parents: string[]) => () =>
    defineCatalog({ components: { Steps: { desc: '', children }, Step: { desc: '', parents } } })
  assert.doesNotThrow(steps(['Step'], ['Steps']))
  assert.doesNotThrow(steps(['Step'], ['root', 'Steps']))
  assert.throws(steps(['Stpe'], ['Steps']), /^Error: Steps: there is no component called "Stpe"$/)
  assert.throws(steps(['Step'], ['Stesp']), /^Error: Step: there is no component called "Stesp"$/)
  assert.throws(steps(['root'], ['Steps']), /^Error: Steps: there is no component called "root"$/)
  assert.throws(steps([], ['Steps']), /^Error: Steps: a list of components cannot be empty$/)
  assert.doesNotThrow(steps(['Step', 'svg'], ['Steps']))
  assert.throws(
    () => defineCatalog({ components: { Figure: { desc: '', children: ['svg'] } }, drawings: false }),
    /^Error: Figure: there is no component called "svg"$/,
  )
  assert.throws(steps(['Step'], []), /^Error: Step: a list of components cannot be empty$/)
  const columns = (distinct: Partial<DistinctRows>) => () =>
    defineCatalog({
      components: {
        Columns: {
          desc: '',
          props: 'data: any[]; x: string; y: string; kind?: string; stack?: boolean',
          distinct: [
            { rows: 'data', by: ['x'], value: 'y' },
            { rows: 'data', by: ['x'], value: 'y', ...distinct },
          ],
        },
      },
    })
  assert.doesNotThrow(columns({}))
  assert.doesNotThrow(columns({ by: ['x', 'kind'], also: 'kind', when: { kind: ['bar'] }, unless: 'stack' }))
  for (const typo of [
    { rows: 'rows' },
    { by: ['x', 'rows'] },
    { also: 'rows' },
    { value: 'rows' },
    { when: { rows: ['bar'] } },
    { unless: 'rows' },
  ])
    assert.throws(columns(typo), /^Error: Columns: there is no prop called "rows"$/, JSON.stringify(typo))
  const flows = (needs: Partial<NeededFields>) => () =>
    defineCatalog({
      components: {
        Flows: { desc: '', props: 'data: any[]; x?: string; kind?: string', needs: [{ rows: 'data', ...needs }] },
      },
    })
  assert.doesNotThrow(flows({ names: ['x'], numbers: ['x'], either: ['x', 'kind'], when: { kind: ['a'] } }))
  assert.doesNotThrow(flows({ names: ['source', 'target'], numbers: ['value'], fixed: true }), 'these are no props')
  for (const typo of [
    { rows: 'rows' },
    { names: ['x', 'rows'] },
    { numbers: ['rows'] },
    { either: ['x', 'rows'] },
    { when: { rows: ['a'] } },
    { names: ['source'], fixed: true, when: { rows: ['a'] } },
  ])
    assert.throws(flows(typo), /^Error: Flows: there is no prop called "rows"$/, JSON.stringify(typo))
})

test('request parameters are checked against the declared shape', () => {
  const spec = "where?: { name?: string }; limit?: number; sort?: 'asc' | 'desc'"
  assert.equal(checkParams(spec, { where: { name: '甲' }, limit: 5 }), null)
  assert.match(checkParams(spec, { wher: {} })!, /unknown parameter "wher"/)
  assert.match(checkParams(spec, { sort: 'up' })!, /wrong type/)
})

test('an action gets what it declares, in the declared types, or nothing at all', () => {
  const order = 'title: string; copies: number; gift?: boolean; lines?: { name: string; n?: number }[]'
  const given = (params: Json, spec: string | undefined = order) => coerceParams(spec, params)
  assert.deepEqual(given({ title: 'A', copies: 2 }), { params: { title: 'A', copies: 2 } })
  assert.deepEqual(given({ title: 7, copies: '3', gift: 'true' }), { params: { title: '7', copies: 3, gift: true } })
  assert.deepEqual(given({ title: 'A', copies: 2, gift: null }), { params: { title: 'A', copies: 2 } })
  assert.deepEqual(given({ title: 'A', copies: 2, lines: [{ name: 'x', n: '4' }] }), {
    params: { title: 'A', copies: 2, lines: [{ name: 'x', n: 4 }] },
  })
  for (const [params, wrong] of [
    [{ title: ['not', 'text'], copies: 1 }, 'parameter "title" has the wrong type'],
    [{ title: 'A', copies: 'many' }, 'parameter "copies" has the wrong type'],
    [{ title: 'A', copies: 1, secret: true }, 'unknown parameter "secret"'],
    [{ title: 'A', copies: 1, gift: 'maybe' }, 'parameter "gift" has the wrong type'],
    [{ title: 'A' }, /"copies"/],
    [{}, /"title"/],
    [42, /object/],
    [['A', 1], /object/],
    // A prop would lose the bad entry or the bad field and keep the rest. An order that does so is another order.
    [{ title: 'A', copies: 1, lines: [{ name: 'x' }, { n: 1 }] }, 'parameter "lines" has the wrong type'],
    [{ title: 'A', copies: 1, lines: [{ name: 'x', n: 'four' }] }, 'parameter "lines" has the wrong type'],
  ] as [Json, string | RegExp][]) {
    const answer = given(params)
    const about = JSON.stringify(params)
    assert.ok('wrong' in answer, about)
    if (typeof wrong === 'string') assert.equal(answer.wrong, wrong, about)
    else assert.match(answer.wrong, wrong, about)
  }
  assert.deepEqual(given({ to: ['ann', null, 'bob'] }, 'to: string | string[]'), {
    wrong: 'parameter "to" has the wrong type',
  })
  // Without a declaration there is nothing it could take.
  assert.deepEqual(coerceParams(undefined, {}), { params: {} })
  assert.deepEqual(coerceParams(undefined, { all: true }), { wrong: 'unknown parameter "all"' })
})

test('the prompt names everything the catalog has', () => {
  const prompt = systemPrompt({ catalog, purpose: '用在测试里。' })
  for (const name of [...catalog.components.keys(), ...catalog.sources.keys(), ...catalog.actions.keys()])
    assert.ok(prompt.includes(name), name)
})

test('the prompt says what may stand in a component, and where a component may stand', () => {
  const prompt = (language: string) =>
    systemPrompt({
      catalog: defineCatalog({
        language,
        components: {
          Steps: { desc: 'STEPS', children: ['Step', 'Break'] },
          Step: { desc: 'STEP', parents: ['Steps'] },
          Break: { desc: 'BREAK', parents: ['Steps', 'Page'], children: 'none' },
          Page: { desc: 'PAGE', parents: ['root'], children: 'inline' },
          Aside: { desc: 'ASIDE', parents: ['root', 'Page'], children: 'none' },
        },
      }),
    })
  const said = (text: string) =>
    Object.fromEntries([...text.matchAll(/^ {2}([A-Z]{4,}) (.*)$/gm)].map((m) => [m[1], m[2]]))
  assert.deepEqual(said(prompt('en')), {
    STEPS: 'Only <Step>, <Break> directly between the tags.',
    STEP: 'Anything goes between the tags. Stands only directly in <Steps>.',
    BREAK: 'Stands only directly in <Steps>, <Page>.',
    PAGE: 'Text goes between the tags. Stands only at the top level, not in anything else.',
    ASIDE: 'Stands only at the top level or directly in <Page>.',
  })
  assert.deepEqual(said(prompt('zh-CN')), {
    STEPS: '标签中间只能直接放 <Step>, <Break>。',
    STEP: '标签中间可以放任何内容。 只能直接放在 <Steps> 里。',
    BREAK: '只能直接放在 <Steps>, <Page> 里。',
    PAGE: '标签中间写文字。 只能放在最外层，不能放进别的组件里。',
    ASIDE: '只能放在最外层，或者直接放在 <Page> 里。',
  })
})
