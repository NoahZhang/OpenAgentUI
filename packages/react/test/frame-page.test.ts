import assert from 'node:assert/strict'
import { test } from 'node:test'
import { framePage, LEFT, SANDBOX } from '../src/frame-page.ts'

/** What is left of the outer frame without the values in quotes, which a browser never runs. */
const bare = (html: string) => html.replace(/="[^"]*"/g, '=""')

/** Takes the page out of the outer frame, the way a browser reads the attribute. */
function open(html: string): { outer: string; page: string } {
  const at = html.indexOf('srcdoc="') + 'srcdoc="'.length
  const end = html.indexOf('"', at)
  const page = html.slice(at, end).replaceAll('&quot;', '"').replaceAll('&lt;', '<').replaceAll('&amp;', '&')
  return { outer: html.slice(0, at) + html.slice(end), page }
}

test('a page cannot get out of its frame, whatever is written in it', () => {
  for (const code of [
    '"></iframe><script>location.href="https://example.com"</script>',
    '&quot;></iframe><script>stolen()</script>',
    '&#34; onload="stolen()',
    `' srcdoc='<p>`,
    '</script></style></title><h1>stolen</h1>',
  ]) {
    const { outer, page } = open(framePage(code, 'A page'))
    assert.ok(page.includes(code), 'the page is what was written')
    assert.ok(!/stolen|example\.com/.test(outer), outer)
    assert.equal(bare(outer).match(/<script>/g)?.length, 1)
    assert.equal(bare(outer).match(/<iframe /g)?.length, 1)
  }
})

test('neither does its title', () => {
  const { outer } = open(framePage('<p>Hello</p>', '</title><script>stolen()</script>" onload="stolen()'))
  assert.equal(bare(outer).match(/<script>/g)?.length, 1)
  assert.match(
    bare(outer),
    /<title>&lt;\/title>&lt;script>stolen\(\)&lt;\/script>&quot; onload=&quot;stolen\(\)<\/title>/,
  )
  assert.match(bare(outer), /<iframe title="" sandbox="" /)
})

test('both frames have the policy, and no origin', () => {
  const { outer, page } = open(framePage('<p>Hello</p>', 'A page'))
  for (const html of [outer, page]) {
    const policy = /^<!DOCTYPE html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="([^"]+)">/
    assert.match(html, policy, 'before anything else')
    for (const rule of ["default-src 'none'", "connect-src 'none'", "frame-src 'none'", "form-action 'none'"])
      assert.ok(html.match(policy)![1].includes(rule), rule)
  }
  assert.ok(!SANDBOX.includes('allow-same-origin') && !SANDBOX.includes('allow-top-navigation'))
  assert.ok(outer.includes(`sandbox="${SANDBOX}"`) && outer.includes(LEFT))
})
