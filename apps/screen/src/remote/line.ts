import { useCallback, useEffect, useRef, useState } from 'react'
import type { Board, Errand, FromPhone, ToPhone, View } from '../../shared/remote.ts'
import { paced } from './paced.ts'

export type State = 'new' | 'connecting' | 'here' | 'away' | 'lost' | 'unknown'
/** What this phone shows to get in again. */
const TOKEN = 'openagentui-remote'

/** What a phone is called on the screen, so that somebody knows which one it is. */
export function nameOf(agent: string): string {
  return /iPad|Macintosh.*Mobile/.test(agent)
    ? 'iPad'
    : (['iPhone', 'Android'].find((name) => agent.includes(name)) ?? 'Browser')
}

const LATEST = 8000

/** What was read from the screen. It stands behind the #, so it was never sent anywhere, and works once. */
let code = location.hash.slice(1)
// It does not stay in the history of this phone either.
if (code) history.replaceState(null, '', location.pathname + location.search)

/** The line to the screen, through the server. */
export function useLine() {
  const [state, setState] = useState<State>('connecting')
  const [board, setBoard] = useState<Board | null>(null)
  const [looks, setLooks] = useState<Readonly<Record<string, string>>>({})
  const line = useRef<(m: FromPhone) => void>(() => {})
  const listeners = useRef(new Set<(view: View) => void>())
  useEffect(() => {
    const token = localStorage.getItem(TOKEN) ?? undefined
    let first: FromPhone | null = code
      ? { t: 'pair', code, name: nameOf(navigator.userAgent), ...(token ? { token } : {}) }
      : token
        ? { t: 'phone', token }
        : null
    if (!first) return setState('new')

    let socket: WebSocket
    let again: ReturnType<typeof setTimeout> | undefined
    let [over, wait] = [false, 500]
    const connect = () => {
      clearTimeout(again)
      socket = new WebSocket(new URL('./remote', location.href.replace(/^http/, 'ws')))
      socket.onopen = () => socket.send(JSON.stringify(first))
      socket.onmessage = ({ data }) => {
        const m: ToPhone = JSON.parse(data)
        wait = 500
        switch (m.t) {
          case 'paired':
            code = ''
            localStorage.setItem(TOKEN, m.token)
            first = { t: 'phone', token: m.token }
            return
          case 'unknown':
            over = true
            code = ''
            // Another tab may have read a newer code meanwhile.
            if (first?.t === 'phone' && localStorage.getItem(TOKEN) === first.token) localStorage.removeItem(TOKEN)
            return setState('unknown')
          case 'board':
            setBoard(m.board)
            return setState('here')
          case 'look':
            return setLooks((all) => ({ ...all, [m.id]: m.look }))
          case 'view':
            for (const listen of listeners.current) listen(m.view)
            return
          case 'away':
            return setState('away')
        }
      }
      socket.onclose = () => {
        if (over) return
        setState((now) => (now === 'connecting' ? now : 'lost'))
        again = setTimeout(connect, wait)
        wait = Math.min(wait * 2, LATEST)
      }
    }
    connect()
    // A phone that was in a pocket has lost the line, and nobody wants to wait when it comes out.
    const seen = () => {
      if (document.visibilityState === 'visible' && socket.readyState === WebSocket.CLOSED && !over) connect()
    }
    document.addEventListener('visibilitychange', seen)
    line.current = (m) => {
      if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(m))
    }
    return () => {
      over = true
      clearTimeout(again)
      document.removeEventListener('visibilitychange', seen)
      socket.close()
    }
  }, [])
  const [say] = useState(() => paced((errand: Errand) => line.current({ t: 'do', errand })))
  const onView = useCallback((listen: (view: View) => void) => {
    const { current } = listeners
    current.add(listen)
    return () => void current.delete(listen)
  }, [])
  return { state, board, looks, say, onView }
}
