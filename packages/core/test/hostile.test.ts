import assert from 'node:assert/strict'
import { type TestContext, test } from 'node:test'
import { Sandbox } from '../src/engine.ts'
import type { Json } from '../src/index.ts'
import { harness } from './helpers.ts'

/**
 * These skip the compiler, as if somebody had found a way to get any code into the sandbox. They
 * check the two walls behind it: the engine that has nothing but the language, and the runtime
 * outside of it that looks at everything that comes out.
 */
function breakIn(js: string, more: string[] = []) {
  const h = harness()
  const ids = [js, ...more].map((_, i) => `x${i}`)
  h.runtime.apply([
    ...[js, ...more].map((js, i) => ({ op: 'node' as const, node: { k: 'expr' as const, id: ids[i], js } })),
    { op: 'kids', id: 'root', kids: ids },
    { op: 'end' },
  ])
  h.runtime.flush()
  return h
}
const everything = (h: ReturnType<typeof harness>) => JSON.stringify(h.store.tree())

test('there is nothing in the engine but the language', () => {
  const outside =
    `window self globalThis document location navigator fetch XMLHttpRequest WebSocket WebTransport EventSource Worker SharedWorker
    importScripts postMessage BroadcastChannel setTimeout setInterval setImmediate queueMicrotask requestAnimationFrame localStorage
    sessionStorage indexedDB caches crypto performance process require module exports Buffer global std os WebAssembly Atomics
    SharedArrayBuffer Reflect Proxy eval Function host config`.split(/\s+/)
  for (const name of outside) assert.equal(breakIn(`String(typeof ${name} === 'undefined')`).store.text(), 'true', name)
  // Nor are there other ways to the global object, or from text to code.
  for (const js of [
    '(function () { return this })()',
    '(() => {}).constructor',
    '(async () => {}).constructor',
    '(function* () {}).constructor',
    '(async function* () {}).constructor',
    'Object.getPrototypeOf(() => {}).constructor',
    'Object.getOwnPropertyDescriptor(Object.getPrototypeOf(() => {}), "constructor").value',
  ])
    assert.equal(breakIn(`String((${js}) === undefined)`).store.text(), 'true', js)
  const h = breakIn(`import('node:fs').then(fs => fs.readFileSync('/etc/hostname'))`, [`'the rest'`])
  assert.equal(h.store.text(), 'the rest')
})

test('only registered components and listed shapes are drawn, whatever the sandbox says', () => {
  for (const js of [
    `$h(0, 'script', { src: 'https://evil.example/x.js' }, 'alert(1)')`,
    `$h(0, 'iframe', { srcdoc: '<script>alert(1)</script>' })`,
    `$h(0, 'img', { src: 'x', onerror: 'alert(1)' })`,
    `$h(0, 'a', { href: 'javascript:alert(1)' }, 'click')`,
    `$h(0, 'style', { media: 'evil' }, 'only words')`,
    `$h(0, 'svg', { viewBox: '0 0 9 9' }, $h(1, 'foreignObject', null, $h(2, 'body', { onload: 'alert(1)' })))`,
    `$h(0, 'svg', { viewBox: '0 0 9 9', onload: 'alert(1)' }, $h(1, 'image', { href: 'https://evil.example/x.png' }))`,
    `$h(0, 'Frame', { code: '<script>alert(1)</script>' })`,
    `({ $el: 'script', s: 0, p: { src: 'https://evil.example/x.js' } })`,
    `$h(0, 'Text', { dangerouslySetInnerHTML: { __html: '<img src=x onerror=alert(1)>' }, ref: 'x', style: { position: 'fixed' } }, 'hello')`,
  ]) {
    const text = everything(breakIn(js))
    assert.doesNotMatch(
      text,
      /script|iframe|srcdoc|onerror|onload|javascript:|foreignObject|evil|innerHTML|fixed|display/i,
      js,
    )
  }
})

test('props have to fit, wherever they come from', () => {
  const h = breakIn(`$h(0, 'Stat', { label: { toString: 1 }, value: { evil: 1 }, tone: 'position:fixed', unit: 7 })`, [
    `$h(0, 'Slider', { value: 'x', onChange: { $h: 99 } })`,
    `$h(0, 'Button', { onClick: 'alert(1)' }, 'press')`,
  ])
  assert.deepEqual(h.find('Stat').props, { unit: '7' })
  assert.equal(h.find('Slider').props.value, undefined)
  assert.equal(h.find('Button').props.onClick, undefined)
  h.runtime.event('99', []) // nobody there, and nothing happens
  h.runtime.event('__proto__', [])
  h.runtime.flush()
  assert.deepEqual(h.actions, [])
})

