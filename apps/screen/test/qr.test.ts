import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { test } from 'node:test'
import { qrCode } from '../shared/qr.ts'

test('codes that another program has read stay as they were', () => {
  // The text of each one was read back by the detector of a browser, when this was written.
  for (const [text, size, hash] of [
    ['http://192.168.1.20:8091/#abcdefghijklmnopqrstuv', 33, '03ba2a0605b8ee3c'],
    [
      'https://screens.example.com/lobby/remote.html#abcdefghijklmnopqrstuv0123456789ABCDEFGHIJKLMNOP',
      41,
      '8f5a450de9182e2e',
    ],
    [`https://大屏.example.com/遥控/${'x'.repeat(120)}`, 53, '5194b78df5fbfb4e'],
  ] as const) {
    const code = qrCode(text)
    const rows = code.map((row) => row.map(Number).join('')).join('\n')
    assert.deepEqual([code.length, createHash('sha256').update(rows).digest('hex').slice(0, 16)], [size, hash])
  }
})

test('it grows with the text, and says when that is too long', () => {
  const sizes = [1, 14, 15, 26, 42, 62, 84, 106, 122, 152, 180].map((n) => qrCode('x'.repeat(n)).length)
  assert.deepEqual(sizes, [21, 21, 25, 25, 29, 33, 37, 41, 45, 49, 53])
  assert.throws(() => qrCode('x'.repeat(181)), /too many/)
  for (const row of qrCode('')) assert.ok(row.every((dark) => typeof dark === 'boolean'))
})
