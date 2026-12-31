import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Camera, sink, type View, wrap } from '../flights/camera.ts'
import { Fleet, type Link, type Place } from '../flights/fleet.ts'
import { arrange, type Box, boxAt, type Side, type Spot } from '../flights/labels.ts'
import { landDots } from '../flights/land.ts'
import { angleBetween, circleAround, facing, isBehind, lngLat, middleOf, unit, wayBetween } from '../flights/sphere.ts'

const near = (a: number, b: number, off = 1e-9) => assert.ok(Math.abs(a - b) <= off, `${a} is not ${b}`)
const LONDON = unit(-0.1, 51.5)
const TOKYO = unit(139.7, 35.7)
const SYDNEY = unit(151.2, -33.9)

// --- The ball -----------------------------------------------------------------------------

test('the place that the earth faces is in the middle, with north above it and east to the right', () => {
  const turned = facing(-0.1, 51.5)
  const [right, down, towards] = turned(LONDON)
  for (const [is, should] of [
    [right, 0],
    [down, 0],
    [towards, 1],
  ])
    near(is, should)
  assert.ok(turned(unit(-0.1, 60))[1] < 0, 'the north is up')
  assert.ok(turned(unit(10, 51.5))[0] > 0, 'the east is on the right')
  assert.equal(isBehind(turned(LONDON)), false)
  assert.equal(isBehind(turned(SYDNEY)), true)
  const { lng, lat } = lngLat(TOKYO)
  near(lng, 139.7)
  near(lat, 35.7)
})

test('a way leads from one place to the other, above the ground and never through it', () => {
  for (const [a, b] of [
    [LONDON, TOKYO],
    [TOKYO, SYDNEY],
    [LONDON, unit(2.35, 48.86)],
  ]) {
    const way = wayBetween(a, b)
    near(angleBetween(way.at(0), a), 0, 1e-6)
    near(angleBetween(way.at(1), b), 0, 1e-6)
    for (let i = 1; i < 20; i++) assert.ok(Math.hypot(...way.at(i / 20)) > 1, 'above the ground')
  }
  assert.ok(Math.hypot(...wayBetween(LONDON, TOKYO).at(0.5)) > Math.hypot(...wayBetween(TOKYO, SYDNEY).at(0.5)))
  const nowhere = wayBetween(LONDON, LONDON).at(0.5)
  assert.ok(nowhere.every(Number.isFinite), 'also from a place to itself')
})

test('a circle around a place is as far from it everywhere', () => {
  for (const at of [LONDON, unit(0, 90)]) for (const p of circleAround(at, 0.3)) near(angleBetween(at, p), 0.3, 1e-6)
})

test('a few places that are close together have a middle, and places all around the earth have none', () => {
  const both = middleOf([LONDON, unit(2.35, 48.86)])!
  assert.ok(both.reach < 0.05)
  assert.equal(middleOf([unit(0, 0), unit(120, 0), unit(-120, 0)]), null)
})

test('there is land where there is land', () => {
  const dots = landDots()
  assert.ok(dots.length > 3000, `${dots.length} dots`)
  const land = (lng: number, lat: number) => dots.some((dot) => angleBetween(dot, unit(lng, lat)) < 0.03)
  for (const [lng, lat] of [
    [25, 0],
    [103, 36],
    [-100, 40],
    [134, -25],
  ])
    assert.ok(land(lng, lat), `${lng}, ${lat} is land`)
  for (const [lng, lat] of [
    [-30, 30],
    [-150, 0],
    [80, -20],
  ])
    assert.ok(!land(lng, lat), `${lng}, ${lat} is water`)
})

// --- What it is looked at from -------------------------------------------------------------

const run = (camera: Camera, seconds: number) => {
  for (let t = 0; t < seconds; t += 1 / 60) camera.step(1 / 60, false)
  return camera.view
}

