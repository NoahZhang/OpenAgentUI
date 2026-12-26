// Turns a boundary file into the one the map draws, shared/regions.json.
//
//   node scripts/make-regions.mjs city.geojson                     names from the property "name"
//   node scripts/make-regions.mjs city.geojson --name DISTRICT      … or from another one
//   node scripts/make-regions.mjs city.geojson --also name_zh       the same places in another language
//   node scripts/make-regions.mjs city.geojson --detail 0.002       fewer points (in degrees, default 0.0015)
//
// The names have to be the ones the ontology uses, because that is how rows and shapes find each other.
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const args = process.argv.slice(2)
const option = (name, otherwise) => (args.includes(name) ? args[args.indexOf(name) + 1] : otherwise)
const input = args.find((a, i) => !a.startsWith('--') && !args[i - 1]?.startsWith('--'))
if (!input) {
  console.error(
    'Usage: node scripts/make-regions.mjs city.geojson [--name property] [--also property] [--detail 0.0015]',
  )
  process.exit(1)
}
const key = option('--name', 'name')
const also = option('--also')
const detail = Number(option('--detail', 0.0015))
const target = option('--out', join(import.meta.dirname, '../shared/regions.json'))

const file = JSON.parse(readFileSync(input, 'utf8'))
const list = (file.features ?? [file]).filter((f) => /Polygon$/.test(f.geometry?.type))
if (list.length === 0) throw new Error('There are no polygons in this file')
const nameless = list.find((f) => !f.properties?.[key])
if (nameless)
  throw new Error(
    `A shape has no property "${key}". Say which one holds the name with --name. It has: ${Object.keys(nameless.properties ?? {}).join(', ') || 'none'}`,
  )

const round = ([x, y]) => [Math.round(x * 1e4) / 1e4, Math.round(y * 1e4) / 1e4]
const area = (ring) =>
  ring.reduce((sum, [x, y], i) => sum + x * ring[(i + 1) % ring.length][1] - ring[(i + 1) % ring.length][0] * y, 0) / 2
const largest = (parts) => parts.reduce((a, b) => (Math.abs(area(b[0])) > Math.abs(area(a[0])) ? b : a))

const features = list.map((f) => {
  const parts = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates
  const main = largest(parts)
  const least = Math.abs(area(main[0])) / 2000 // islets too small to see cost as much to draw as the rest
  const coordinates = parts
    .filter((p) => p === main || Math.abs(area(p[0])) > least)
    .map((p) => p.map((ring) => closed(simplify(ring, detail).map(round))).filter((ring) => ring.length >= 4))
    .filter((p) => p.length)
  return {
    type: 'Feature',
    properties: {
      name: String(f.properties[key]),
      ...(also && f.properties[also] ? { also: [String(f.properties[also])] } : {}),
      center: round(centroid(main[0])),
      label: round(roomiest(main)),
    },
    geometry: { type: 'MultiPolygon', coordinates },
  }
})
writeFileSync(target, JSON.stringify({ type: 'FeatureCollection', features }))
for (const f of features)
  console.log(
    `${f.properties.name}: ${f.geometry.coordinates.length} parts, ${f.geometry.coordinates.flat(2).length} points`,
  )
console.log(`Written to ${target}`)

function closed(ring) {
  const [a, b] = [ring[0], ring.at(-1)]
  return a[0] === b[0] && a[1] === b[1] ? ring : [...ring, a]
}

/** Keeps the points that matter for the shape (Douglas–Peucker). */
function simplify(ring, tolerance) {
  const keep = new Set([0, ring.length - 1])
  // A ring starts where it ends, so split it at the point farthest from there first.
  const far = ring.reduce(
    (best, p, i) =>
      Math.hypot(p[0] - ring[0][0], p[1] - ring[0][1]) >
      Math.hypot(ring[best][0] - ring[0][0], ring[best][1] - ring[0][1])
        ? i
        : best,
    0,
  )
  keep.add(far)
  const work = [
    [0, far],
    [far, ring.length - 1],
  ]
  while (work.length) {
    const [from, to] = work.pop()
    let [worst, at] = [tolerance, -1]
    for (let i = from + 1; i < to; i++) {
      const d = toSegment(ring[i], ring[from], ring[to])
      if (d > worst) [worst, at] = [d, i]
    }
    if (at < 0) continue
    keep.add(at)
    work.push([from, at], [at, to])
  }
  return [...keep].sort((a, b) => a - b).map((i) => ring[i])
}

function toSegment([x, y], [ax, ay], [bx, by]) {
  const [dx, dy] = [bx - ax, by - ay]
  const t = dx || dy ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy))) : 0
  return Math.hypot(x - ax - t * dx, y - ay - t * dy)
}

function centroid(ring) {
  let [x, y, sum] = [0, 0, 0]
  ring.forEach(([ax, ay], i) => {
    const [bx, by] = ring[(i + 1) % ring.length]
    const cross = ax * by - bx * ay
    x += (ax + bx) * cross
    y += (ay + by) * cross
    sum += cross
  })
  return sum ? [x / (3 * sum), y / (3 * sum)] : ring[0]
}

/** The point inside a shape that is farthest from its edges: where a name has the most room. */
function roomiest(polygon) {
  const [xs, ys] = [0, 1].map((k) => polygon[0].map((p) => p[k]))
  const box = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]
  let best = { at: centroid(polygon[0]), room: -Infinity }
  best.room = room(best.at, polygon)
  let step = Math.min(box[2] - box[0], box[3] - box[1]) / 24
  for (let x = box[0]; x <= box[2]; x += step) for (let y = box[1]; y <= box[3]; y += step) consider([x, y])
  for (let i = 0; i < 6; i++) {
    step /= 2
    const [x, y] = best.at
    for (const dx of [-step, 0, step]) for (const dy of [-step, 0, step]) consider([x + dx, y + dy])
  }
  return best.at

  function consider(at) {
    const r = room(at, polygon)
    if (r > best.room) best = { at, room: r }
  }
}

/** Distance to the nearest edge, negative outside. */
function room([x, y], polygon) {
  let inside = false
  let near = Infinity
  for (const ring of polygon)
    ring.forEach((a, i) => {
      const b = ring[(i + 1) % ring.length]
      if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside
      near = Math.min(near, toSegment([x, y], a, b))
    })
  return inside ? near : -near
}
