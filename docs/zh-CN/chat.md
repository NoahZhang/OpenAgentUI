# 聊天应用

[English](../chat.md)

聊天时，回答的大部分是文字。有些内容看图更清楚，或者需要比较、调整、动手试，模型就在那里放一块能操作的界面。简单的问题只有简短的文字。

`examples/city` 里有一个完整的聊天页面，带聊天列表、修改问题、联网搜索和配置：运行 `npm start`，打开 http://localhost:8080 。代码在 [`examples/city/src/chat`](../../examples/city/src/chat)。选模型、接自己的数据，做法[和大屏一样](big-screen.md#模型数据和地图)。

## 分成两半

一个 `mode: 'chat'` 的 `Conversation` 就是一个聊天。它负责调用模型、编译回答、提前读数据、修正错误、保存记录。通常放在服务器上，做演示时也可以直接放在页面里。

```ts
import { Conversation, defineCatalog, systemPrompt } from '@openagentui/core'
import { checkInThread, openaiWriter } from '@openagentui/server'
import { catalog } from './catalog.ts'
import { readBooks } from './data.ts'

export const talk = new Conversation({
  mode: 'chat',
  catalog,
  system: systemPrompt({ mode: 'chat', catalog: defineCatalog(catalog), purpose: '在这里提问的是书店的员工。' }),
  read: readBooks,
  write: openaiWriter({ baseURL: 'https://models.example.com/v1', model: '它的名称', key: process.env.MODEL_API_KEY }),
  check: checkInThread,
})
```

`check: checkInThread` 让写完的回答在单独的线程里试运行，停不下来的程序就不会耽误别人。

页面用 `useChat` 接上它。它可以就在页面里，也可以在 WebSocket 的另一端：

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

## 有哪些内容可以显示

| `chat` 里的  | 含义                                                                      |
| ------------ | ------------------------------------------------------------------------- |
| `messages`   | 按顺序排列的问题和回答                                                    |
| `phase`      | `connecting` 连接中，`idle` 空闲，`thinking` 还没开始写，`writing` 正在写 |
| `doing`      | 模型正在查什么，例如：搜索「海上风电」                                    |
| `notice`     | 需要让用户知道的事：出错、修正、断线                                      |
| `unanswered` | 一个字还没写就被停下的问题。把它放回输入框                                |
| `hints`      | 现在可以问的预置问题                                                      |
| `open`       | 能不能自由提问，还是只能问预置的问题                                      |
| `app`        | 服务端附带的任何内容：用户名、配置，甚至登记表本身                        |

| 每条消息里的           | 含义                                  |
| ---------------------- | ------------------------------------- |
| `number`、`ask`        | 第几条（从 1 开始）和问题             |
| `surface`              | 用来画回答，写的时候和写完之后都用它  |
| `live`                 | 正在写                                |
| `source`               | 写完之后，回答的原文。写完之前没有    |
| `pages`                | 引用了哪些网页                        |
| `lookups`              | 为它查过什么                          |
| `reads`                | 用到了哪些数据，画出来之前就知道      |
| `thoughts`             | 模型动笔前[想了什么](#模型思考的时候) |
| `startedAt`、`firstAt` | 提问的时间，和写出第一个字的时间      |
| `failed`               | 没有回答的原因                        |

用户能做的有：`ask(text)` 提问，`stop()` 停下，`retry()` 重写最后一条回答，`edit(number, text)` 改前面的某个问题（它后面的内容会被替换），`undo()` 撤回。

写到一半停下，已经写的会留着。重写最后一条回答时如果失败了，原来的回答会回来。改前面的问题时如果失败了，要被替换的内容也都会回来。

## 模型思考的时候

很多模型动笔前要先思考，有的要想一分钟以上。这段时间里回答还没有任何内容，页面看起来像卡住了。在 `Conversation` 里写上 `thoughts: true`，每条消息的 `thoughts` 里就有模型正在想的内容，边想边更新：

```tsx
import type { ChatMessage } from '@openagentui/react'

export function Thoughts({ message }: { message: ChatMessage }) {
  const { thoughts, live, firstAt } = message
  if (!thoughts) return null
  return (
    <details open={live && firstAt === undefined}>
      <summary>思考过程</summary>
      <p style={{ whiteSpace: 'pre-wrap' }}>{thoughts}</p>
    </details>
  )
}
```

- 按纯文本显示，和回答分开。里面的内容没有核对过。
- 它不会保存。以后再打开页面，只看得到回答。
- 默认关闭，因为模型可能在里面[说出不该给人看的内容](security.md#要由你负责的)。
- 不是每个模型都会[给出思考内容](models.md#模型思考的时候)。没有的话，至少显示已经想了多久：`performance.now() - startedAt`。打开页面之前就有的回答，没有 `startedAt` 和 `firstAt`。

## 模型知道用户调了什么

用户把滑块拖到 45，再问「这现实吗？」，模型会知道上一条回答里各个控件现在的值。它也记得之前说过的话，最多 6 万个字符（`memory`）。要修改前面的回答时，它只写不同的部分，得到一条新的回答，原来那条不变。

## 一直停在最新内容

回答会越来越长，占位换成真正的内容时又会缩短。`useFollowEnd` 让末尾一直看得见，直到用户自己往上滚：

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
          回到最新
        </button>
      ) : null}
    </div>
  )
}
```

另外还有 `stay()`：用户展开上面的内容时调用它，例如思考过程。这样下面的内容变多了，页面也停在原处。

## 保存多个聊天

每个地址返回各自的对话，并给每个对话一个 `store`：

```ts
import { createServer } from 'node:http'
import { Conversation, defineCatalog, type Step, type StepStore, systemPrompt } from '@openagentui/core'
import { checkInThread, openaiWriter, serveConversation } from '@openagentui/server'
import { catalog } from './catalog.ts'
import { readBooks } from './data.ts'

const system = systemPrompt({ mode: 'chat', catalog: defineCatalog(catalog) })
const write = openaiWriter({
  baseURL: 'https://models.example.com/v1',
  model: '它的名称',
  key: process.env.MODEL_API_KEY,
})
const rows = new Map<string, Step[]>() // 实际使用时是数据库里的一张表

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
    // 是谁在问？这个聊天是不是他的？查看 request.headers，不允许就返回 null。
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

`talk.idle` 表示没有人在看，没有正在写的内容，该存的也都存好了，这时可以把它放掉。关闭数据库或删除聊天之前，先等 `talk.saved()`，否则最后的回答可能会丢，删掉的聊天也可能又出现。[`examples/city/server/store.ts`](../../examples/city/server/store.ts) 用 PostgreSQL 做了同样的事。

几个窗口打开同一个聊天，看到的内容一样。滑块各调各的。

## 一个页面上有很多回答

每条消息是一个独立的程序，有自己的沙箱。它们共用一个线程和一个引擎，所以聊得很长也不会变重。会动的图滚出屏幕后会停住。看得见的图表先画，其他的等有空再画。其中一个卡死时，只关掉它，其他的会重新启动。

## 不用这套对话

聊天的后端已经有了，就继续用。把 `systemPrompt(…)` 一起发给模型，每条回答用 [`<GeneratedUI>`](getting-started.md#已有聊天应用只画回答) 画出来。这样会少几样东西：组件出现之前就先读数据、出错后修正一次、核对网页上的数字。
