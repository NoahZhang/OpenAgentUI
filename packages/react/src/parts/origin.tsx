import { Tooltip } from '@astryxdesign/core/Tooltip'
import type { FieldSpec, Page, PropMeta } from '@openagentui/core'
import { type ReactNode, useCallback, useSyncExternalStore } from 'react'
import { useSurface, useWords } from '../context.ts'
import { formatIn } from '../format.ts'
import type { Surface } from '../surface.ts'
import { componentWords, type Words } from '../words/index.ts'

/**
 * Where a number came from. Quiet when a number is what it seems. Speaks up in three cases: a
 * number that mixes data with what someone set on screen, a number the model wrote down itself,
 * and one from the web. `also` takes what the component was given besides, to name the pages
 * behind that as well.
 */
export function OriginMark({ meta, also }: { meta?: PropMeta; also?: Record<string, PropMeta> }) {
  const surface = useSurface()
  const words = useWords()
  const pages = pagesIn(meta, ...Object.values(also ?? {}))
  return (
    <>
      {meta?.origin === 'estimate' && meta.from?.length ? (
        <Tooltip content={<Source meta={meta} />}>
          {/* biome-ignore lint/a11y/noNoninteractiveTabindex: the keyboard has to reach the explanation */}
          <span className="oaui-mark" tabIndex={0}>
            {words.estimate}
          </span>
        </Tooltip>
      ) : meta?.origin === 'literal' && surface.marksUnsourced ? (
        <Tooltip content={words.unsourcedHow}>
          {/* biome-ignore lint/a11y/noNoninteractiveTabindex: the keyboard has to reach the explanation */}
          <span className="oaui-mark" data-tone="warn" tabIndex={0}>
            {words.unsourced}
          </span>
        </Tooltip>
      ) : null}
      <WebMark pages={pages} />
    </>
  )
}

/** Numbers of the web pages behind values. */
export const pagesIn = (...metas: (PropMeta | undefined)[]) => [
  ...new Set(
    metas
      .flatMap((m) => m?.from ?? [])
      .filter((k) => k.startsWith('web:'))
      .map((k) => Number(k.slice(4))),
  ),
]

/**
 * Names the website something was found on, and opens the page. With children, those are the
 * link. `plain` is for places that can be pressed themselves.
 */
export function WebMark({
  pages,
  wrong,
  plain,
  children,
}: {
  pages: number[]
  wrong?: boolean
  plain?: boolean
  children?: ReactNode
}) {
  const surface = useSurface()
  const words = useWords()
  const read = () => pages.map((n) => surface.page(n)?.url).join(' ')
  useSyncExternalStore(surface.onRead, read, read)
  const known = pages.map((n) => surface.page(n)).filter((p) => p !== undefined)
  if (known.length === 0) return children
  const [first] = known
  const name = wrong ? (
    words.notThere
  ) : (
    <>
      <span>{site(first)}</span>
      {known.length > 1 ? words.andOthers(known.length) : null}
    </>
  )
  const look = { className: children ? 'oaui-from' : 'oaui-web', 'data-tone': wrong ? 'warn' : undefined }
  const titles = words.list(known.map((p) => cited(p, words)))
  return (
    <Tooltip content={wrong ? words.notThereHow(titles) : titles}>
      {known.length === 1 && !plain ? (
        <a {...look} href={first.url} target="_blank" rel="noopener noreferrer">
          {children ?? name}
        </a>
      ) : (
        <span {...look} tabIndex={plain ? undefined : 0}>
          {children ?? name}
        </span>
      )}
    </Tooltip>
  )
}

const site = (p: Page) => p.site ?? p.url.split('/')[2]
const cited = (p: Page, words: Words) => words.page(p.title, site(p), p.date)

/** A number may stay the same for hours while it is read again and again. This keeps the time right. */
function Source({ meta }: { meta: PropMeta }) {
  const surface = useSurface()
  const words = useWords()
  const read = () => describeOrigin(surface, meta)
  const source = useSyncExternalStore(surface.onRead, read, read)
  if (meta.origin === 'data' || meta.origin === 'web') return words.from(source)
  return meta.origin === 'derived' ? words.computed(source) : words.estimated(source)
}

/** The data and the pages behind a value, in words. */
export function describeOrigin(surface: Surface, meta: PropMeta): string {
  const words = componentWords(surface.language)
  const parts = surface.explain(meta.from).map((r) => {
    const label = surface.catalog.sources?.[r.source]?.label ?? r.source
    return words.read(label, r.rows, formatIn(surface.language).time(r.at))
  })
  for (const n of pagesIn(meta)) if (surface.page(n)) parts.push(cited(surface.page(n)!, words))
  return parts.length ? words.list(parts) : words.data
}

/** Shows where a value came from when somebody points at it. */
export function Sourced({ meta, children }: { meta?: PropMeta; children: ReactNode }) {
  if (!meta?.from?.length) return <>{children}</>
  return (
    <Tooltip content={<Source meta={meta} />} hasHoverIndication={false}>
      <span>{children}</span>
    </Tooltip>
  )
}

/** Look up what people call a field, from the data source the rows came from. */
export function useField(meta?: PropMeta): (key: string) => FieldSpec<string> | undefined {
  const { catalog } = useSurface()
  const sources = [...new Set((meta?.from ?? []).map((k) => k.slice(0, k.indexOf('?'))))].join()
  // The same function as long as the rows come from the same place.
  return useCallback(
    (key) => {
      for (const s of sources.split(',')) {
        const f = catalog.sources?.[s]?.fields[key]
        if (f) return f
      }
      return undefined
    },
    [catalog, sources],
  )
}
