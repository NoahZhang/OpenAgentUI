import { useEffect, useMemo, useRef } from 'react'
import type { Spot, View } from '../shared/remote.ts'
import { type Earth, placesFrom, startGlobe } from './engine.ts'
import { useHands } from './hands.ts'

/** What a phone has in the place of the scene, for a subject that has something of this sort. */
export interface SmallProps {
  spots: readonly Spot[]
  picked: string | null
  onPick: (name: string | null) => void
  /** A hand has turned it, and the screen should do the same. */
  onLook: (view: View) => void
  /** Hears where the screen looks from, for as long as it is there. */
  onView: (listen: (view: View) => void) => () => void
}

/** Milliseconds between two looks that go to the screen, and how long it still turns when it was let go. */
const PACE = 33
const SWING = 1600

/** The same earth in somebody's hand. It does what the one on the screen does, until a finger turns it: then it leads. */
export function Small({ spots, picked, onPick, onLook, onView }: SmallProps) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const globe = useRef<Earth>(undefined)
  const latest = useRef({ onLook })
  latest.current = { onLook }
  const lead = useRef<{ timer?: ReturnType<typeof setInterval>; until: number }>({ until: 0 })
  const places = useMemo(() => placesFrom([...spots], undefined), [spots])
  useEffect(() => {
    const here = startGlobe(canvas.current!, false, true)
    globe.current = here
    const { current: leads } = lead
    return () => {
      clearInterval(leads.timer)
      here.stop()
    }
  }, [])
  useEffect(() => globe.current?.show(places, [], picked ?? undefined, null), [places, picked])
  useEffect(
    () =>
      onView((view) => {
        if (performance.now() > lead.current.until) globe.current?.follow(view as never)
      }),
    [onView],
  )
  const hands = useHands(globe, {
    zooms: true,
    tap: (x, y) => {
      const name = globe.current?.placeAt(x, y)
      if (name) onPick(name)
      else if (picked !== null) onPick(null)
    },
    held(on) {
      const { current: leads } = lead
      leads.until = performance.now() + (on ? 1e9 : SWING)
      if (!on) return
      let last = ''
      clearInterval(leads.timer)
      leads.timer = setInterval(() => {
        const view = globe.current!.view()
        const said = JSON.stringify(view)
        if (said !== last) latest.current.onLook({ ...view })
        last = said
        if (performance.now() > leads.until) clearInterval(leads.timer)
      }, PACE)
    },
  })
  return (
    <div className="globe small">
      {/* biome-ignore lint/a11y/noAriaHiddenOnFocusable: no key ever stops here, and the places are buttons as well */}
      <canvas ref={canvas} aria-hidden="true" {...hands} />
    </div>
  )
}
