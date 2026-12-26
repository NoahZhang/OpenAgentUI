import assert from 'node:assert/strict'
import { test } from 'node:test'
import { compile, defineCatalog } from '@openagentui/core'
import { cityCatalog } from '../../../examples/city/shared/catalog.ts'
import { sampleCity } from '../../../examples/city/shared/sample/data.ts'
import { SCREEN } from '../city/kind.ts'
import { checkPlaces, hasScene } from '../shared/places.ts'

const catalog = defineCatalog(cityCatalog(sampleCity('en').ontology, 'en', SCREEN))
const programOf = (source: string) => compile(source, catalog).ops

const SCENE = '<Scene>\n  <CityMap />\n</Scene>\n'
const LEFT = '<Left>\n  <Panel title="Districts">one line</Panel>\n</Left>\n'

test('a heading and the four places are all there is', () => {
  assert.deepEqual(checkPlaces(programOf(`## It grows\n\n${SCENE}\n${LEFT}`)), [])
  assert.deepEqual(checkPlaces(programOf(`${LEFT}\n${SCENE}`)), [], 'in any order')
  assert.deepEqual(checkPlaces(programOf(`<>\n${SCENE}\n${LEFT}\n</>`)), [], 'a group draws nothing by itself')
})

test('a screen without a scene, or with two of them, is worth a word', () => {
  const [none] = checkPlaces(programOf(LEFT))
  assert.match(none, /no <Scene>/)
  const [two, ...more] = checkPlaces(programOf(`${SCENE}\n${SCENE}\n${LEFT}`))
  assert.match(two, /2 <Scene>/)
  assert.deepEqual(more, [])
})

test('what stands outside of the places is called by its name, once', () => {
  const [wrong, ...more] = checkPlaces(
    programOf(`## It grows\n\nSome text.\n\nMore text.\n\n${SCENE}\n<Stat label="GDP" value={1} />\n\n${LEFT}`),
  )
  assert.match(wrong, /not text, <Stat>$/)
  assert.deepEqual(more, [])
})

test('what an expression brings is only known later, so nothing is said about it', () => {
  assert.deepEqual(checkPlaces(programOf(`{districts.length ? <Left /> : null}\n\n${LEFT}`)), [])
})

test('a scene is worth looking at once there is something in it', () => {
  assert.equal(hasScene(programOf(LEFT)), false)
  assert.equal(hasScene(programOf('<Scene>\n</Scene>')), false)
  assert.equal(hasScene(programOf(SCENE)), true)
  assert.equal(hasScene(programOf('<Scene>\n  {true ? <CityMap /> : <Chart type="bar" data={[]} />}\n</Scene>')), true)
})
