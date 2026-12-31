import type { PartExtras } from '@openagentui/react'
import { useRef } from 'react'
import { useScene } from '../src/frame.tsx'
import { type Hand, type Stop, useTour } from '../src/tour.ts'
import { Globe, type GlobeProps } from './Globe.tsx'
import { type OnGlobe, routeOf } from './stops.ts'

type Props = GlobeProps & PartExtras

/** As the scene, the earth has the whole screen, keeps clear of what floats on it, and shows one city after the other. */
function Everywhere(props: Props & { covered: NonNullable<ReturnType<typeof useScene>> }) {
  const pick = props.onPick as ((stop: Stop) => void) | undefined
  const hand = useRef<Hand>(null)
  const { stop, call } = useTour(routeOf(props as OnGlobe), pick, props.focus, hand)
  return (
    <div className="screen-whole" data-clear>
      <Globe
        {...props}
        focus={stop ? (stop.name ?? undefined) : props.focus}
        call={call?.name ?? undefined}
        hand={hand}
      />
    </div>
  )
}

/** How the components of this subject look on the screen. */
export const PARTS = {
  Globe(props: Props) {
    const covered = useScene()
    return covered ? <Everywhere {...props} covered={covered} /> : <Globe {...props} />
  },
}
