import type { Conversation, ConversationPort, Step } from '@openagentui/core'
import { CHAT } from '../../shared/catalog.ts'
import type { Language } from '../common/language.tsx'
import { localPort, remotePort } from '../common/port.ts'

export interface ThreadEntry {
  id: string
  /** What was asked first. */
  title: string
}

/** Where the chats are kept: on a server, or in this page for as long as it is open. */
export interface Threads {
  list(): Promise<ThreadEntry[]>
  open(id: string): ConversationPort
  remove(id: string): Promise<void>
}

/** crypto.randomUUID() is not there on addresses without https. */
export const newId = () =>
  [...crypto.getRandomValues(new Uint8Array(10))].map((b) => b.toString(36).padStart(2, '0')).join('')

export function serverThreads(language: Language): Threads {
  const call = async (path: string, method = 'GET') => {
    const response = await fetch(`./api/chats${path}?lang=${language}`, { method })
    if (!response.ok) throw new Error(`${method} ${response.status}`)
    return response.json()
  }
  return {
    list: async () => (await call('')).chats,
    open: (id) => remotePort('chat', id, language),
    remove: async (id) => void (await call(`/${id}`, 'DELETE')),
  }
}

export function pageThreads(language: Language, first?: { id: string; steps: readonly Step[] }): Threads {
  const all = new Map<string, Conversation>()
  const open = (id: string, steps?: readonly Step[]) => {
    const talk = all.get(id) ?? localPort(CHAT, language, steps)
    all.set(id, talk)
    return talk
  }
  if (first) open(first.id, first.steps)
  return {
    list: async () =>
      [...all]
        .filter(([, talk]) => talk.steps.length > 0)
        .map(([id, talk]) => ({ id, title: talk.steps[0].ask }))
        .toReversed(),
    open: (id) => open(id),
    remove: async (id) => {
      all.get(id)?.stop()
      all.delete(id)
    },
  }
}
