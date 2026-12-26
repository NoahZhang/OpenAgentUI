import assert from 'node:assert/strict'
import { test } from 'node:test'
import { sampleFlights } from '../flights/sample.ts'

const { ontology, query } = sampleFlights('en')
const cities = new Set(query('Airport').map((c) => c.name))

test('every row is what the description of its type says', () => {
  for (const language of ['en', 'zh-CN']) {
    const { ontology, query } = sampleFlights(language)
    const known = new Set(query('Airport').map((c) => c.name))
    assert.equal(known.size, 20)
    for (const type of ontology.types) {
      const rows = query(type.name)
      assert.ok(rows.length > 0, type.name)
      for (const row of rows) {
        for (const [key, p] of Object.entries(type.properties)) {
          assert.equal(typeof row[key], p.type, `${type.name}.${key}`)
          if (p.type === 'number') assert.ok(Number.isFinite(row[key]), `${type.name}.${key}: ${row[key]}`)
          if (p.values) assert.ok(p.values.includes(row[key] as string), `${type.name}.${key}: ${row[key]}`)
        }
        const others = Object.keys(row).filter((key) => key !== 'id' && !(key in type.properties))
        assert.deepEqual(others, [], `${type.name} says nothing about them`)
        for (const key of ['source', 'target', 'airport'])
          if (key in row) assert.ok(known.has(row[key]), `${type.name}.${key}: ${row[key]}`)
      }
    }
  }
})

test('the cities are where they are, and as far apart', () => {
  const distance = (source: string, target: string) => query('Route', { where: { source, target } })[0].distance
  // Of the great circle, from an atlas. The cities are rounded to a tenth of a degree.
  for (const [a, b, km] of [
    ['London', 'New York', 5570],
    ['Paris', 'Tokyo', 9710],
    ['Dubai', 'Sydney', 12050],
  ] as const) {
    assert.ok(Math.abs((distance(a, b) as number) - km) < 40, `${a} to ${b}: ${distance(a, b)}`)
    assert.equal(distance(a, b), distance(b, a))
  }
})

test('the figures agree with each other', () => {
  for (const city of query('Airport')) {
    const hours = query('Hour', { where: { airport: city.name } })
    assert.equal(hours.length, 24)
    const all = hours.reduce((sum, h) => sum + (h.departures as number), 0)
    assert.equal(all, city.departures, `${city.name}, by the hour and in all`)
  }
  for (const f of query('Flight')) {
    const [route] = query('Route', { where: { source: f.source, target: f.target } })
    const { progress, left } = f as Record<string, number>
    assert.ok(progress > 0 && progress < 100, `${f.source} to ${f.target}: ${progress}%`)
    assert.ok(Math.abs((route.hours as number) * (1 - progress / 100) - left) < 0.2, `${f.source} to ${f.target}`)
  }
})

test('both languages tell the same story', () => {
  const chinese = sampleFlights('zh-CN')
  const numbers = (rows: Record<string, unknown>[]) =>
    rows.map((row) => Object.values(row).filter((v) => typeof v === 'number'))
  for (const { name } of ontology.types)
    assert.deepEqual(numbers(query(name)), numbers(chinese.query(name)), `${name} has the same figures`)
  assert.doesNotMatch(JSON.stringify([ontology, ...ontology.types.map((t) => query(t.name))]), /[\u4e00-\u9fff]/)
  assert.deepEqual([...cities].slice(0, 3), ['New York', 'Tokyo', 'London'], 'the largest come first')
})
