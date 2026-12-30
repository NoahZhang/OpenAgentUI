# Chat apps

[简体中文](zh-CN/chat.md)

In a chat, most of an answer is text. Where something is easier to see, to compare, to adjust or to try out than to read, the model puts an interactive piece right there. A simple question gets a short answer without any.

`examples/city` has a complete chat page, with a list of chats, editing, web search and settings: run `npm start` and open http://localhost:8080. The code is in [`examples/city/src/chat`](../examples/city/src/chat). How to choose a model and connect your own data is the same [as for the big screen](big-screen.md#models-data-and-the-map).

## The two halves

A `Conversation` with `mode: 'chat'` holds one chat. It calls the model, compiles what comes back, reads data ahead of time, repairs mistakes and keeps the history. It runs on a server, or in the page itself for demos.

```ts
import { Conversation, defineCatalog, systemPrompt } from '@openagentui/core'
import { checkInThread, openaiWriter } from '@openagentui/server'
import { catalog } from './catalog.ts'
import { readBooks } from './data.ts'

export const talk = new Conversation({
  mode: 'chat',
  catalog,
  system: systemPrompt({
    mode: 'chat',
    catalog: defineCatalog(catalog),
    purpose: 'People who run a bookshop ask here.',
  }),
  read: readBooks,
  write: openaiWriter({ baseURL: 'https://models.example.com/v1', model: 'its name', key: process.env.MODEL_API_KEY }),
  check: checkInThread,
})
```

`check: checkInThread` tries a finished answer out in a thread of its own, so that a program that never ends holds up nobody else.

`useChat` connects the page to it, here or at the other end of a WebSocket:

```tsx
import { type ConversationPort } from '@openagentui/core'
import { LiveSurface, useChat } from '@openagentui/react'
import { catalog } from './catalog.ts'

export function Messages({ connection }: { connection: ConversationPort }) {
  const chat = useChat(connection, { catalog })
  return (
    <>
      {chat.messages.map((m) => (
        <article key={`${m.number} ${m.ask}`}>
          <h2>{m.ask}</h2>
          <LiveSurface surface={m.surface} />
          {m.failed ? <p>{m.failed}</p> : null}
        </article>
      ))}
      <p role="status">{chat.doing ?? chat.notice}</p>
    </>
  )
}
```

## What there is to show

| In `chat`    | Meaning                                                                              |
| ------------ | ------------------------------------------------------------------------------------ |
| `messages`   | Questions with their answers, in order                                               |
| `phase`      | `connecting`, `idle`, `thinking` (nothing written yet) or `writing`                  |
| `doing`      | What the model is looking up right now, such as `Searching “offshore wind”`          |
| `notice`     | Something people should know: a failure, a repair, a lost connection                 |
| `unanswered` | A question that was stopped before the first word. Put it back where it was typed    |
| `hints`      | Prepared questions that fit now                                                      |
| `open`       | Whether anything can be asked, or only the prepared questions                        |
| `app`        | Whatever your server sends along: the name of the user, settings, the catalog itself |

