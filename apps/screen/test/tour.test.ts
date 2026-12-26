import assert from 'node:assert/strict'
import { test } from 'node:test'
import { routeOf } from '../city/stops.ts'

const regions = ['Harbourside', 'Eastbay', 'Millfield'].map((name) => ({ name }))
const firm = (name: string, district: string, revenue: number) => ({ name, district, revenue })
const names = (route: ReturnType<typeof routeOf>) => [route.whole, ...route.stops].map((stop) => stop.name)

test('from the whole city to each district that has companies', () => {
  const points = [firm('A', 'Eastbay', 1), firm('B', 'Harbourside', 9), firm('C', 'Eastbay', 5)]
  const route = routeOf({ regions, points })
  assert.deepEqual(names(route), [null, 'Eastbay', 'Harbourside'])
  assert.deepEqual([route.whole.kind, route.stops[0].kind], ['City', 'District'])
  assert.deepEqual(names(routeOf({ regions })), [null, 'Harbourside', 'Eastbay', 'Millfield'], 'or to all of them')
})

test('all of them in one district: to its largest companies, and back to the city in between', () => {
  const points = [3, 9, 1, 7, 5, 8].map((revenue) => firm(`F${revenue}`, 'Eastbay', revenue))
  const route = routeOf({ regions, points })
  assert.deepEqual(names(route), [null, 'F9', 'F8', 'F7', 'F5', 'F3'])
  assert.equal(route.stops[0].kind, 'Enterprise')
  assert.deepEqual(
    names(routeOf({ regions: [{ name: 'Eastbay' }], points }))[0],
    'Eastbay',
    'if that is all it is about',
  )
})

test('around one company: to its partners, the most important ones first', () => {
  const points = [firm('A', 'Eastbay', 1), firm('B', 'Harbourside', 9), firm('C', 'Eastbay', 5)]
  const links = [
    { source: 'B', target: 'A', value: 2 },
    { source: 'A', target: 'C', value: 7 },
  ]
  const route = routeOf({ points, links })
  assert.deepEqual(names(route), ['A', 'C', 'B'])
  assert.equal(route.whole.kind, 'Enterprise')
})

test('without a company in the middle, links make no difference', () => {
  const points = [firm('A', 'Eastbay', 1), firm('B', 'Harbourside', 9)]
  const links = [
    { source: 'A', target: 'B' },
    { source: 'C', target: 'D' },
  ]
  assert.deepEqual(names(routeOf({ points, links })), [null, 'Eastbay', 'Harbourside'])
  assert.deepEqual(
    names(routeOf({ points, links: links.slice(0, 1) })),
    [null, 'Eastbay', 'Harbourside'],
    'one is not enough',
  )
})

test('it never takes longer than somebody would watch, and nothing leads nowhere', () => {
  const many = Array.from({ length: 20 }, (_, i) => ({ name: `District ${i}` }))
  assert.equal(routeOf({ regions: many }).stops.length, 6)
  assert.deepEqual(routeOf({}).stops, [])
  assert.deepEqual(routeOf({ points: [firm('A', 'Eastbay', 1)] }).stops.length, 1, 'which is too short for a tour')
})
