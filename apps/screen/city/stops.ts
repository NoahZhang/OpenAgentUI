import { oneOf, type Route, type Stop } from '../src/tour.ts'

/** What a map of the city shows, as the document hands it over. All of it may be missing or on its way. */
export interface OnMap {
  regions?: { name?: string }[]
  points?: { name?: string; district?: string; revenue?: number }[]
  links?: { source?: string; target?: string; value?: number }[]
}

const CITY: Stop = { kind: 'City', name: null }
const district = (name: string): Stop => ({ kind: 'District', name })
const company = (name: string): Stop => ({ kind: 'Enterprise', name })
/** More than this, and nobody waits for the end. */
const MOST = 6

/** Where to go on a map of the city while nobody is there. */
export function routeOf(map: OnMap): Route {
  const { regions = [], points = [] } = map
  const find = (names: readonly string[]): Stop | undefined => {
    const firm = oneOf(unique(points.map((p) => p.name)), names)
    if (firm !== undefined) return company(firm)
    const place = oneOf(unique(regions.map((r) => r.name)), names)
    return place === undefined ? undefined : district(place)
  }
  const largest = points.toSorted((a, b) => (b.revenue ?? 0) - (a.revenue ?? 0)).map((p) => p.name)
  const all = [...unique(regions.map((r) => r.name)).map(district), ...unique(largest).map(company)]
  return { ...around(map), find, all }
}

function around({ regions = [], points = [], links = [] }: OnMap): Route {
  // Everything hangs on one company: from there to each of its partners, the most important ones first.
  const hub = hubOf(links)
  if (hub) {
    const partners = links
      .toSorted((a, b) => (b.value ?? 0) - (a.value ?? 0))
      .map((l) => (l.source === hub ? l.target : l.source))
    return { whole: company(hub), stops: unique(partners).slice(0, MOST).map(company) }
  }
  // It is about the companies where there are any, and else about the districts themselves.
  const districts = unique(points.length ? points.map((p) => p.district) : regions.map((r) => r.name))
  if (districts.length > 1) return { whole: CITY, stops: districts.slice(0, MOST).map(district) }
  // All of them are in one district, and from there to itself is no tour. So to the largest ones in it.
  const largest = points.toSorted((a, b) => (b.revenue ?? 0) - (a.revenue ?? 0)).map((p) => p.name)
  return {
    whole: districts.length && regions.length < 2 ? district(districts[0]) : CITY,
    stops: unique(largest).slice(0, 5).map(company),
  }
}

/** The company that every link leads to or comes from. With a single link that would be both of them. */
function hubOf(links: OnMap['links'] & {}): string | undefined {
  if (links.length < 2) return undefined
  return unique([links[0].source, links[0].target]).find((name) =>
    links.every((l) => l.source === name || l.target === name),
  )
}

const unique = (names: (string | undefined)[]) => [...new Set(names.filter((n): n is string => typeof n === 'string'))]
