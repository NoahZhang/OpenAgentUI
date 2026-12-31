import assert from 'node:assert/strict'
import { test } from 'node:test'
import { compile, type Program, StreamCompiler } from '../src/index.ts'
import { catalog } from './helpers.ts'

/** What opens and what closes everything that has a place in the text, in the order in which it stands there. */
const cut = (source: string, { spots }: Program) =>
  [...spots.values()].map(({ from, open, close, to }) => [source.slice(from, open), source.slice(close, to)])

const PAGE = `## Which is ahead

<Panel title={\`a > b\`}>
  <Stat label="x" value={1} />
  {true ? <Stat label="y" value={2} /> : null}
</Panel>
<>
  <Row><Text>some **words**</Text></Row>
</>
`

test('the compiler says where elements and expressions stand in the text', () => {
  assert.deepEqual(cut(PAGE, compile(PAGE, catalog).program), [
    ['<Panel title={`a > b`}>', '</Panel>'],
    ['<Stat label="x" value={1} />', ''],
    ['{', '}'],
    ['<>', '</>'],
    ['<Row>', '</Row>'],
    ['<Text>', '</Text>'],
  ])
})

test('it says the same when the text comes in pieces', () => {
  const c = new StreamCompiler({ catalog })
  for (let i = 0; i < PAGE.length; i += 3) c.push(PAGE.slice(i, i + 3))
  c.end()
  assert.deepEqual([...c.program.spots], [...compile(PAGE, catalog).program.spots])
})

test('what nobody closes goes as far as whatever is around it', () => {
  const source = '<Row>\n<Panel title="a">\nfirst\n</Row>\n<Panel title="b">\nlast'
  const [row, a, b] = [...compile(source, catalog).program.spots.values()]
  assert.equal(source.slice(row.from, row.to), '<Row>\n<Panel title="a">\nfirst\n</Row>')
  assert.equal(source.slice(a.open, a.to), '\nfirst\n')
  assert.equal(a.close, a.to)
  assert.equal(source.slice(b.open, b.to), '\nlast')

  // A shape without its "/" ends where the next one begins.
  const drawing = '<svg viewBox="0 0 9 9"><circle r={1}><rect width={2} /></svg>'
  const [, circle] = [...compile(drawing, catalog).program.spots.values()]
  assert.equal(drawing.slice(circle.from, circle.to), '<circle r={1}>')
})
