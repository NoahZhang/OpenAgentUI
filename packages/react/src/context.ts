import type { PropMeta } from '@openagentui/core'
import { type ComponentType, createContext, type ReactNode, useContext, useEffect, useState } from 'react'
import { type Format, formatIn } from './format.ts'
import type { Surface } from './surface.ts'
import { componentWords, type Words } from './words/index.ts'

/** What a component receives besides its own props. */
export interface PartExtras {
  /** Props whose data has not arrived. */
  $pending?: string[]
  /** Why this component has nothing to show. */
  $error?: string
  /** Where the values came from, per prop. */
  $meta?: Record<string, PropMeta>
  /** Its own element id in the store of the surface. */
  $id?: string
  /** Child element ids, for layouts that treat children differently. */
  $kids?: string[]
  /**
   * How often news has changed this: data that was there before and has been read again. What people do does not count.
   * So a component can point out that something has happened, and keeps quiet while somebody moves a slider.
   */
  $news?: number
  children?: ReactNode
}

export type Parts = Record<string, ComponentType<any>>

export const SurfaceContext = createContext<{ surface: Surface; parts: Parts } | null>(null)

export function useSurface(): Surface {
  const view = useContext(SurfaceContext)
  if (!view) throw new Error('Use this inside <LiveSurface>')
  return view.surface
}

/** What components say by themselves, in the language of the catalog. */
export const useWords = (): Words => componentWords(useSurface().language)

/** Numbers and times the way people write them in the language of the catalog. */
export const useFormat = (): Format => formatIn(useSurface().language)

/**
 * What a prop says to look up, see ComponentSpec.lookup. The search has usually been under way
 * since the prop was written. Undefined until there is an answer.
 */
export function useLookup(
  name: `$${string}`,
  find: string | undefined,
): { value: unknown } | { error: string } | undefined {
  const surface = useSurface()
  const [found, setFound] = useState<{ find: string; result: { value: unknown } | { error: string } }>()
  useEffect(() => {
    if (!find) return
    let wanted = true
    surface.lookup(name, find).then((result) => wanted && setFound({ find, result }))
    return () => {
      wanted = false
    }
  }, [surface, name, find])
  return found && found.find === find ? found.result : undefined
}
