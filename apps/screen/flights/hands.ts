import { type PointerEvent, type RefObject, useRef } from 'react'
import type { Earth } from './engine.ts'

interface Spot {
  x: number
  y: number
  t: number
}

/** A mouse, a finger or two on a globe. What moves less than a few pixels was a click. */
export function useHands(
  globe: RefObject<Earth | undefined>,
  o: {
    /** Whether two fingers make it larger. */
    zooms: boolean
    /** A click, in pixels from the corner of the canvas. */
    tap(x: number, y: number): void
    /** Somebody has taken hold of it, and then let it go. */
    held?(on: boolean): void
    /** The pointer is only above it, or not any more. */
    over?(at: Spot | null): void
  },
) {
  const hands = useRef(new Map<number, Spot>())
  const turning = useRef(false)
  const spot = (e: PointerEvent): Spot => {
    const box = e.currentTarget.getBoundingClientRect()
    return { x: e.clientX - box.left, y: e.clientY - box.top, t: e.timeStamp }
  }
  const up = (e: PointerEvent) => {
    const before = hands.current.get(e.pointerId)
    hands.current.delete(e.pointerId)
    if (hands.current.size === 0) {
      globe.current?.release()
      if (turning.current) o.held?.(false)
    }
    if (!before || turning.current || e.type !== 'pointerup') return
    const { x, y } = spot(e)
    o.tap(x, y)
  }
  return {
    onPointerDown(e: PointerEvent) {
      if (e.button !== 0) return
      if (hands.current.size === 0) turning.current = false
      hands.current.set(e.pointerId, spot(e))
    },
    onPointerMove(e: PointerEvent) {
      const here = spot(e)
      const before = hands.current.get(e.pointerId)
      if (!before) return o.over?.(e.pointerType === 'touch' ? null : here)
      const [dx, dy] = [here.x - before.x, here.y - before.y]
      if (!turning.current) {
        if (Math.hypot(dx, dy) < 5) return
        turning.current = true
        e.currentTarget.setPointerCapture(e.pointerId)
        globe.current?.hold()
        o.held?.(true)
        o.over?.(null)
      }
      const other = [...hands.current].find(([id]) => id !== e.pointerId)?.[1]
      hands.current.set(e.pointerId, here)
      if (!other) globe.current?.turn(dx, dy, (here.t - before.t) / 1000)
      else if (o.zooms) {
        const apart = (p: Spot) => Math.max(20, Math.hypot(p.x - other.x, p.y - other.y))
        globe.current?.zoom(apart(here) / apart(before))
      }
    },
    onPointerUp: up,
    onPointerCancel: up,
    onPointerLeave: () => o.over?.(null),
  }
}