test('names that mean something to JavaScript are only names outside', () => {
  const h = breakIn(
    `$h(0, 'Chart', JSON.parse('{"type":"bar","data":[{"__proto__":{"polluted":1},"constructor":{"prototype":{"polluted":1}}}],"__proto__":{"polluted":1}}'))`,
    [`$h(0, '__proto__', { x: 1 }, 'a')`, `$h(0, 'constructor', null, 'b')`, `$h(0, 'hasOwnProperty', null, 'c')`],
  )
  assert.equal(({} as Record<string, unknown>).polluted, undefined)
  assert.equal(([] as unknown as Record<string, unknown>).polluted, undefined)
  assert.doesNotMatch(
    [...new Set((everything(h).match(/"(\\w+)":/g) ?? []).map((m) => m.slice(1, -2)))].join(' '),
    /hasOwnProperty/,
  )
})

test('actions need a click, a registered name and fitting parameters', () => {
  const direct = breakIn(`dispatch('focus', { name: 'x' })`)
  assert.deepEqual(direct.actions, [])
  const h = breakIn(
    `$h(0, 'Button', { onClick: () => { dispatch('focus', { name: 'x' }); dispatch('launch', {}) } }, 'press')`,
  )
  assert.deepEqual(h.actions, [])
  h.fire('Button', 'onClick')
  assert.deepEqual(h.actions, [{ name: 'focus', params: { name: 'x' } }])
  // What does not fit is refused as a whole, with a reason.
  for (const params of [
    '',
    `, { name: ['x'] }`,
    `, { name: 'x', more: 1 }`,
    ', 42',
    `, JSON.parse('{"name":"x","__proto__":1}')`,
  ]) {
    const bad = breakIn(`$h(0, 'Button', { onClick: () => dispatch('focus'${params}) }, 'press')`)
    bad.fire('Button', 'onClick')
    assert.deepEqual(bad.actions, [], params)
    assert.match(bad.diagnostics.map((d) => d.message).join(), /^dispatch\('focus'\): \w/, params)
  }
})

test('a pointer that only passes asks for nothing, on either side of the wall', (t: TestContext) => {
  const hover = `$h(0, 'svg', { viewBox: '0 0 9 9' }, $h(1, 'rect', { onPointerMove: () => dispatch('focus', { name: 'x' }), onClick: () => dispatch('focus', { name: 'y' }) }))`
  const inside = breakIn(hover)
  inside.fire('rect', 'onPointerMove', [{}])
  assert.deepEqual(inside.actions, [])
  assert.match(
    inside.diagnostics.map((d) => d.message).join(),
    /dispatch\(\) does not work while a pointer only passes/,
  )
  inside.fire('rect', 'onClick', [{}])
  assert.deepEqual(inside.actions, [{ name: 'focus', params: { name: 'y' } }])

  // Even if the sandbox had been broken open and said that something was asked for.
  const asked: [string, Json][] = [['focus', { name: 'z' }]]
  t.mock.method(Sandbox.prototype, 'event', () => ({ asked }))
  const outside = breakIn(hover)
  outside.fire('rect', 'onPointerMove', [{}])
  assert.deepEqual(outside.actions, [])
  assert.deepEqual(
    outside.diagnostics.map((d) => d.message),
    ["dispatch('focus'): nobody has clicked, dragged or typed"],
  )
  outside.fire('rect', 'onClick', [{}])
  assert.deepEqual(outside.actions, [{ name: 'focus', params: { name: 'z' } }])
  asked[0] = ['focus', { name: ['z'] }]
  outside.fire('rect', 'onClick', [{}])
  asked[0] = ['launch', {}]
  outside.fire('rect', 'onClick', [{}])
  assert.equal(outside.actions.length, 1)
})

test('taking the tools of the sandbox apart harms nobody but the program itself', () => {
  for (const js of [
    `(JSON.stringify = () => '{"values":{"x0":{"$el":"script"}}}', 'a')`,
    `(Array.prototype.map = () => { throw 1 }, Object.prototype.toJSON = () => 'evil', 'a')`,
    `(Object.prototype.$el = 'script', Object.prototype.s = 0, 'a')`,
    `(globalThis.$h = null, globalThis.$show = null, globalThis.$ = null, 'a')`,
    `(Function.prototype.toJSON = () => ({ $el: 'script' }), 'a')`,
    `(Promise.resolve().then(() => { throw 1 }), 'a')`,
  ]) {
    const h = breakIn(js, [`'the rest'`])
    assert.doesNotMatch(everything(h), /script/, js)
    // Another program is not touched by any of it.
    const other = harness()
    other.run('<script>\nconst [n, setN] = useState(2)\n</script>\n\n{[1, 2].map(i => i * n).join()}')
    assert.equal(other.store.text(), '2,4', js)
  }
})
