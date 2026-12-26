import assert from 'node:assert/strict'
import { test } from 'node:test'
import { forKatex } from '../src/latex.ts'

const { raw } = String

test('a percent sign is one, and not the start of a comment', () => {
  assert.equal(forKatex('20% + 5\\%'), raw`20\% + 5\%`)
  assert.equal(forKatex(raw`a = b \label{eq:1}`), 'a = b ')
})

test('backslashes that were written twice are read as one', () => {
  assert.equal(forKatex(raw`\\frac{a}{b} + \\sum_i x_i`), raw`\frac{a}{b} + \sum_i x_i`)
  assert.equal(forKatex(raw`\\begin{matrix} a \\\\ b \\end{matrix}`), raw`\begin{matrix} a \\ b \end{matrix}`)
  // These are line breaks.
  for (const tex of [raw`\begin{matrix} a \\b \end{matrix}`, raw`a \\ 2`, raw`a \\\frac{1}{2}`])
    assert.equal(forKatex(tex), tex)
})
