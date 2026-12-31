import assert from 'node:assert/strict'
import { test } from 'node:test'
import { routeOf } from '../city/stops.ts'
import { type OnGlobe, routeOf as routeOnGlobe } from '../flights/stops.ts'
import { oneOf } from '../src/tour.ts'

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

// --- On the earth --------------------------------------------------------------------------

const around = (globe: OnGlobe) => {
  const { whole, stops } = routeOnGlobe(globe)
  return [whole, ...stops].map((stop) => stop.name)
}
const cities = [
  { name: 'Tokyo', lng: 139.7, planes: 9 },
  { name: 'London', lng: -0.1, planes: 8 },
  { name: 'Dakar', lng: -17.4, planes: 1 },
  { name: 'New York', lng: -74, planes: 7 },
]

test('from the whole earth to the largest places, once around from west to east', () => {
  assert.deepEqual(around({ places: cities, size: 'planes' }), [null, 'New York', 'Dakar', 'London', 'Tokyo'])
  const many = Array.from({ length: 20 }, (_, i) => ({ name: `C${i}`, lng: 170 - i * 17, planes: i }))
  assert.deepEqual(around({ places: many, size: 'planes' }), [null, 'C19', 'C18', 'C17', 'C16', 'C15', 'C14'])
  assert.deepEqual(
    around({ places: many }).slice(1),
    ['C5', 'C4', 'C3', 'C2', 'C1', 'C0'],
    'without a size, the first ones count as the largest',
  )
})

test('where everything leads to one place: from there to where it comes from', () => {
  const links = [
    { source: 'Tokyo', target: 'London' },
    { source: 'London', target: 'New York' },
    { source: 'New York', target: 'London' },
  ]
  assert.deepEqual(around({ places: cities, links, size: 'planes' }), ['London', 'New York', 'Tokyo'])
  assert.deepEqual(
    around({ places: cities, links: links.slice(1), size: 'planes' }),
    [null, 'New York', 'Dakar', 'London', 'Tokyo'],
    'there and back between two places could be about either of them',
  )
})

test('nothing on the earth yet, nowhere to go', () => {
  assert.deepEqual(around({}), [null])
  assert.deepEqual(around({ places: [{ name: 'Nowhere' }, { lng: 3 }] }), [null])
})

test('where something has happened is found by whatever is said about it', () => {
  const places = ['York', 'New York', 'Rome']
  assert.equal(oneOf(places, ['Fog in Rome', 'York']), 'York', 'one that is named by itself')
  assert.equal(oneOf(places, ['Strike', 'New York, 12 minutes', 'All of Rome']), 'New York', 'or else the first')
  assert.equal(oneOf(places, ['From Rome to New York']), 'Rome')
  assert.equal(oneOf(places, ['Strike in Oslo']), undefined)
  assert.equal(oneOf(['', 'Rome'], ['Strike']), undefined)
})

test('it can be a place that is on no tour', () => {
  const points = [firm('A', 'Eastbay', 1), firm('B', 'Harbourside', 9)]
  const map = routeOf({ regions, points })
  assert.deepEqual(map.find!(['Late', 'A: nobody pays']), { kind: 'Enterprise', name: 'A' })
  assert.deepEqual(map.find!(['Flood', 'Millfield']), { kind: 'District', name: 'Millfield' })
  assert.equal(map.find!(['Flood', 'Elsewhere']), undefined)
  const at = { lng: 11, lat: 60 }
  const globe = routeOnGlobe({ places: [{ name: 'Oslo', ...at }, { name: 'Rome', ...at }, { name: 'Paris' }] })
  assert.deepEqual(globe.find!(['Snow', 'Oslo']), { kind: 'Place', name: 'Oslo' })
  assert.equal(globe.find!(['Snow', 'Paris']), undefined, 'nobody knows where that is')
})
