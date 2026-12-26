import { type Layer, type PickingInfo, WebMercatorViewport } from '@deck.gl/core'
import { ArcLayer, ColumnLayer, GeoJsonLayer, TextLayer } from '@deck.gl/layers'
import { MapLibreOverlay } from '@deck.gl/maplibre'
import { type Format, onThemeChange, type PartExtras, useField, useFormat, useSurface } from '@openagentui/react'
import * as maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import { type KeyboardEvent, useEffect, useMemo, useRef, useState } from 'react'
import regionsJson from '../../shared/regions.json'
import './city-map.css'
import { HAS_TILES, mapStyle } from './map-style.ts'

maplibregl.setWorkerUrl(workerUrl)

type Row = Record<string, any>
interface Props extends PartExtras {
  regions?: Row[]
  height?: string
  points?: Row[]
  links?: Row[]
  focus?: string
  view?: '3d' | '2d'
  onPick?: (hit: Hit) => void
  /** What stands on top of the map, in pixels from each edge. From the page around it, never from a model. */
  covered?: Covered
}
/** What was clicked. Without a name it was the ground: back to where all of it is in view. */
export interface Hit {
  kind: string
  name: string | null
}
export interface Covered {
  left: number
  right: number
  top: number
  bottom: number
}
const BARE: Covered = { left: 0, right: 0, top: 0, bottom: 0 }

const SHAPES = regionsJson.features as unknown as (GeoJSON.Feature<GeoJSON.MultiPolygon> & {
  /** `also` are names of the same place in other languages. */
  properties: { name: string; also?: string[]; center: [number, number]; label: [number, number] }
})[]
const AMBER: [number, number, number] = [255, 176, 32]
const BLUE: [number, number, number] = [51, 140, 237]
const TALL = 16_000 // metres: high enough to read across a room
/** The outline of the whole city, thinned out: enough to work out a camera that shows all of it. */
const OUTLINE = SHAPES.flatMap((s) =>
  s.geometry.coordinates.flatMap((part) => part[0].filter((_, i) => i % 6 === 0)),
) as [number, number][]
const edges = (k: 0 | 1) => {
  const all = OUTLINE.map((c) => c[k])
  return [Math.min(...all), Math.max(...all)]
}
const [WEST, EAST] = edges(0)
const [SOUTH, NORTH] = edges(1)
const HOME = {
  center: [(WEST + EAST) / 2, (SOUTH + NORTH) / 2] as [number, number],
  zoom: 8.35,
  pitch: 52,
  bearing: -18,
}

/** Colours for the two kinds of rooms it hangs in. */
const LOOKS = {
  dark: {
    land: [14, 20, 28],
    empty: [24, 32, 42],
    chosen: [92, 72, 34],
    line: [92, 160, 220, 200],
    dot: [205, 232, 255],
    near: [255, 208, 128, 255],
    accent: AMBER,
    text: [238, 241, 245, 255],
    small: [214, 221, 230, 255],
    halo: [8, 10, 13, 230],
  },
  light: {
    land: [196, 212, 230],
    empty: [222, 227, 233],
    chosen: [255, 214, 140],
    line: [70, 120, 175, 220],
    dot: [28, 58, 96],
    near: [200, 110, 0, 255],
    accent: [205, 110, 0] as [number, number, number],
    text: [20, 24, 30, 255],
    small: [44, 52, 64, 255],
    halo: [255, 255, 255, 230],
  },
}
type Look = (typeof LOOKS)['dark' | 'light']
const isLight = (color: string) => {
  const [r, g, b] = (color.match(/[\d.]+/g) ?? []).map(Number)
  return (r * 299 + g * 587 + b * 114) / 1000 > 128
}

interface Scene {
  regions: {
    shape: (typeof SHAPES)[number]
    name: string
    value: number | null
    label: string
    top: number
    share: number
  }[]
  points: { name: string; pos: [number, number]; base: number; size: number; row: Row; hot: boolean }[]
  links: { from: [number, number, number]; to: [number, number, number]; value: number }[]
  labels: Label[]
}

