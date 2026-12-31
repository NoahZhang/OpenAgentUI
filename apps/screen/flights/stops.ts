import { oneOf, type Route, type Stop } from '../src/tour.ts'

/** What a globe shows, as the document hands it over. All of it may be missing or on its way. */
export interface OnGlobe {
  places?: Record<string, unknown>[]
  links?: { source?: string; target?: string }[]
  size?: string
}

const EARTH: Stop = { kind: 'Globe', name: null }
const place = (name: string): Stop => ({ kind: 'Place', name })
const finds = (known: readonly Record<string, unknown>[]) => (names: readonly string[]) => {
  const name = oneOf(
    known.map((p) => String(p.name)),
    names,
  )
  return name === undefined ? undefined : place(name)
}
/** More than this, and nobody waits for the end. */
const MOST = 6

/** Where to go on the earth while nobody is there: to the most important places, once around from west to east. */
export function routeOf({ places = [], links = [], size }: OnGlobe): Route {
  const known = places.filter((p) => typeof p.name === 'string' && Number.isFinite(p.lng))
  const value = (p: Record<string, unknown>) => (size === undefined ? 0 : Number(p[size]) || 0)
  const largest = known.toSorted((a, b) => value(b) - value(a))
  const around = (list: typeof known) =>
    list
      .slice(0, MOST)
      .toSorted((a, b) => Number(a.lng) - Number(b.lng))
      .map((p) => place(String(p.name)))
  const all = largest.map(({ name, lng, lat }) => ({ ...place(String(name)), lng: Number(lng), lat: Number(lat) }))
  const rest = { find: finds(known), all }
  // Every way leads to one place or comes from it: from there to the most important ones at the other ends.
  const hub = hubOf(links)
  if (hub) {
    const others = new Set(links.map((l) => (l.source === hub ? l.target : l.source)))
    const stops = around(largest.filter((p) => others.has(String(p.name)) && p.name !== hub))
    return { whole: place(hub), stops, ...rest }
  }
  return { whole: EARTH, stops: around(largest), ...rest }
}

/** The place that every link leads to or comes from. With a single link that would be both of them. */
function hubOf(links: OnGlobe['links'] & {}): string | undefined {
  const pairs = new Set(links.map((l) => [l.source, l.target].sort().join('|')))
  if (pairs.size < 2) return undefined
  return [links[0].source, links[0].target].find((name) => links.every((l) => l.source === name || l.target === name))
}