test('left alone, the earth turns slowly. Told where to look, it goes there the short way and rests', () => {
  const camera = new Camera(170)
  const { lng } = run(camera, 4)
  assert.ok(lng < 170 && lng > 160, `slowly: ${lng}`)

  const goal: View = { lng: -170, lat: 30, zoom: 1.2 }
  camera.aim(goal, false)
  let farthest = 0
  for (let i = 0; i < 600; i++) {
    camera.step(1 / 60, false)
    farthest = Math.max(farthest, Math.abs(wrap(camera.view.lng - 180)))
  }
  assert.ok(farthest < 25, 'across the date line, not all the way round')
  near(camera.view.lng, -170, 0.1)
  near(camera.view.zoom, 1.2, 0.01)
  assert.ok(camera.rests)
  camera.aim({ lng: 10, lat: 0, zoom: 1 }, true)
  assert.deepEqual(camera.view, { lng: 10, lat: 0, zoom: 1 }, 'at once, for those who want no motion')
})

test('whoever takes hold of the earth keeps it, until there is something new to look at', () => {
  const camera = new Camera(0)
  const goal: View = { lng: 40, lat: 10, zoom: 1 }
  camera.aim(goal, true)
  camera.hold()
  camera.turn(-60, 20, 0.5)
  camera.release()
  const mine = { ...run(camera, 3) }
  assert.ok(mine.lng < 0, 'it stays where it was turned to')
  camera.aim({ ...goal }, false)
  near(run(camera, 3).lng, mine.lng, 0.5)
  camera.aim({ lng: 100, lat: 0, zoom: 1 }, false)
  near(run(camera, 8).lng, 100, 0.1)
  camera.turn(0, 500, 0.1)
  assert.ok(camera.view.lat <= 75, 'the poles never tip over')
})

test('a ball that is too large for its room hangs lower instead of losing its upper edge', () => {
  assert.equal(sink(100, 120), 0)
  near(100 - sink(100, 80) * 100, 80, 1e-9)
  assert.ok(sink(1000, 10) < 0.5)
})

// --- Planes --------------------------------------------------------------------------------

const place = (name: string, at: Place['at']): Place => ({ name, at, weight: 1 })
const [A, B, C] = [place('London', LONDON), place('Tokyo', TOKYO), place('Sydney', SYDNEY)]
const link = (source: Place, target: Place, progress?: number): Link => ({ source, target, progress, row: {} })

test('planes stay on their way while the data around them changes, and others come and go softly', () => {
  const fleet = new Fleet()
  fleet.set([link(A, B, 0.5), link(B, C)])
  for (let i = 0; i < 60; i++) fleet.step(1 / 60, undefined, true)
  const [first] = fleet.planes
  assert.ok(first.gone > 0.5 && first.shown === 1)
  const gone = first.gone

  fleet.set([link(C, A), link(A, B, 0.1)])
  const same = fleet.planes.find((plane) => plane.key === first.key)!
  assert.equal(same.gone, gone, 'it does not jump back to where it was first seen')
  const leaving = fleet.planes.find((plane) => plane.over)!
  assert.equal(leaving.source, 'Tokyo')
  fleet.step(0.1, undefined, true)
  assert.ok(leaving.shown > 0 && leaving.shown < 1, 'it fades')
  for (let i = 0; i < 60; i++) fleet.step(1 / 60, undefined, true)
  assert.deepEqual(fleet.planes.map((plane) => plane.source).sort(), ['London', 'Sydney'])
})

test('a plane says when it lands, once, and flies again after that', () => {
  const fleet = new Fleet()
  fleet.set([link(A, B, 0.99)])
  const landed: string[] = []
  for (let i = 0; i < 60 * 20; i++) landed.push(...fleet.step(1 / 60, undefined, true))
  assert.deepEqual(landed, ['Tokyo'])
  assert.ok(fleet.planes[0].gone < 0.9)
  const still = new Fleet()
  still.set([link(A, B, 0.99)])
  assert.deepEqual(still.step(1000, undefined, false), [], 'nothing moves for those who want no motion')
  assert.equal(still.planes[0].gone, 0.99)
})

test('what a picked place has nothing to do with steps back', () => {
  const fleet = new Fleet()
  fleet.set([link(A, B), link(B, C)])
  for (let i = 0; i < 60; i++) fleet.step(1 / 60, 'London', true)
  assert.deepEqual(
    fleet.planes.map((plane) => plane.bright),
    [1, 0],
  )
})

// --- Names ---------------------------------------------------------------------------------

const ROOM: Box = [0, 0, 1000, 600]
const spot = (name: string, x: number, y: number, more: Partial<Spot> = {}): Spot => ({
  name,
  x,
  y,
  width: 80,
  height: 20,
  weight: 0.5,
  ...more,
})
const none = new Map<string, Side>()