interface Label {
  text: string
  pos: [number, number, number]
  size: number
  color: [number, number, number, number]
  lift: number
  /** How far it is pushed aside where it would reach beyond what can be seen. */
  aside?: number
  /** Higher keeps its place when two labels meet. */
  weight: number
}
/** The same name at the same place. One that is pushed aside is a copy, but with the position of the original. */
const alike = (a: Label, b: Label) => a.pos === b.pos && a.aside === b.aside

/** The map as a component like any other: rows in, picks out. The model never writes WebGL. */
export function CityMap(props: Props) {
  const { regions, height, points, links, view = '3d', onPick, covered = BARE, $pending, $meta } = props
  const focus = props.focus ?? undefined
  const box = useRef<HTMLDivElement>(null)
  const live = useRef<{ map: maplibregl.Map; overlay: MapLibreOverlay } | null>(null)
  const [broken, setBroken] = useState(false)
  const [tip, setTip] = useState<{ x: number; y: number; title: string; lines: string[] } | null>(null)
  const [scale, setScale] = useState(1) // text and lines on the map grow with the page on bigger walls
  const field = useField($meta?.regions)
  const pointField = useField($meta?.points)
  const format = useFormat()
  const words = WORDS[/^zh/i.test(useSurface().language) ? 'zh-CN' : 'en']
  const [tone, setTone] = useState<'dark' | 'light'>('dark')
  const look = LOOKS[tone]
  const flat = view === '2d'

  const scene = useMemo<Scene>(() => {
    const rows = new Map((regions ?? []).map((r) => [r.name, r]))
    const key = height ?? 'gdp'
    const values = [...rows.values()].map((r) => Number(r[key])).filter(Number.isFinite)
    const max = Math.max(...values, 0) || 1
    // Growth rates sit close together: start the scale below the smallest one, or they all look the same.
    const min = Math.min(...values, max)
    const floor = min / max > 0.6 ? min - (max - min) * 0.6 : 0
    const list = SHAPES.map((shape) => {
      const called = [shape.properties.name, ...(shape.properties.also ?? [])]
      const row = called.map((n) => rows.get(n)).find(Boolean)
      const value = row && Number.isFinite(Number(row[key])) ? Number(row[key]) : null
      const share = value === null ? 0 : (value - floor) / (max - floor || 1)
      return {
        shape,
        name: String(row?.name ?? called[words.place] ?? called[0]),
        value,
        label: value === null ? '' : format.unit(value, field(key)?.unit),
        share,
        top: flat || value === null ? 0 : 1500 + share * TALL,
      }
    })
    const topOf = new Map(list.map((r) => [r.name, r.top]))
    const related = new Set(
      (links ?? []).flatMap((l) => (l.source === focus || l.target === focus ? [l.source, l.target] : [])),
    )
    const maxRevenue = Math.max(...(points ?? []).map((p) => Number(p.revenue) || 0), 1)
    const dots = (points ?? [])
      .filter((p) => Number.isFinite(p.lng) && Number.isFinite(p.lat))
      .map((p) => ({
        name: String(p.name),
        pos: [p.lng, p.lat] as [number, number],
        base: topOf.get(p.district) ?? 0,
        size: (Number(p.revenue) || 0) / maxRevenue,
        row: p,
        hot: p.name === focus || related.has(p.name),
      }))
    const at = new Map(dots.map((d) => [d.name, [...d.pos, d.base + pillar(d.size, flat)] as [number, number, number]]))
    const arcs = (links ?? []).flatMap((l) => {
      const from = at.get(l.source)
      const to = at.get(l.target)
      return from && to ? [{ from, to, value: Number(l.value) || 1 }] : []
    })
    const labels: Label[] = [
      ...list.map((r) => ({
        text: r.label ? `${r.name}\n${r.label}` : r.name,
        pos: [...r.shape.properties.label, r.top + 200] as Label['pos'],
        size: 15 * scale,
        color: look.text as Label['color'],
        lift: 0,
        weight: 500,
      })),
      ...dots
        .filter((p) => focus === undefined || related.size === 0 || p.hot)
        // Arcs end on top of a column, so a company with arcs has its name at the foot.
        .map((p) => ({
          text: p.name,
          pos: [...p.pos, p.base + (arcs.length && p.hot ? 0 : pillar(p.size, flat))] as Label['pos'],
          size: 13 * scale,
          color: (p.name === focus ? [...look.accent, 255] : look.small) as Label['color'],
          lift: (arcs.length && p.hot ? 20 : -12) * scale,
          weight: p.name === focus ? 1000 : p.hot ? 900 : p.size * 100,
        })),
    ]
    return { regions: list, points: dots, links: arcs, labels }
  }, [regions, height, points, links, focus, flat, scale, look, format, words, field])

  // The camera keeps everything that matters in view until someone takes hold of it. A new focus takes it back.
  const held = useRef(false)
  const aim = useRef<(instant: boolean) => void>(() => {})
  aim.current = (instant) => {
    const map = live.current?.map
    if (!map?.getContainer().clientWidth) return
    const to = cameraFor(scene, focus, flat, map, covered)
    if (instant || matchMedia('(prefers-reduced-motion: reduce)').matches) map.jumpTo(to)
    else map.flyTo({ ...to, duration: 1400, essential: false })
  }

  // Create the map once.
  useEffect(() => {
    const el = box.current!
    const isDay = () => {
      const light = isLight(getComputedStyle(el).backgroundColor)
      setTone(light ? 'light' : 'dark')
      return light
    }
    let map: maplibregl.Map
    try {
      map = new maplibregl.Map({
        container: el,
        style: mapStyle(isDay()),
        ...HOME,
        minZoom: 6,
        maxZoom: 13,
        maxPitch: 70,
        attributionControl: false,
        canvasContextAttributes: { antialias: true },
      })
    } catch {
      setBroken(true)
      return
    }
    if (HAS_TILES) map.addControl(new maplibregl.AttributionControl({ compact: true }))
    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'top-right')
    const overlay = new MapLibreOverlay({ interleaved: false, layers: [] })
    map.addControl(overlay as unknown as maplibregl.IControl)
    live.current = { map, overlay }
    map.on('movestart', (e: { originalEvent?: unknown }) => {
      if (e.originalEvent) held.current = true
    })
    const watch = new ResizeObserver(() => {
      map.resize()
      setScale(letters())
      if (!held.current) aim.current(true)
    })
    watch.observe(el)
    const forget = onThemeChange(() => map.setStyle(mapStyle(isDay())))
    return () => {
      watch.disconnect()
      forget()
      live.current = null
      map.remove()
    }
  }, [])

  // Something else stands on top of it now, so the middle of what is left is somewhere else.
  const { left, right, top, bottom } = covered
  const settled = useRef(false)
  useEffect(() => {
    if (!held.current) aim.current(!settled.current)
    settled.current = Boolean(left || right || top || bottom)
  }, [left, right, top, bottom])

  // Names give way to more important ones instead of covering them, from any angle.
  const [clear, setClear] = useState<Label[]>([])
  useEffect(() => {
    const map = live.current?.map
    if (!map) return
    let frame = 0
    const settle = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const next = uncovered(scene.labels, map, { left, right, top, bottom })
        setClear((now) => (now.length === next.length && now.every((l, i) => alike(l, next[i])) ? now : next))
      })
    }
    settle()
    map.on('move', settle)
    map.on('resize', settle)
    return () => {
      cancelAnimationFrame(frame)
      map.off('move', settle)
      map.off('resize', settle)
    }
  }, [scene, left, right, top, bottom])

  // Redraw the layers when the data or the focus changes.
  const pickRef = useRef(onPick)
  pickRef.current = onPick
  useEffect(() => {
    const fontFamily = getComputedStyle(box.current ?? document.body).fontFamily
    live.current?.overlay.setProps({
      layers: layersFor(scene, clear, flat, focus, fontFamily, look, scale),
      getTooltip: null,
      onHover: (info: PickingInfo) => setTip(tooltip(info, scene, pointField, format)),
      onClick: (info: PickingInfo) => {
        const hit = named(info)
        if (hit || focus !== undefined) pickRef.current?.(hit ?? GROUND)
      },
      getCursor: ({ isHovering, isDragging }: { isHovering: boolean; isDragging: boolean }) =>
        isDragging ? 'grabbing' : isHovering ? 'pointer' : 'grab',
    } as never)
  }, [scene, clear, flat, focus, look, scale, format, pointField])

  // Fly when the focus changes, and once more when what belongs to it arrives.
  const target = `${focus ?? ''}|${view}`
  const company =
    focus === undefined
      ? ''
      : scene.points
          .filter((p) => p.hot)
          .map((p) => p.name)
          .join()
  const before = useRef({ target, company: '' })
  useEffect(() => {
    if (before.current.target === target && before.current.company === company) return
    if (before.current.target !== target) held.current = false
    before.current = { target, company }
    if (!held.current) aim.current(false)
  }, [target, company])

  const waiting = $pending?.some((p) => p === 'regions' || p === 'points')
  return (
    <div className="oaui-part city-map" data-tone={tone}>
      {broken ? (
        <PlainMap scene={scene} focus={focus} onPick={onPick} words={words} />
      ) : (
        <div ref={box} className="city-map-canvas" role="group" aria-label={words.map} />
      )}
      {waiting ? <div className="city-map-wait">{words.wait}</div> : null}
      {tip ? (
        <div className="city-map-tip" style={{ left: tip.x, top: tip.y }}>
          <strong>{tip.title}</strong>
          {tip.lines.map((l) => (
            <span key={l}>{l}</span>
          ))}
        </div>
      ) : null}
    </div>
  )
}

