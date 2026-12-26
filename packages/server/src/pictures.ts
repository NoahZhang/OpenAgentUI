import { WriterError } from '@openagentui/core'
import { serviceWords } from './words.ts'

/** What a component shows for "$pictures", see pictureSearch in @openagentui/react. */
export interface FoundPicture {
  url: string
  thumbnail?: string
  alt?: string
  width?: number
  height?: number
  page?: string
  credit?: string
}
export type PictureSearch = (words: string, signal?: AbortSignal) => Promise<FoundPicture[]>

export interface OpenverseOptions {
  /** How many to choose from. The first that loads is shown. */
  count?: number
  /** Openverse limits how often it may be asked without one. */
  token?: string
  baseURL?: string
  /** Of the messages people get when something goes wrong. "en" by default. */
  language?: string
}

/**
 * Finds pictures that may be used, with Openverse (openverse.org), which searches openly licensed
 * ones. Whom to name comes with each of them, and is shown below the picture.
 */
export function openversePictures(options: OpenverseOptions = {}): PictureSearch {
  const base = (options.baseURL ?? 'https://api.openverse.org').replace(/\/+$/, '')
  const words = serviceWords(options.language).pictures
  const known = new Map<string, FoundPicture[]>()
  return async (find, signal) => {
    const q = find.trim().slice(0, 200)
    const before = known.get(q)
    if (before) return before
    const address = `${base}/v1/images/?${new URLSearchParams({ q, page_size: String(options.count ?? 4), mature: 'false' })}`
    let response: Response
    try {
      response = await fetch(address, {
        headers: {
          'user-agent': 'OpenAgentUI',
          ...(options.token ? { authorization: `Bearer ${options.token}` } : {}),
        },
        signal: AbortSignal.any([AbortSignal.timeout(10_000), ...(signal ? [signal] : [])]),
      })
    } catch (err) {
      throw new WriterError(words.offline, { cause: err })
    }
    if (!response.ok)
      throw new WriterError(words.busy, { cause: new Error(`${response.status} ${response.statusText}`) })
    const { results = [] } = (await response.json()) as { results?: Found[] }
    const found = results.map(
      (r): FoundPicture => ({
        url: r.url,
        ...(r.thumbnail ? { thumbnail: r.thumbnail } : {}),
        alt: r.title ?? q,
        ...(r.width && r.height ? { width: r.width, height: r.height } : {}),
        ...(r.foreign_landing_url ? { page: r.foreign_landing_url } : {}),
        credit: [r.creator, r.license && `CC ${r.license.toUpperCase()}`.replace(/^CC (CC0|PDM)$/, '$1')]
          .filter(Boolean)
          .join(' · '),
      }),
    )
    if (known.size > 500) known.clear()
    known.set(q, found)
    return found
  }
}

interface Found {
  title?: string | null
  url: string
  thumbnail?: string
  width?: number | null
  height?: number | null
  creator?: string | null
  license?: string
  foreign_landing_url?: string
}
