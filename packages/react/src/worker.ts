import { loadEngine } from '@openagentui/core'
import { hostRuntime } from './host.ts'
import type { Envelope, FromRuntime, ToRuntime } from './protocol.ts'

// Programs run in an engine of their own and reach nothing of this. Taking the network away
// from the worker as well means that even a hole in the engine would hardly lead anywhere.
const scope = self as unknown as Record<string, unknown>
const replace = (name: string, value: unknown) => {
  try {
    Object.defineProperty(scope, name, { value, configurable: false, writable: false })
  } catch {
    scope[name] = value
  }
}
for (const name of [
  'fetch',
  'XMLHttpRequest',
  'WebSocket',
  'EventSource',
  'WebTransport',
  'indexedDB',
  'caches',
  'BroadcastChannel',
])
  replace(name, undefined)

// Some bundlers, such as the one of Next.js, load the rest of this worker with this function.
// So it stays, for files of this site.
const load = scope.importScripts as ((...urls: string[]) => void) | undefined
if (load)
  replace('importScripts', (...urls: string[]) => {
    const files = urls.map((url) => new URL(url, self.location.href))
    const other = files.find((file) => file.origin !== self.location.origin)
    if (other) throw new Error(`${other.origin} is not where this worker is from`)
    load(...files.map(String))
  })

const hosts = new Map<number, (m: ToRuntime) => void>()
self.onmessage = ({ data: { id, m } }: MessageEvent<Envelope<ToRuntime>>) => {
  // If the engine cannot run in here, for example because this file came with a policy of its own,
  // it may still do so in the page.
  if (m.t === 'init')
    loadEngine().catch((err) =>
      self.postMessage({ id, m: { t: 'broken', why: String(err) } } satisfies Envelope<FromRuntime>),
    )
  let host = hosts.get(id)
  if (!host) hosts.set(id, (host = hostRuntime((m) => self.postMessage({ id, m } satisfies Envelope<FromRuntime>))))
  host(m)
  if (m.t === 'close') hosts.delete(id)
}