const WORDS = {
  en: {
    place: 0,
    map: 'Map of the city. Drag, zoom and turn it',
    whole: 'The whole city',
    wait: 'Reading the data …',
  },
  'zh-CN': { place: 1, map: '城市地图，可拖动、缩放、旋转', whole: '全市', wait: '正在取数…' },
}

const pillar = (size: number, flat: boolean) => (flat ? 0 : 1800 + size * 11_000)
/** How much larger the letters of this page are than usual. */
const letters = () => parseFloat(getComputedStyle(document.documentElement).fontSize) / 16

type Angle = { pitch: number; bearing: number }
const lens = (map: maplibregl.Map, at: { center: [number, number]; zoom: number } & Angle) => {
  const { clientWidth: width, clientHeight: height } = map.getContainer()
  return new WebMercatorViewport({
    width: Math.max(width, 1),
    height: Math.max(height, 1),
    longitude: at.center[0],
    latitude: at.center[1],
    zoom: at.zoom,
    pitch: at.pitch,
    bearing: at.bearing,
  })
}

function uncovered(labels: Label[], map: maplibregl.Map, covered: Covered): Label[] {
  const c = map.getCenter()
  const eye = lens(map, {
    center: [c.lng, c.lat],
    zoom: map.getZoom(),
    pitch: map.getPitch(),
    bearing: map.getBearing(),
  })
  const taken: [number, number, number, number][] = []
  return [...labels]
    .sort((a, b) => b.weight - a.weight)
    .flatMap((l) => {
      const [x, y] = eye.project(l.pos)
      const near = 1 / distance(eye, l.pos) // text further away is drawn smaller
      const size = l.size * near
      const lines = l.text.split('\n')
      const w =
        (Math.max(...lines.map((s) => [...s].reduce((n, ch) => n + (ch.charCodeAt(0) > 255 ? 1 : 0.58), 0))) * size) /
          2 +
        4
      const h = (lines.length * size * 1.15) / 2 + 2
      // Half a name is no name. At the edge it steps aside, as long as it still stands above its place.
      const aside = Math.max(covered.left - (x - w), 0) || Math.min(eye.width - covered.right - (x + w), 0)
      if (Math.abs(aside) > w) return []
      const [cx, cy] = [x + aside, y + l.lift * near]
      const at: [number, number, number, number] = [cx - w, cy - h, cx + w, cy + h]
      if (at[1] < covered.top || at[3] > eye.height - covered.bottom) return []
      if (taken.some((t) => at[0] < t[2] && at[2] > t[0] && at[1] < t[3] && at[3] > t[1])) return []
      taken.push(at)
      return aside ? { ...l, aside: Math.round(aside / near) } : l
    })
}

