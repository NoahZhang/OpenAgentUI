import assert from 'node:assert/strict'
import { test } from 'node:test'
import { sampleFlights } from '../flights/sample.ts'

const { ontology, query } = sampleFlights('en')
const cities = new Set(query('Airport').map((c) => c.name))
/** Seconds since it began. The last one is after a day. */
const TIMES = [0, 60, 700, 1234, 86_400]

test('every row is what the description of its type says, whenever that is', () => {
  for (const language of ['en', 'zh-CN'])
    for (const at of TIMES) {
      const { ontology, query } = sampleFlights(language)
      const known = new Set(query('Airport', {}, at).map((c) => c.name))
      assert.equal(known.size, 20)
      for (const type of ontology.types) {
        const rows = query(type.name, {}, at)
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

test('the figures agree with each other, whenever that is', () => {
  for (const at of TIMES) {
    for (const city of query('Airport', {}, at)) {
      const hours = query('Hour', { where: { airport: city.name } }, at)
      assert.equal(hours.length, 24)
      const all = hours.reduce((sum, h) => sum + (h.departures as number), 0)
      assert.equal(all, city.departures, `${city.name}, by the hour and in all`)
      assert.ok((city.onTime as number) > 0 && (city.onTime as number) <= 100, `${city.name}: ${city.onTime}%`)
      assert.ok((city.delay as number) >= 0, `${city.name}: ${city.delay} minutes`)
    }
    for (const f of query('Flight', {}, at)) {
      const [route] = query('Route', { where: { source: f.source, target: f.target } }, at)
      const { progress, left } = f as Record<string, number>
      assert.ok(progress > 0 && progress < 100, `${f.source} to ${f.target}: ${progress}%`)
      assert.ok(Math.abs((route.hours as number) * (1 - progress / 100) - left) < 0.2, `${f.source} to ${f.target}`)
    }
  }
})

test('things happen by themselves, last for a while, and are felt where they happen', () => {
  const events = (at: number) => query('Event', {}, at)
  const open = (at: number) => new Set(events(at).flatMap((e) => (e.wait ? [String(e.airport)] : [])))
  const delay = (city: string, at: number) => query('Airport', { where: { name: city } }, at)[0].delay as number
  const [first] = events(60)
  assert.deepEqual([first.airport, first.state], ['Tokyo', 'Limited'])
  assert.ok(delay('Tokyo', 120) > delay('Tokyo', 0) + 8, 'planes wait longer now')
  assert.ok(!open(300).has('Tokyo'))
  assert.ok(delay('Tokyo', 420) < delay('Tokyo', 0) + 4, 'and then they do not any more')
  // Over and over again, and never so many that nobody could follow.
  for (const round of [1, 2, 70]) {
    const seen = new Set<string>()
    for (let at = round * 1200; at < (round + 1) * 1200; at += 20) {
      for (const city of open(at)) seen.add(city)
      assert.ok(open(at).size <= 2 && events(at).length >= 2 && events(at).length <= 5, `${events(at).length}`)
      assert.equal(new Set(events(at).map((e) => e.id)).size, events(at).length)
    }
    assert.deepEqual([...seen].sort(), ['Beijing', 'Dubai', 'Singapore', 'São Paulo', 'Tokyo'])
  }
})

test('from one look to the next, numbers change a little, and planes come closer', () => {
  const step = 20
  for (let at = 0; at < 2400; at += step) {
    const before = new Map(query('Airport', {}, at).map((city) => [city.name, city]))
    for (const city of query('Airport', {}, at + step)) {
      const last = before.get(city.name)!
      for (const [key, most] of Object.entries({ inbound: 12, onTime: 9, delay: 13, departures: 0 }))
        assert.ok(Math.abs((city[key] as number) - (last[key] as number)) <= most, `${city.name} ${key} at ${at}`)
    }
  }
  const planes = (at: number) => new Map(query('Flight', {}, at).map((f) => [f.id, f.progress as number]))
  const [now, then] = [planes(0), planes(step)]
  const ahead = [...now].filter(([id, progress]) => then.get(id)! >= progress)
  assert.ok(ahead.length > now.size * 0.9, `${ahead.length} of ${now.size} have not landed`)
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
