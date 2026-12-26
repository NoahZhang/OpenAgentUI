import type { CatalogInput, Page } from '@openagentui/core'
import { useEffect, useMemo, useRef, useState } from 'react'
import { standardCatalog } from './catalog.ts'
import { Surface, type SurfaceOptions } from './surface.ts'
import { LiveSurface, type LiveSurfaceProps } from './view.tsx'

export interface GeneratedUIProps
  extends Omit<LiveSurfaceProps, 'surface'>,
    Pick<SurfaceOptions, 'query' | 'onAction' | 'onProblems' | 'onState' | 'onCrash' | 'limits' | 'locale' | 'worker'> {
  /** What the model wrote, as far as it has come. */
  source: string
  /** More of it is on its way. Without this, the text is taken as finished. */
  streaming?: boolean
  /** Which components, data and actions there are. The standard set by default. The model has to know the same. */
  catalog?: CatalogInput
  /** Web pages it may quote with [^3] or cite(52, 3). */
  pages?: readonly Page[]
}

/**
 * Draws what a model writes, while it writes it. Works with any backend: all it takes is the
 * text of the answer, which may grow. It is compiled and run away from the page, in a sandbox.
 */
export function GeneratedUI({
  source,
  streaming = false,
  catalog = standardCatalog,
  pages,
  parts,
  fill,
  empty,
  worker,
  ...options
}: GeneratedUIProps) {
  const latest = useRef(options)
  latest.current = options
  // A catalog written in place is a new one every time, and still the same.
  const print = JSON.stringify([catalog, options.limits, options.locale, worker])
  // biome-ignore lint/correctness/useExhaustiveDependencies: `print` stands for all of them
  const settings = useMemo(() => ({ catalog, worker, limits: options.limits, locale: options.locale }), [print])
  const [surface, setSurface] = useState<Surface | null>(null)

  useEffect(() => {
    const s = new Surface({
      ...settings,
      query: (name, params) =>
        latest.current.query?.(name, params) ?? Promise.reject(new Error('No data source is connected')),
      onAction: (name, params) => latest.current.onAction?.(name, params),
      onProblems: (list) => latest.current.onProblems?.(list),
      onState: (state) => latest.current.onState?.(state),
      onCrash: (reason) => latest.current.onCrash?.(reason),
    })
    setSurface(s)
    return () => s.close()
  }, [settings])

  useEffect(() => {
    if (pages) surface?.setPages(pages)
  }, [surface, pages])
  useEffect(() => surface?.write(source, !streaming), [surface, source, streaming])

  return surface ? <LiveSurface surface={surface} parts={parts} fill={fill} empty={empty} /> : empty
}