| In a message           | Meaning                                                             |
| ---------------------- | ------------------------------------------------------------------- |
| `number`, `ask`        | Its place, counted from 1, and the question                         |
| `surface`              | Draws the answer, while it is written and afterwards                |
| `live`                 | It is being written                                                 |
| `source`               | The answer as it was written, once it is finished. Undefined before |
| `pages`                | Web pages it refers to                                              |
| `lookups`              | What was looked up for it                                           |
| `reads`                | Which data it uses. Known before the first of it can be drawn       |
| `thoughts`             | [What the model thought](#while-the-model-thinks) before it wrote   |
| `startedAt`, `firstAt` | When it was asked, and when the first word came                     |
| `failed`               | Why there is no answer                                              |

And what people can do: `ask(text)`, `stop()`, `retry()` for the last answer, `edit(number, text)` to change an earlier question, which replaces everything after it, and `undo()`.

When people stop an answer halfway, what is there stays. When a new try at the last answer fails, the old one comes back. When a changed question fails, so does everything it was to replace.

## While the model thinks

Many models think before they write, some for a minute or longer. Until then there is nothing of the answer to see, and the page looks stuck. With `thoughts: true` in the `Conversation`, every message has in `thoughts` what the model thinks, while it does:

```tsx
import type { ChatMessage } from '@openagentui/react'

export function Thoughts({ message }: { message: ChatMessage }) {
  const { thoughts, live, firstAt } = message
  if (!thoughts) return null
  return (
    <details open={live && firstAt === undefined}>
      <summary>What it thought</summary>
      <p style={{ whiteSpace: 'pre-wrap' }}>{thoughts}</p>
    </details>
  )
}
```

- Show it as plain text, apart from the answer. Nothing in it was checked.
- It is not kept. Whoever opens the page later only sees the answer.
- It is off by default, because the model may [give something away](security.md#what-is-left-to-you) there.
- Not every model [shows what it thinks](models.md#while-it-thinks). Then say at least how long it has been at it: `performance.now() - startedAt`. Answers from before the page was opened have no `startedAt` and no `firstAt`.

## The model knows what was set

When people have moved a slider to 45 and ask "is that realistic?", the model is told what the controls of the last answer are set to. It also knows what was said before, up to 60,000 characters (`memory`). To change an earlier answer, it writes only the difference, and the result is a new answer; the old one stays as it was.

## Staying at the end

Answers grow, and pieces of them shrink when a placeholder gives way. `useFollowEnd` keeps the end in sight until somebody scrolls up:

```tsx
import { useFollowEnd } from '@openagentui/react'
import type { ReactNode } from 'react'

export function Scroll({ children }: { children: ReactNode }) {
  const { box, content, away, toEnd } = useFollowEnd()
  return (
    <div ref={box} style={{ overflowY: 'auto' }}>
      <div ref={content}>{children}</div>
      {away ? (
        <button type="button" onClick={toEnd}>
          Go to the latest
        </button>
      ) : null}
    </div>
  )
}
```

There is also `stay()`, for when somebody opens something further up, such as what the model thought. The page then stays where it is, although there is more below.

## Many chats, kept for later

Return another conversation for every address, and give each a `store`:

```ts
import { createServer } from 'node:http'
import { Conversation, defineCatalog, type Step, type StepStore, systemPrompt } from '@openagentui/core'
import { checkInThread, openaiWriter, serveConversation } from '@openagentui/server'
import { catalog } from './catalog.ts'
import { readBooks } from './data.ts'

const system = systemPrompt({ mode: 'chat', catalog: defineCatalog(catalog) })
const write = openaiWriter({
  baseURL: 'https://models.example.com/v1',
  model: 'its name',
  key: process.env.MODEL_API_KEY,
})
const rows = new Map<string, Step[]>() // a table in your database

const storeOf = (id: string): StepStore => ({
  load: async () => rows.get(id) ?? [],
  add: async (number, step) => void rows.set(id, [...(rows.get(id) ?? []).slice(0, number - 1), step]),
  undo: async (number) => void rows.set(id, (rows.get(id) ?? []).slice(0, number - 1)),
})

const open = new Map<string, Conversation>()
const server = createServer()
serveConversation(server, {
  conversation: (request) => {
    const id = new URL(request.url!, 'http://x').searchParams.get('chat') ?? ''
    // Who is asking, and is this chat theirs? Look at request.headers, and return null to turn them away.
    if (!/^[\w-]{8,40}$/.test(id)) return null
    let talk = open.get(id)
    if (!talk) {
      talk = new Conversation({
        mode: 'chat',
        catalog,
        system,
        read: readBooks,
        write,
        check: checkInThread,
        store: storeOf(id),
      })
      open.set(id, talk)
    }
    return talk
  },
})
```

`talk.idle` says when nobody listens, nothing is being written and everything is in the store, so that it can be let go. Wait for `talk.saved()` before you close the database or delete a chat. Otherwise the last answer may be lost, or a deleted chat comes back. [`examples/city/server/store.ts`](../examples/city/server/store.ts) does the same with PostgreSQL.

Several windows on the same chat show the same thing. Everybody has their own sliders.

## Many answers on one page

Every message is a program of its own, in a sandbox of its own. They share one thread and one engine, so a long chat stays light, and drawings that move stand still while they are out of sight. Charts in sight are drawn first, the others when there is time. When one of them gets stuck, it is closed and the others are started again.

## Without the conversation

If you have a backend for your chat, keep it. Send `systemPrompt(…)` along, and draw every answer with [`<GeneratedUI>`](getting-started.md#draw-the-answers-of-a-chat-you-have). You then do without what the conversation adds: data that is read before the component is there, one repair after a mistake, and checking numbers from the web.
