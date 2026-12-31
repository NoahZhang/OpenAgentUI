import { type Format, type PartExtras, useField, useFormat, useSurface } from '@openagentui/react'
import { type Ref, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react'
import type { Covered } from '../src/frame.tsx'
import type { Hand } from '../src/tour.ts'
import type { View } from './camera.ts'
import { BARE, type Earth, goalOf, linksFrom, placesFrom, type Row, startGlobe, type Tip } from './engine.ts'
import { useHands } from './hands.ts'
import './globe.css'
import { clamp } from './sphere.ts'

export interface GlobeProps {
  places?: Row[]
  size?: string
  links?: Row[]
  focus?: string
  onPick?: (hit: Hit) => void
  /** What stands on top of it, in pixels from each edge. From the page around it, never from a model. */
  covered?: Covered
  /** Where something has happened: one ring after the other runs out from there. From the page as well. */
  call?: string
  /** For whoever turns it from elsewhere, such as on a phone. */
  hand?: Ref<Hand>
}
/** What was clicked. Without a name it was next to every place: back to where all of it is in view. */
export interface Hit {
  kind: 'Place' | 'Globe'
  name: string | null
}
const BESIDE: Hit = { kind: 'Globe', name: null }

/** The earth as a component like any other: rows in, picks out. The model never draws on a canvas. */
export function Globe(props: GlobeProps & PartExtras) {
  const { size, onPick, covered = BARE, call, hand, $pending, $meta } = props
  const whole = props.covered !== undefined
  const focus = props.focus ?? undefined
  const words = WORDS[/^zh/i.test(useSurface().language) ? 'zh-CN' : 'en']
  const canvas = useRef<HTMLCanvasElement>(null)
  const [tip, setTip] = useState<Tip | null>(null)
  /** The place that the keyboard is at. */
  const [at, setAt] = useState<string>()

  const places = useMemo(() => placesFrom(props.places ?? [], size), [props.places, size])
  const links = useMemo(() => linksFrom(props.links ?? [], places), [props.links, places])
  const goal = useMemo(() => goalOf(places, links, at ?? focus, whole), [places, links, at, focus, whole])

  const globe = useRef<Earth>(undefined)
  useEffect(() => {
    const here = startGlobe(canvas.current!, whole)
    globe.current = here
    return () => here.stop()
  }, [whole])
  useEffect(() => globe.current?.show(places, links, focus, goal), [places, links, focus, goal])
  useEffect(() => globe.current?.look(at), [at])
  useEffect(() => globe.current?.call(call), [call])
  useImperativeHandle(
    hand,
    () => ({
      view: () => globe.current!.view() as unknown as ReturnType<Hand['view']>,
      look: (view) => globe.current?.follow(view as unknown as View),
    }),
    [],
  )
  const { left, right, top, bottom } = covered
  useEffect(() => globe.current?.cover({ left, right, top, bottom }), [left, right, top, bottom])

  const hands = useHands(globe, {
    zooms: whole,
    tap(x, y) {
      const name = globe.current?.placeAt(x, y)
      if (name) onPick?.({ kind: 'Place', name })
      else if (focus !== undefined) onPick?.(BESIDE)
    },
    over: (at) => setTip(at && (globe.current?.tipAt(at.x, at.y) ?? null)),
  })
  // React listens to wheels without being able to stop the page from scrolling.
  useEffect(() => {
    const el = canvas.current!
    if (!whole) return
    const wheel = (e: WheelEvent) => {
      if (document.documentElement.scrollHeight > innerHeight + 1) return
      e.preventDefault()
      globe.current?.zoom(Math.exp(-clamp(e.deltaY, -120, 120) * (e.ctrlKey ? 0.012 : 0.0016)))
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [whole])

  const placeField = useField($meta?.places)
  const linkField = useField($meta?.links)
  const format = useFormat()
  const lines = tip ? linesOf(tip.row, tip.of === 'places' ? placeField : linkField, format, size) : []
  const waiting = $pending?.some((p) => p === 'places' || p === 'links')
  return (
    <div className="oaui-part globe" data-whole={whole || undefined}>
      {/* biome-ignore lint/a11y/noAriaHiddenOnFocusable: no key ever stops here, and the places are buttons below */}
      <canvas
        ref={canvas}
        aria-hidden="true"
        data-over={(tip?.of === 'places' && onPick !== undefined) || undefined}
        {...hands}
      />
      <ul className="sr" aria-label={words.globe}>
        {focus !== undefined ? (
          <li>
            <button type="button" onClick={() => onPick?.(BESIDE)}>
              {words.whole}
            </button>
          </li>
        ) : null}
        {places.map(({ name }) => (
          <li key={name}>
            <button
              type="button"
              aria-pressed={name === focus}
              onFocus={() => setAt(name)}
              onBlur={() => setAt(undefined)}
              onClick={() => onPick?.({ kind: 'Place', name })}>
              {name}
            </button>
          </li>
        ))}
      </ul>
      {waiting ? <div className="globe-wait">{words.wait}</div> : null}
      {tip ? (
        <div className="globe-tip" style={{ left: tip.x, top: tip.y }}>
          <strong>{tip.title}</strong>
          {lines.map(([label, value]) => (
            <span key={label}>
              {label} <b>{value}</b>
            </span>
          ))}
        </div>
      ) : null}
    </div>
  )
}

const WORDS = {
  en: { globe: 'Places on the globe', whole: 'The whole earth', wait: 'Reading the data …' },
  'zh-CN': { globe: '地球上的地点', whole: '看全球', wait: '正在取数…' },
}

/** What the page says about a place or a plane: the most telling fields that have a name for people. */
function linesOf(row: Row, field: ReturnType<typeof useField>, format: Format, size: string | undefined) {
  const keys = Object.keys(row).filter((k) => typeof row[k] === 'number' && !['lng', 'lat', 'progress'].includes(k))
  return (size && keys.includes(size) ? [size, ...keys.filter((k) => k !== size)] : keys)
    .slice(0, 4)
    .map((k) => [field(k)?.label ?? k, format.unit(row[k], field(k)?.unit)] as const)
}