test('names never cover each other, and the more important ones are written first', () => {
  const crowd = Array.from({ length: 40 }, (_, i) =>
    spot(`n${i}`, 300 + ((i * 97) % 400), 200 + ((i * 61) % 200), { weight: i / 40 }),
  )
  const sides = arrange(crowd, none, ROOM, 10)
  const boxes = crowd.filter((s) => sides.has(s.name)).map((s) => boxAt(s, sides.get(s.name)!, 10))
  assert.ok(boxes.length > 5 && boxes.length < 40, `${boxes.length} of 40`)
  for (const [i, a] of boxes.entries())
    for (const b of boxes.slice(i + 1))
      assert.ok(a[0] >= b[2] || a[2] <= b[0] || a[1] >= b[3] || a[3] <= b[1], `${a} meets ${b}`)
  assert.ok(sides.has('n39'), 'the most important one is there')
})

test('a name goes to the side where no planes fly, and does not jump about', () => {
  const east = [
    [500, 300],
    [900, 300],
  ] as const
  const west = [
    [500, 300],
    [100, 300],
  ] as const
  assert.equal(arrange([spot('a', 500, 300)], none, ROOM, 10).get('a'), 'right')
  assert.equal(arrange([spot('a', 500, 300, { ways: [east] })], none, ROOM, 10).get('a'), 'left')
  assert.equal(arrange([spot('a', 500, 300, { ways: [east, west] })], none, ROOM, 10).get('a'), 'above')
  // It is there already, and nothing is in its way.
  assert.equal(arrange([spot('a', 500, 300)], new Map([['a', 'below']]), ROOM, 10).get('a'), 'below')
  // No side is free of planes, so it may as well stay.
  const all = [0, 1, 2, 3].map(
    (i) =>
      [
        [500, 300],
        [500 + [300, -300, 0, 0][i], 300 + [0, 0, 200, -200][i]],
      ] as const,
  )
  assert.equal(arrange([spot('a', 500, 300, { ways: all })], new Map([['a', 'below']]), ROOM, 10).get('a'), 'below')
})

test('a name that would be cut off at the edge goes to the other side, or is not written', () => {
  assert.equal(arrange([spot('a', 960, 300)], none, ROOM, 10).get('a'), 'left')
  assert.equal(arrange([spot('a', 30, 300, { width: 980 })], none, ROOM, 10).size, 0)
})

test('led from elsewhere, it goes there, stays for a while, and then goes on by itself', () => {
  const camera = new Camera(20)
  const run = (seconds: number, still = false) => {
    for (let t = 0; t < seconds; t += 1 / 60) camera.step(1 / 60, still)
  }
  camera.follow({ lng: 175, lat: 40, zoom: 1.5 })
  run(0.12)
  assert.ok(camera.view.lng > 100, 'at once, but not in one jump')
  camera.follow({ lng: -170, lat: 40, zoom: 1.5 })
  run(1)
  assert.ok(Math.abs(camera.view.lng + 170) < 0.1 && Math.abs(camera.view.zoom - 1.5) < 0.01, 'the short way round')
  run(3)
  assert.ok(Math.abs(camera.view.lng + 170) < 0.1)
  run(6)
  assert.ok(Math.abs(camera.view.lng + 170) > 2, 'after that it turns as usual')

  camera.follow({ lng: 10, lat: 500, zoom: 99 })
  run(1)
  assert.deepEqual([Math.round(camera.view.lat), Math.round(camera.view.zoom)], [75, 4], 'as far as it goes')
  camera.follow({ lng: Number.NaN, lat: 0, zoom: 1 })
  run(1)
  assert.equal(Math.round(camera.view.lat), 75)
  camera.aim({ lng: 0, lat: 50, zoom: 1.14 }, false)
  run(4)
  assert.deepEqual([Math.round(camera.view.lng), Math.round(camera.view.lat)], [0, 50], 'something new to look at wins')

  const small = new Camera(20)
  small.follow({ lng: 90, lat: 10, zoom: 1 })
  for (let t = 0; t < 20; t += 1 / 60) small.step(1 / 60, true)
  assert.ok(Math.abs(small.view.lng - 90) < 0.1, 'one that only follows never turns by itself')
})
