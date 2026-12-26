import { Skeleton } from '@astryxdesign/core/Skeleton'
import { useEffect, useMemo, useRef, useState } from 'react'
import { type PartExtras, useLookup, useWords } from '../context.ts'
import { ALLOWED, framePage, LEFT, SANDBOX } from '../frame-page.ts'

/** What the app answers when a component looks for "$pictures". The first that loads is shown. */
export interface Picture {
  url: string
  /** A smaller version, for where the whole one is not needed. */
  thumbnail?: string
  alt?: string
  width?: number
  height?: number
  /** Where it is from: the page it was found on, and whom to name. */
  page?: string
  credit?: string
}

const RATIO = { wide: 16 / 9, square: 1, tall: 3 / 4 } as const

export function Image({
  src,
  find,
  alt,
  caption,
  ratio,
  $pending,
  $error,
}: {
  src?: string
  find?: string
  alt?: string
  caption?: string
  ratio?: keyof typeof RATIO
} & PartExtras) {
  const words = useWords()
  const answer = useLookup('$pictures', src ? undefined : find)
  const [failed, setFailed] = useState<readonly string[]>([])
  const found = answer && 'value' in answer ? pictures(answer.value) : []
  const picture = src ? { url: src } : found.find((p) => !failed.includes(p.url))
  const waiting = $pending?.length || (!src && find && !answer)
  const shape = ratio
    ? RATIO[ratio]
    : picture && 'width' in picture && picture.width && picture.height
      ? undefined
      : 16 / 9
  const about = alt ?? caption ?? picture?.alt ?? find ?? ''
  const { page, credit } = (picture ?? {}) as Partial<Picture>
  return (
    <figure className="oaui-image">
      {waiting ? (
        <div style={{ aspectRatio: shape ?? 16 / 9 }} role="status" aria-label={words.searching}>
          <Skeleton height="100%" />
        </div>
      ) : picture && !failed.includes(picture.url) ? (
        <img
          key={picture.url}
          src={picture.url}
          alt={about}
          width={(picture as Picture).width}
          height={(picture as Picture).height}
          style={{ aspectRatio: shape }}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setFailed([...failed, picture.url])}
        />
      ) : (
        <div className="oaui-problem" title={$error ?? (answer && 'error' in answer ? answer.error : undefined)}>
          {words.noPicture}
        </div>
      )}
      {caption || credit ? (
        <figcaption>
          {caption}
          {credit ? (
            <span className="oaui-dim">
              {page && /^https?:\/\//i.test(page) ? (
                <a href={page} target="_blank" rel="noopener noreferrer">
                  {credit}
                </a>
              ) : (
                credit
              )}
            </span>
          ) : null}
        </figcaption>
      ) : null}
    </figure>
  )
}

/** Whatever the app gave back: one picture, a list of them, or just an address. */
function pictures(value: unknown): Picture[] {
  return [value]
    .flat()
    .map((p) => (typeof p === 'string' ? { url: p } : (p as Picture)))
    .filter((p) => typeof p?.url === 'string' && /^(https?:\/\/|data:image\/|blob:|\/)/i.test(p.url))
}

/** A whole HTML page the model wrote, in a frame that reaches nothing. */
export function Frame({
  title,
  height = 420,
  code,
  lines,
}: { title?: string; height?: number; code?: string; lines?: number } & PartExtras) {
  const words = useWords()
  const frame = useRef<HTMLIFrameElement>(null)
  const [left, setLeft] = useState(false)
  const name = title ?? words.frame
  const page = useMemo(() => code && framePage(code, name), [code, name])
  // biome-ignore lint/correctness/useExhaustiveDependencies: another page starts from the beginning
  useEffect(() => setLeft(false), [page])
  useEffect(() => {
    const listen = (e: MessageEvent) =>
      e.data === LEFT && e.source !== null && e.source === frame.current?.contentWindow && setLeft(true)
    addEventListener('message', listen)
    return () => removeEventListener('message', listen)
  }, [])
  const size = Math.min(900, Math.max(120, height))
  return (
    <figure className="oaui-frame">
      {title ? <figcaption>{title}</figcaption> : null}
      {page && !left ? (
        <iframe
          key={page}
          ref={frame}
          title={name}
          srcDoc={page}
          sandbox={SANDBOX}
          allow={ALLOWED}
          referrerPolicy="no-referrer"
          style={{ height: size }}
        />
      ) : (
        <div className="oaui-problem" style={{ height: size }}>
          {left ? words.broken : words.writing(lines ?? 0)}
        </div>
      )}
    </figure>
  )
}