/** Where to look from: a company with its partners, one place, or the whole city. */
function cameraFor(scene: Scene, focus: string | undefined, flat: boolean, map: maplibregl.Map, covered: Covered) {
  // Room for names, which stand above and below their places.
  const pad = (x: number, top: number, bottom: number): Covered => ({
    left: covered.left + x * letters(),
    right: covered.right + x * letters(),
    top: covered.top + top * letters(),
    bottom: covered.bottom + bottom * letters(),
  })
  const angle: Angle = flat ? { pitch: 0, bearing: 0 } : { pitch: HOME.pitch, bearing: HOME.bearing }
  const all = OUTLINE.flatMap((c) =>
    flat
      ? [[...c, 0]]
      : [
          [...c, 0],
          [...c, TALL],
        ],
  ) as [number, number, number][]
  if (!flat) all.push(...SHAPES.map((s) => [...s.properties.center, TALL + 15_000] as [number, number, number])) // room for the tallest company
  const whole = around(all, map, angle, pad(14, 38, 14), 11)
  const circle = scene.points.filter((p) => p.hot)
  if (scene.links.length && circle.length > 1)
    return {
      ...around(
        circle.flatMap((p) => [
          [...p.pos, p.base],
          [...p.pos, p.base + (flat ? 0 : TALL)],
        ]),
        map,
        angle,
        pad(64, 44, 44),
        9.8,
      ),
      ...angle,
    }
  const firm = scene.points.find((p) => p.name === focus)
  const region = scene.regions.find((r) => r.name === focus)
  const inIt = scene.points.filter((p) => p.row.district === focus)
  // Places stand high above the ground they are on, so aim at where they are drawn.
  const near = firm
    ? [-1, 1]
        .flatMap((dx) => [-1, 1].map((dy) => [firm.pos[0] + dx * 0.16, firm.pos[1] + dy * 0.1, firm.base]))
        .concat([[...firm.pos, firm.base + pillar(1, flat)]])
    : region?.shape.geometry.coordinates
        .flatMap((part) => part[0].map((c) => [c[0], c[1], region.top]))
        .concat(inIt.map((p) => [...p.pos, p.base + pillar(p.size, flat)]))
  return {
    ...(near ? around(near as [number, number, number][], map, angle, pad(30, 44, 30), whole.zoom + 1.1) : whole),
    ...angle,
  }
}

