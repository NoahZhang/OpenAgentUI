import { WriterError } from '@openagentui/core'

/** What to tell people, by what went wrong. */
export interface Trouble {
  key: string
  balance: string
  request: string
  busy: string
  offline: string
}

const PAUSES = [600, 1800] // before trying a busy service again

/** Sends JSON to a model service. What goes wrong comes with a message for people, and the service's own words as its cause. */
export async function post(
  url: string,
  o: { key?: string; body: object; trouble: Trouble; signal: AbortSignal },
): Promise<Response> {
  for (let i = 0; ; i++) {
    let response: Response
    try {
      response = await fetch(url, {
        method: 'POST',
        signal: o.signal,
        headers: { 'content-type': 'application/json', ...(o.key ? { authorization: `Bearer ${o.key}` } : {}) },
        body: JSON.stringify(o.body),
      })
    } catch (err) {
      if (o.signal.aborted) throw err
      throw new WriterError(o.trouble.offline, { cause: err })
    }
    if (response.ok && response.body) return response
    const reason = new Error(`${response.status} ${explain(await response.text().catch(() => ''))}`)
    if (response.status === 401 || response.status === 403) throw new WriterError(o.trouble.key, { cause: reason })
    if (response.status === 402) throw new WriterError(o.trouble.balance, { cause: reason })
    if (response.status !== 429 && response.status < 500) throw new WriterError(o.trouble.request, { cause: reason })
    if (i >= PAUSES.length) throw new WriterError(o.trouble.busy, { cause: reason })
    await pause(PAUSES[i], o.signal)
  }
}

/** Most services wrap the reason in JSON. */
function explain(body: string): string {
  try {
    const { error, message } = JSON.parse(body)
    return String(error?.message ?? message ?? error ?? body).slice(0, 500)
  } catch {
    return body.slice(0, 500)
  }
}

function pause(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((done, stop) => {
    const timer = setTimeout(done, ms)
    signal.addEventListener('abort', () => (clearTimeout(timer), stop(signal.reason)), { once: true })
  })
}
