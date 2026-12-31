import type { PartExtras } from '@openagentui/react'
import type { ComponentProps } from 'react'
import { CityMap } from '../../../examples/city/src/common/CityMap.tsx'
import { useScene } from '../src/frame.tsx'
import { type Stop, useTour } from '../src/tour.ts'
import { type OnMap, routeOf } from './stops.ts'

type MapProps = ComponentProps<typeof CityMap> & PartExtras

/** As the scene, the map has the whole screen, keeps clear of what floats on it, and goes round by itself. */
function Everywhere(props: MapProps & { covered: NonNullable<ReturnType<typeof useScene>> }) {
  const { stop } = useTour(routeOf(props as OnMap), props.onPick as ((stop: Stop) => void) | undefined, props.focus)
  return (
    <div className="screen-whole">
      <CityMap {...props} focus={stop ? (stop.name ?? undefined) : props.focus} />
    </div>
  )
}

/** How the components of the city look on this screen. */
export const PARTS = {
  CityMap(props: MapProps) {
    const covered = useScene()
    return covered ? <Everywhere {...props} covered={covered} /> : <CityMap {...props} />
  },
}