/**
 * The closest camera that has all of these in view. Things that stand high grow fast as the
 * camera comes near, so the zoom is found by halving rather than worked out in one go.
 */
function around(
  spots: [number, number, number][],
  map: maplibregl.Map,
  angle: Angle,
  pad: Covered,
  closest: number,
): { center: [number, number]; zoom: number } {
  const span = (v: number[]) => [Math.min(...v), Math.max(...v)]
  const { clientWidth, clientHeight } = map.getContainer()
  const w = Math.max(clientWidth - pad.left - pad.right, 40)
  const h = Math.max(clientHeight - pad.top - pad.bottom, 40)
  const start = [0, 1].map((k) => span(spots.map((s) => s[k])).reduce((a, b) => a + b) / 2) as [number, number]
  const targetZ = spots.reduce((sum, s) => sum + s[2], 0) / spots.length
  const at = (zoom: number) => {
    let center = start
    let fits = false
    for (let i = 0; i < 5; i++) {
      const eye = lens(map, { center, zoom, ...angle })
      if (spots.some((s) => distance(eye, s) < 0.2)) return { center: start, zoom, fits: false }
      const xy = spots.map((s) => eye.project(s))
      const [l, r] = span(xy.map((p) => p[0]))
      const [t, b] = span(xy.map((p) => p[1]))
      fits = r - l <= w && b - t <= h
      // Move by the distance between the two at the height of the things themselves, not on the ground below.
      const is = eye.unproject([(l + r) / 2, (t + b) / 2], { targetZ })
      const wanted = eye.unproject([pad.left + w / 2, pad.top + h / 2], { targetZ })
      center = [center[0] + is[0] - wanted[0], center[1] + is[1] - wanted[1]]
    }
    return { center, zoom, fits }
  }
  let [low, high] = [6, closest]
  let best = at(closest)
  if (best.fits) return best
  best = at(low)
  for (let i = 0; i < 9; i++) {
    const next = at((low + high) / 2)
    if (next.fits) [best, low] = [next, next.zoom]
    else high = next.zoom
  }
  return best
}

/** How far a point is from the camera, in units of the distance to the middle of the picture. */
function distance(eye: WebMercatorViewport, p: [number, number, number]): number {
  const m = eye.viewProjectionMatrix
  const w = ([x, y, z]: number[]) => m[3] * x + m[7] * y + m[11] * z + m[15]
  return w(eye.projectPosition(p)) / w(eye.projectPosition([eye.longitude, eye.latitude, 0]))
}

