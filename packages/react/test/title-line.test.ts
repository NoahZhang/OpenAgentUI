import assert from 'node:assert/strict'
import { test } from 'node:test'
import { reaches } from '../src/title-line.ts'

/** A card 232 wide. The words above its chart stand at the right of the title's last line, and begin at `from`. */
const words = (from: number, line = 0) => ({ left: from, right: 232, top: line * 24 + 2, bottom: line * 24 + 24 })
/** One line of a title, as a browser says it: letters are a little lower than their line. */
const line = (n: number, to: number, from = 0) => ({ left: from, right: to, top: n * 24 + 2, bottom: n * 24 + 22 })

test('a title leaves room for the words beside it, or does not', () => {
  assert.equal(reaches([line(0, 80)], words(150)), false)
  assert.equal(reaches([line(0, 150)], words(150)), false)
  assert.equal(reaches([line(0, 151)], words(150)), true)
  // As wide as the card, they have room beside no title at all.
  assert.equal(reaches([line(0, 14)], words(0)), true)
})

test('of several lines, only the last one is beside the words', () => {
  assert.equal(reaches([line(0, 232), line(1, 40)], words(150, 1)), false)
  assert.equal(reaches([line(0, 232), line(1, 230), line(2, 40)], words(150, 2)), false)
  assert.equal(reaches([line(0, 100), line(1, 200)], words(150, 1)), true)
  // The letters of some fonts are higher than their line, and come down into the next one.
  const high = [line(0, 232), line(1, 40)].map((l) => ({ ...l, top: l.top - 6, bottom: l.bottom + 8 }))
  assert.equal(reaches(high, words(150, 1)), false)
})

test('the last line may come in pieces: a formula, and the name of a website after it', () => {
  const formula = [line(0, 90), { left: 90, right: 130, top: 4, bottom: 20 }]
  const power = { left: 130, right: 156, top: 1, bottom: 13 }
  assert.equal(reaches(formula, words(150)), false)
  assert.equal(reaches([...formula, power], words(150)), true)
  assert.equal(reaches([line(0, 90), line(0, 170, 100)], words(150)), true)
})

test('written from right to left, it is the other way round', () => {
  const left = { left: 0, right: 82, top: 2, bottom: 24 }
  assert.equal(reaches([line(0, 232, 100)], left), false)
  assert.equal(reaches([line(0, 232, 60)], left), true)
})
