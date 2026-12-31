import type { Surface } from '@openagentui/react'

/** Is over at once when nobody waits for it any more, and leaves nothing behind. */
export const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((done) => {
    const over = () => {
      clearTimeout(timer)
      signal?.removeEventListener('abort', over)
      done()
    }
    const timer = setTimeout(over, signal?.aborted ? 0 : ms)
    signal?.addEventListener('abort', over)
  })

/** Resolves once the program is at work and has all its data, or nobody waits for it any more. */
export async function drawn(surface: Surface, signal: AbortSignal) {
  await surface.caughtUp()
  while (!signal.aborted && waits(surface)) await sleep(60, signal)
}

const waits = (surface: Surface, id = 'root'): boolean => {
  const node = surface.store.get(id)
  if (!node) return false
  return Boolean(node.props.$pending) || node.props.kind === 'pending' || node.kids.some((kid) => waits(surface, kid))
}