function layersFor(
  scene: Scene,
  labels: Label[],
  flat: boolean,
  focus: string | undefined,
  fontFamily: string,
  look: Look,
  scale: number,
): Layer[] {
  const strong = focus !== undefined
  return [
    new GeoJsonLayer({
      id: 'regions',
      data: scene.regions.map((r) => ({ ...r.shape, properties: { ...r.shape.properties, r } })) as never,
      extruded: !flat,
      wireframe: !flat,
      filled: true,
      stroked: true,
      pickable: true,
      autoHighlight: true,
      highlightColor: [255, 255, 255, 30],
      getElevation: (f: any) => f.properties.r.top,
      getFillColor: (f: any) => {
        const { share, value, name } = f.properties.r
        // Flat areas let the map under them show through.
        const solid = HAS_TILES && (flat || value === null) ? 120 : 255
        if (value === null) return [...look.empty, solid]
        if (name === focus) return [...look.chosen, solid]
        const k = 0.22 + share * 0.5
        return [
          ...look.land.map((c, i) => Math.round(c + (BLUE[i] - (look === LOOKS.dark ? 0 : c)) * k * 0.6)),
          solid,
        ] as any
      },
      getLineColor: (f: any) => (f.properties.r.name === focus ? [...look.accent, 255] : look.line) as any,
      lineWidthMinPixels: 1.2 * scale,
      material: { ambient: 0.62, diffuse: 0.55, shininess: 20, specularColor: [40, 60, 80] },
      transitions: { getElevation: 600, getFillColor: 400 },
      updateTriggers: { getFillColor: [focus, scene, flat, look], getLineColor: [focus, look], getElevation: scene },
    }),
    new ColumnLayer({
      id: 'points',
      data: scene.points,
      diskResolution: 20,
      radius: 900,
      extruded: !flat,
      pickable: true,
      getPosition: (d: any) => [...d.pos, d.base] as any,
      getElevation: (d: any) => pillar(d.size, flat),
      getFillColor: (d: any) =>
        (d.name === focus ? [...look.accent, 255] : d.hot ? look.near : [...look.dot, strong ? 110 : 235]) as any,
      transitions: { getElevation: 600 },
      updateTriggers: { getFillColor: [focus, scene, look], getElevation: [scene, flat], getPosition: scene },
    }),
    new ArcLayer({
      id: 'links',
      data: scene.links,
      getSourcePosition: (d: any) => d.from,
      getTargetPosition: (d: any) => d.to,
      getSourceColor: [...look.accent, 90],
      getTargetColor: [...look.accent, 255],
      getWidth: (d: any) => 1.5 + Math.sqrt(d.value),
      widthScale: scale,
      getHeight: 0.7,
    }),
    // Text without a single letter has no texture to draw from, so leave the layer out until there is some.
    labels.length > 0 &&
      new TextLayer({
        id: 'names',
        data: labels,
        characterSet: 'auto',
        fontFamily,
        fontWeight: 600,
        fontSettings: { sdf: true, buffer: 6 },
        outlineWidth: 3,
        outlineColor: look.halo as [number, number, number, number],
        getText: (d: any) => d.text,
        getPosition: (d: any) => d.pos,
        getSize: (d: any) => d.size,
        getColor: (d: any) => d.color,
        getPixelOffset: (d: any) => [d.aside ?? 0, d.lift],
        getTextAnchor: 'middle',
        getAlignmentBaseline: 'center',
        parameters: { depthCompare: 'always' },
        updateTriggers: { getPosition: labels },
      }),
  ].filter(Boolean) as Layer[]
}

const GROUND: Hit = { kind: 'City', name: null }

function named(info: PickingInfo): { kind: string; name: string } | null {
  if (!info.object) return null
  if (info.layer?.id === 'points') return { kind: 'Enterprise', name: (info.object as Row).name }
  if (info.layer?.id.startsWith('regions')) return { kind: 'District', name: (info.object as Row).properties.r.name }
  return null
}

