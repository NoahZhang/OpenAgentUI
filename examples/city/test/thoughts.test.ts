import assert from 'node:assert/strict'
import { test } from 'node:test'
import { lastSentence, plain } from '../src/common/thoughts.ts'

test('marks of Markdown do not get in the way, and what only looks like them stays', () => {
  assert.equal(plain('**先定口径**\n\n## 第二步\n用同比'), '先定口径\n\n第二步\n用同比')
  assert.equal(plain('2 ** 3, then **a** and **b c**'), '2 ** 3, then a and b c')
  assert.equal(plain('a **half'), 'a **half')
})

test('one line about a thought is the last sentence that is complete', () => {
  assert.equal(lastSentence(''), '')
  assert.equal(lastSentence('用户想看'), '')
  assert.equal(lastSentence('用户想看去巴黎的航班。先按'), '用户想看去巴黎的航班。')
  assert.equal(lastSentence('He asks for “Paris”. Only those that land the'), 'He asks for “Paris”.')
  assert.equal(lastSentence('It grew by 5.8 per cent! What'), 'It grew by 5.8 per cent!')
  assert.equal(lastSentence('要不要加滑块？'), '要不要加滑块？')
  assert.equal(lastSentence('他说「够了。」然后'), '他说「够了。」')
})

test('of a list it is one entry without its mark', () => {
  assert.equal(lastSentence('分三步：\n- 第一句给出区名\n- 然后是图\n'), '然后是图')
  assert.equal(lastSentence('1. Find the district\n2. Draw the'), 'Find the district')
  assert.equal(lastSentence('**先定口径**\n同比'), '先定口径')
})

test('code is nothing to read from far away', () => {
  const said = '先读航班数据。'
  assert.equal(lastSentence(`${said}\nconst rows = useData('Flights')\n`), said)
  assert.equal(lastSentence(`${said}写成 \`rows.length\` 就行。`), said)
  assert.equal(lastSentence(`${said}\n<Stat label="架次" />\n`), said)
})

test('of a long thought only the end is looked at, and no sentence is cut', () => {
  const long = `${'想'.repeat(3000)}。`
  assert.equal(lastSentence(long), '')
  assert.equal(lastSentence(`${long}好了，开始写。`), '好了，开始写。')
})
