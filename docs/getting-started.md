# Getting started

[简体中文](zh-CN/getting-started.md)

There are two ways in. If you have a chat already, [draw its answers](#draw-the-answers-of-a-chat-you-have) with one component. If you are starting from nothing, [take the whole conversation](#a-chat-from-nothing), which also reads your data, searches the web, repairs mistakes and keeps the history.

You need React 19, and Vite, Next.js or [another bundler](#bundlers-and-frameworks) that knows workers. On the server you need Node.js 22.18 or later.

## Until the packages are on npm

They are not on npm yet, so `npm install` does not find the names that begin with `@openagentui`. Build them from this repository, in a folder next to your project:

```bash
git clone https://github.com/NoahZhang/OpenAgentUI.git
cd OpenAgentUI
npm install
npm run build:packages -- --pack
```

That makes three files in `release`. Install them in your project:

```bash
npm install ../OpenAgentUI/release/openagentui-core-0.1.0.tgz ../OpenAgentUI/release/openagentui-react-0.1.0.tgz ../OpenAgentUI/release/openagentui-server-0.1.0.tgz
```

In the commands further down, leave those names out. Everything else works as described.

## Draw the answers of a chat you have

```bash
npm install @openagentui/core @openagentui/react @astryxdesign/core @astryxdesign/theme-neutral
```

**1. Tell the model.** The instructions are made from the list of components, so they always fit what can be drawn. Send them as the system prompt, or add them to the one you have:

```ts
import { defineCatalog, systemPrompt } from '@openagentui/core'
import { standardCatalog } from '@openagentui/react/catalog'

export const system = systemPrompt({
  mode: 'chat',
  catalog: defineCatalog(standardCatalog),
  purpose: 'People ask here about anything.',
})
```

**2. Draw the text.** Hand over the answer as far as it has come, however it gets to your page:

```tsx
import '@astryxdesign/core/reset.css'
import '@astryxdesign/core/astryx.css'
import '@astryxdesign/theme-neutral/theme.css'
import '@openagentui/react/style.css'
import { Theme } from '@astryxdesign/core/theme'
import { neutralTheme } from '@astryxdesign/theme-neutral/built'
import { GeneratedUI } from '@openagentui/react'

export function Answer({ text, done }: { text: string; done: boolean }) {
  return (
    <Theme theme={neutralTheme}>
      <GeneratedUI source={text} streaming={!done} />
    </Theme>
  )
}
```

That is all. `text` may grow by a word or by a paragraph at a time. What the model wrote is compiled and run in a sandbox away from the page, and plain Markdown stays plain Markdown.

`<Theme>` belongs around the whole app and not around every answer; it is only here so that the example is complete. Your answers can also read data and ask for actions: give the same `catalog` to `systemPrompt` and to `GeneratedUI`, and pass `query` and `onAction`. See [Your own components, data and actions](catalog.md).

If buttons in the answers have the wrong size or colour of letters, a rule of your page is the reason, such as `button { font: inherit; color: inherit }`. Astryx keeps its styles in CSS layers, and a rule outside of all layers beats them. Leave it out, as `reset.css` does the same, or put it into the lowest layer: `@layer reset { … }`.

How large the text is, you decide with a `font-size` for `.oaui`, the element around every answer. Write the rule after `style.css`; without one, the text has the size the theme gives it. Headings, the titles of panels and the words in notes go with it, while controls, tables and labels keep the sizes of the theme. A line of text is at most `--oaui-measure` long. That is `40em`, or 70 to 85 letters, unless you set it for `.oaui` as well. Charts and tables take all the room there is.

## A chat from nothing

This is [`examples/minimal`](../examples/minimal), a chat for a small bookshop in three files. In this repository, `npm run minimal` starts it.

```bash
npm install @openagentui/core @openagentui/react @openagentui/server @astryxdesign/core @astryxdesign/theme-neutral react react-dom
npm install --save-dev vite typescript @types/node @types/react @types/react-dom
```

**`catalog.ts`** says what the model may use: the standard components, one of your own, your data, and one thing it can ask for. Server and page share it.

<!-- file: examples/minimal/catalog.ts -->
```ts
import { type CatalogInput, mergeCatalogs } from '@openagentui/core'
import { standardCatalog } from '@openagentui/react/catalog'

/** What the model may use: the standard components, one of our own, our data, and one thing it can ask for. */
export const catalog: CatalogInput = mergeCatalogs(standardCatalog, {
  components: {
    Stars: { desc: 'Shows a rating from 0 to 5 as stars.', props: 'value: number', children: 'none' },
  },
  sources: {
    Books: {
      label: 'Books',
      desc: 'Books in the shop and how many were sold this year, one row for each book',
      fields: {
        title: { type: 'string', label: 'Title' },
        kind: { type: 'string', label: 'Kind', values: ['novel', 'history', 'science'] },
        sold: { type: 'number', label: 'Sold' },
        rating: { type: 'number', label: 'Rating' },
      },
      params: "kind?: 'novel' | 'history' | 'science'",
    },
  },
  actions: {
    order: { desc: 'Orders more copies of a book', params: 'title: string; copies: number' },
  },
})
```
<!-- /file -->

**`server.ts`** holds the conversation. The environment says which model writes: `MODEL_NAME`, with its address in `MODEL_BASE_URL` and the key in `MODEL_API_KEY`. [Any service](models.md) that speaks the OpenAI protocol will do, and one line changes that to the Anthropic one. The prepared answer works without any model.

<!-- file: examples/minimal/server.ts -->
```ts
import { createServer } from 'node:http'
import { Conversation, defineCatalog, systemPrompt } from '@openagentui/core'
import { checkInThread, openaiWriter, serveConversation } from '@openagentui/server'
import { createServer as createVite } from 'vite'
import { catalog } from './catalog.ts'

/** Stands in for a database. */
const BOOKS = [
  { title: 'The Salt Road', kind: 'novel', sold: 214, rating: 4.6 },
  { title: 'A Short History of Rain', kind: 'history', sold: 167, rating: 4.2 },
  { title: 'How Bridges Stand', kind: 'science', sold: 98, rating: 4.8 },
  { title: 'Letters to a Lighthouse', kind: 'novel', sold: 71, rating: 3.9 },
]

const { MODEL_NAME, MODEL_BASE_URL, MODEL_API_KEY } = process.env
const chat = new Conversation({
  mode: 'chat',
  catalog,
  system: systemPrompt({
    mode: 'chat',
    catalog: defineCatalog(catalog),
    purpose: 'The people who run a small bookshop ask here.',
  }),
  read: async (_source, params) => {
    const { kind } = params as { kind?: string }
    return kind ? BOOKS.filter((b) => b.kind === kind) : BOOKS
  },
  // Without a model, only the prepared question is answered.
  write: MODEL_NAME ? openaiWriter({ model: MODEL_NAME, baseURL: MODEL_BASE_URL, key: MODEL_API_KEY }) : undefined,
  // In a thread of its own, so that a program that never ends holds up nobody.
  check: checkInThread,
  prepared: [
    {
      id: 'best',
      ask: 'Which book sells best?',
      answer: `<script>
const books = useData('Books').sort((a, b) => b.sold - a.sold)
const best = books[0]
const [copies, setCopies] = useState(20)
</script>

**{best.title}**, with {best.sold} copies this year.

<Stars value={best.rating} />

<Chart type="bar" data={books} x="title" y="sold" height="sm" />

<Row>
  <Slider label="Copies" value={copies} min={5} max={100} step={5} onChange={setCopies} />
  <Button onClick={() => dispatch('order', { title: best.title, copies })}>Order {copies} more</Button>
</Row>
`,
    },
  ],
})

const server = createServer((request, response) => vite.middlewares(request, response))
const vite = await createVite({ root: import.meta.dirname, server: { middlewareMode: true, hmr: { server } } })
serveConversation(server, { conversation: chat })
const port = Number(process.env.PORT ?? 5180)
server.listen(port, '127.0.0.1', () => console.log(`http://localhost:${port}`))
```
<!-- /file -->

**`main.tsx`** is the page. Every message has a surface of its own, and `LiveSurface` draws it.

<!-- file: examples/minimal/main.tsx -->
```tsx
import '@astryxdesign/core/reset.css'
import '@astryxdesign/core/astryx.css'
import '@astryxdesign/theme-neutral/theme.css'
import '@openagentui/react/style.css'
import { Button } from '@astryxdesign/core/Button'
import { TextInput } from '@astryxdesign/core/TextInput'
import { Theme } from '@astryxdesign/core/theme'
import { neutralTheme } from '@astryxdesign/theme-neutral/built'
import { RemoteConversation } from '@openagentui/core'
import { LiveSurface, useChat } from '@openagentui/react'
import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import { catalog } from './catalog.ts'

const connection = new RemoteConversation(new URL('/ws', location.href.replace(/^http/, 'ws')))

/** How our own component looks. */
const parts = {
  Stars: ({ value }: { value: number }) => (
    <span role="img" aria-label={`${value} of 5`}>
      {'★'.repeat(Math.round(value)).padEnd(5, '☆')}
    </span>
  ),
}

function App() {
  const [text, setText] = useState('')
  const [ordered, setOrdered] = useState('')
  const chat = useChat(connection, {
    catalog,
    // The interface can only ask. What happens is decided here.
    onAction: (name, params) => {
      const { title, copies } = params as { title: string; copies: number }
      if (name === 'order' && confirm(`Order ${copies} copies of ${title}?`)) setOrdered(`${copies} × ${title}`)
    },
  })
  const ask = (question: string) => {
    chat.ask(question)
    setText('')
  }
  return (
    <main>
      {chat.messages.map((m) => (
        <article key={`${m.number} ${m.ask}`}>
          <h2>{m.ask}</h2>
          <LiveSurface surface={m.surface} parts={parts} />
          {m.failed}
        </article>
      ))}
      <p role="status">{chat.doing ?? chat.notice ?? (ordered && `Ordered: ${ordered}`)}</p>
      {chat.hints.map((h) => (
        <Button key={h.ask} label={h.ask} onClick={() => ask(h.ask)} />
      ))}
      <form
        onSubmit={(e) => {
          e.preventDefault()
          ask(text)
        }}>
        <TextInput label="Your question" value={text} onChange={setText} width="100%" />
        <Button label="Ask" type="submit" variant="primary" />
      </form>
    </main>
  )
}

createRoot(document.getElementById('app')!).render(
  <Theme theme={neutralTheme}>
    <App />
  </Theme>,
)
```
<!-- /file -->

Together with an `index.html` that has `<div id="app"></div>` and loads `main.tsx`, `node server.ts` runs it.

## Bundlers and frameworks

**Vite 8** and **Next.js 16** (with Turbopack or webpack) need no settings. In Next.js, `<GeneratedUI>` can stand in a server component. It is drawn in the browser and leaves its place empty in what the server sends. Put the conversation of `@openagentui/server` into a server of its own, because it needs a WebSocket.

**Vite 7** looks for the worker in the wrong place while you develop. This helps:

```js
// vite.config.js
export default {
  optimizeDeps: {
    exclude: ['@openagentui/react'],
    include: ['@openagentui/react > @antv/gpt-vis', '@openagentui/react > @antv/g2'],
  },
}
```

**Others** have to understand `new Worker(new URL('./worker.js', import.meta.url))`. Where the worker does not start, programs run in the page, in the same sandbox and with the same limits. Everything still works, but a program that gets stuck holds up the page for a moment.

## Where to go from here

- [The format](format.md): what the model writes
- [Your own components, data and actions](catalog.md)
- [Chat apps](chat.md): editing, trying again, scrolling, keeping many chats
- [Big screens](big-screen.md): one interface that every request changes
- [Models, web search and tools](models.md)
- [What is protected, and what is not](security.md): read this before you go live