function tooltip(info: PickingInfo, scene: Scene, field: ReturnType<typeof useField>, format: Format) {
  const hit = named(info)
  if (!hit) return null
  const at = { x: info.x, y: info.y, title: hit.name }
  if (hit.kind === 'District')
    return { ...at, lines: [scene.regions.find((r) => r.name === hit.name)?.label ?? ''].filter(Boolean) }
  const row = (info.object as Row).row as Row
  const lines = ['chain', 'revenue', 'growth']
    .filter((k) => row[k] !== undefined)
    .map((k) => `${field(k)?.label ?? k}: ${typeof row[k] === 'number' ? format.unit(row[k], field(k)?.unit) : row[k]}`)
  return { ...at, lines }
}

/** Without WebGL the same data still makes a map. */
function PlainMap({
  scene,
  focus,
  onPick,
  words,
}: {
  scene: Scene
  focus?: string
  onPick?: Props['onPick']
  words: (typeof WORDS)['en']
}) {
  const xy = ([lng, lat]: [number, number] | number[]) => [
    ((lng - WEST) / (EAST - WEST)) * 620 + 20,
    ((NORTH - lat) / (NORTH - SOUTH)) * 450 + 20,
  ]
  const path = (s: (typeof SHAPES)[number]) =>
    s.geometry.coordinates
      .map((p) =>
        p
          .map(
            (ring) =>
              'M' +
              ring
                .map((c) =>
                  xy(c)
                    .map((n) => n.toFixed(1))
                    .join(' '),
                )
                .join('L') +
              'Z',
          )
          .join(''),
      )
      .join('')
  /** With a mouse, a finger or the keyboard. */
  const press = (hit: Hit) => ({
    role: 'button',
    tabIndex: 0,
    'aria-label': hit.name ?? words.whole,
    style: { cursor: 'pointer' },
    onClick: () => onPick?.(hit),
    onKeyDown: (e: KeyboardEvent) => e.key === 'Enter' && onPick?.(hit),
  })
  return (
    <svg className="city-map-canvas" viewBox="0 0 660 490" role="img" aria-label={words.map}>
      {focus !== undefined && <rect {...press(GROUND)} width="660" height="490" fill="none" pointerEvents="all" />}
      {scene.regions.map((r) => (
        <path
          key={r.name}
          {...press({ kind: 'District', name: r.name })}
          d={path(r.shape)}
          fill="#338ced"
          fillOpacity={0.12 + r.share * 0.45}
          stroke={r.name === focus ? '#ffb020' : '#5ca0dc'}
          strokeWidth={r.name === focus ? 2.5 : 1}
        />
      ))}
      {scene.links.map((l, i) => {
        const [x1, y1] = xy(l.from)
        const [x2, y2] = xy(l.to)
        return (
          <path
            key={i}
            d={`M${x1} ${y1}Q${(x1 + x2) / 2} ${Math.min(y1, y2) - 50} ${x2} ${y2}`}
            fill="none"
            stroke="#ffb020"
            strokeWidth={1 + Math.sqrt(l.value) / 2}
          />
        )
      })}
      {scene.points.map((p) => {
        const [x, y] = xy(p.pos)
        return (
          <g key={p.name} {...press({ kind: 'Enterprise', name: p.name })}>
            <circle cx={x} cy={y} r={4 + p.size * 8} fill={p.name === focus ? '#ffb020' : '#cde8ff'} stroke="#2b6cb0">
              <title>{p.name}</title>
            </circle>
          </g>
        )
      })}
      {/* On top of everything and with a rim, and further up where a company would be behind it. */}
      <g
        aria-hidden
        pointerEvents="none"
        textAnchor="middle"
        fill="currentColor"
        stroke="var(--color-background-card)"
        strokeWidth="4"
        strokeLinejoin="round"
        paintOrder="stroke">
        {scene.regions.map((r) => {
          const [x, middle] = xy(r.shape.properties.center)
          const behind = scene.points
            .map((p) => xy(p.pos))
            .filter(([px, py]) => Math.abs(px - x) < 45 && Math.abs(py - middle) < 34)
          const y = Math.min(middle, ...behind.map(([, py]) => py - 34))
          return (
            <text key={r.name} x={x} y={y} fontSize="15" fontWeight="600">
              {r.name}
              <tspan x={x} dy="18" fontSize="13">
                {r.label}
              </tspan>
            </text>
          )
        })}
      </g>
    </svg>
  )
}
