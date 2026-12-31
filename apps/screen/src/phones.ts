import type { Surface } from '@openagentui/react'
import { useEffect, useRef, useState } from 'react'
import type { Board, Errand, FromWall, Invitation, Phone, ToWall, View } from '../shared/remote.ts'

/** Phones that say what this screen should do. */
export interface Phones {
  /** All that belong to it, also when they are not open right now. */
  list: readonly Phone[]
  drop(id: string): void
  /** Lets one more in. */
  invite(): Promise<Invitation>
  /** Nobody waits with that code any more. */
  over(code: string): void
}

/** What this page is called when a phone belongs to it. Only the server gets to know. */
const NAME = 'wall'
const made = () =>
  btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(18))))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
let own: string | undefined
/**
 * The same after a reload, and also when the browser was closed, as nobody wants to pair a phone again every morning.
 * With `again`, another page has this one already, such as in a second window.
 */
function nameOfThis(again = false): string {
  try {
    if (!again) own ??= sessionStorage.getItem(NAME) ?? localStorage.getItem(NAME) ?? undefined
    else own = undefined
    own ??= made()
    sessionStorage.setItem(NAME, own)
    if (!localStorage.getItem(NAME)) localStorage.setItem(NAME, own)
  } catch {
    own ??= made() // nothing may be kept here, so it is good until the page is closed
  }
  return own
}

/** Milliseconds between two things that are said about the screen, and between two looks at its camera. */
const PACE = 120
const LOOKS = 90
const LATEST = 15_000

/** Null where phones cannot reach the server. */
export function usePhones({
  on,
  language,
  surface,
  describe,
  looks,
  view,
  act,
}: {
  on: boolean
  language: string
  surface: Surface | null
  /** All that a phone has to know right now. */
  describe: () => Board
  /** Small images of the pictures that are kept. */
  looks: readonly { id: string; look?: string }[]
  /** Where the scene is looked at from, if that can be said. */
  view: () => View | undefined
  act: (errand: Errand) => void
}): Phones | null {
  const [list, setList] = useState<readonly Phone[]>([])
  const now = useRef({ describe, looks, view, act })
  now.current = { describe, looks, view, act }
  const line = useRef<{ tell(): void; say(m: FromWall): void }>(undefined)
  useEffect(() => {
    if (!on) return
    let socket: WebSocket
    let [closed, wait] = [false, 1000]
    /** Whether anybody hears it. Without a phone, nothing is said. */
    let here = false
    let [said, seen] = ['', '']
    const shown = new Map<string, string>()
    let planned: ReturnType<typeof setTimeout> | undefined
    let again: ReturnType<typeof setTimeout> | undefined
    const say = (m: FromWall) => {
      if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(m))
    }
    const send = () => {
      planned = undefined
      if (!here) return
      const board = now.current.describe()
      const text = JSON.stringify(board)
      if (text !== said) say({ t: 'board', board })
      said = text
      for (const { id, look } of now.current.looks) {
        if (!look || shown.get(id) === look) continue
        shown.set(id, look)
        say({ t: 'look', id, look })
      }
    }
    const tell = () => {
      if (here) planned ??= setTimeout(send, PACE)
    }
    const watch = setInterval(() => {
      const view = here && now.current.view()
      if (!view) return
      const round = Object.fromEntries(Object.entries(view).map(([k, n]) => [k, Math.round(n * 100) / 100]))
      const text = JSON.stringify(round)
      if (text !== seen) say({ t: 'view', view: round })
      seen = text
    }, LOOKS)
    const connect = () => {
      socket = new WebSocket(new URL('./remote', location.href.replace(/^http/, 'ws')))
      socket.onopen = () => say({ t: 'wall', id: nameOfThis() })
      socket.onmessage = ({ data }) => {
        const m: ToWall = JSON.parse(data)
        wait = 1000
        if (m.t === 'taken') return say({ t: 'wall', id: nameOfThis(true) })
        if (m.t === 'do') return now.current.act(m.errand)
        setList(m.phones)
        const before = here
        here = m.phones.some((phone) => phone.here)
        if (!before && here) {
          said = seen = ''
          send()
        }
      }
      socket.onclose = () => {
        here = false
        shown.clear()
        setList((all) => all.map((phone) => ({ ...phone, here: false })))
        if (closed) return
        again = setTimeout(connect, wait)
        wait = Math.min(wait * 2, LATEST)
      }
    }
    connect()
    line.current = { tell, say }
    return () => {
      closed = true
      clearTimeout(planned)
      clearTimeout(again)
      clearInterval(watch)
      socket.close()
      line.current = undefined
    }
  }, [on])
  // Whatever is drawn anew may be something that a phone shows.
  useEffect(() => line.current?.tell())
  useEffect(() => surface?.store.watch(() => line.current?.tell()), [surface])

  const [methods] = useState(() => {
    const call = async (path: string, body: unknown, language: string) => {
      const response = await fetch(`./api/remote${path}?lang=${language}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      })
      const said = await response.json().catch(() => null)
      if (!response.ok) throw new Error(said?.error ?? `${response.status}`)
      return said
    }
    return { call }
  })
  if (!on) return null
  return {
    list,
    drop: (phone) => line.current?.say({ t: 'drop', phone }),
    invite: () => methods.call('', { wall: nameOfThis() }, language),
    over: (code) => void methods.call('/over', { code }, language).catch(() => {}),
  }
}
