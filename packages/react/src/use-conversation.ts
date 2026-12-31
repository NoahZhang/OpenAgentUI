import type { AskOptions, ConversationPort } from '@openagentui/core'
import { useEffect, useMemo, useSyncExternalStore } from 'react'
import { Talk, type TalkOptions, type TalkState } from './talk.ts'

export interface Conversing {
  ask(text: string, options?: AskOptions): void
  stop(): void
  /** Take back the last step. */
  undo(): void
  /** Answer the last request again. */
  retry(options?: AskOptions): void
  /** Ask something else at step `number`. What came after it is gone. */
  edit(number: number, text: string, options?: AskOptions): void
  /** On a screen: show a document that was changed by hand, without a model, as step `number`. See ConversationPort. */
  change(number: number, source: string, what: string): void
  /** What changes with every word, so it causes no redraw: `raw.text`, `raw.program`, `raw.updates`. */
  raw: Talk
}

/** For one interface that every request changes: hand `surface` to <LiveSurface>. */
export type Screen = Omit<TalkState, 'messages'> & Conversing
/** For a thread of answers: each of the `messages` has a surface of its own. */
export type Chat = Omit<TalkState, 'surface' | 'pages'> & Conversing

function useTalk(port: ConversationPort, options: TalkOptions): TalkState & Conversing {
  // biome-ignore lint/correctness/useExhaustiveDependencies: later options are handed over below
  const talk = useMemo(() => new Talk(port, options), [port])
  talk.options = options
  useEffect(() => talk.follow(), [talk])
  const state = useSyncExternalStore(talk.subscribe, talk.snapshot, talk.snapshot)
  const { ask, stop, undo, retry, edit, change } = talk
  return { ...state, ask, stop, undo, retry, edit, change, raw: talk }
}

/** Connects a conversation to one interface and keeps track of what is going on. */
export const useConversation = (port: ConversationPort, options: TalkOptions): Screen => useTalk(port, options)

/** Connects a conversation with `mode: 'chat'` to a thread of messages. */
export const useChat = (port: ConversationPort, options: TalkOptions): Chat => useTalk(port, options)
