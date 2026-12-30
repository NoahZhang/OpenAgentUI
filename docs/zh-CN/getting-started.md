# 快速开始

[English](../getting-started.md)

有两种用法。已经有聊天应用的，用一个组件[把回答画出来](#已有聊天应用只画回答)就行。从头做的，[直接用整套对话](#从头做一个聊天应用)，它还会读数据、上网搜索、自动修正、保存记录。

页面需要 React 19，以及 Vite、Next.js 或[其他](#打包工具和框架)支持 Worker 的打包工具。服务端需要 Node.js 22.18 或更高版本。

## 发布到 npm 之前

这几个包还没有发布到 npm，所以 `npm install` 找不到以 `@openagentui` 开头的名字。先从本仓库构建，放在你的项目旁边：

```bash
git clone https://github.com/NoahZhang/OpenAgentUI.git
cd OpenAgentUI
npm install
npm run build:packages -- --pack
```

`release` 里会多出三个文件，在你的项目里安装它们：

```bash
npm install ../OpenAgentUI/release/openagentui-core-0.1.0.tgz ../OpenAgentUI/release/openagentui-react-0.1.0.tgz ../OpenAgentUI/release/openagentui-server-0.1.0.tgz
```

后面的安装命令里，去掉以 `@openagentui` 开头的名字，其他照做就行。

## 已有聊天应用，只画回答

```bash
npm install @openagentui/core @openagentui/react @astryxdesign/core @astryxdesign/theme-neutral
```

**1. 告诉模型怎么写。** 这份说明由登记的组件生成，所以和能画的东西总是一致。把它作为系统提示发给模型，或者接在你原来的提示后面：

```ts
import { defineCatalog, mergeCatalogs, systemPrompt } from '@openagentui/core'
import { standardCatalog } from '@openagentui/react/catalog'

export const catalog = mergeCatalogs(standardCatalog, { language: 'zh-CN', components: {} })

export const system = systemPrompt({
  mode: 'chat',
  catalog: defineCatalog(catalog),
  purpose: '用户会在这里问各种问题。',
})
```

**2. 把回答画出来。** 不管文字是怎么传到页面的，收到多少就给它多少：

```tsx
import '@astryxdesign/core/reset.css'
import '@astryxdesign/core/astryx.css'
import '@astryxdesign/theme-neutral/theme.css'
import '@openagentui/react/style.css'
import { Theme } from '@astryxdesign/core/theme'
import { neutralTheme } from '@astryxdesign/theme-neutral/built'
import { mergeCatalogs } from '@openagentui/core'
import { GeneratedUI } from '@openagentui/react'
import { standardCatalog } from '@openagentui/react/catalog'

const catalog = mergeCatalogs(standardCatalog, { language: 'zh-CN', components: {} })

export function Answer({ text, done }: { text: string; done: boolean }) {
  return (
    <Theme theme={neutralTheme}>
      <GeneratedUI source={text} streaming={!done} catalog={catalog} />
    </Theme>
  )
}
```

这样就可以了。`text` 每次多一个词还是多一段都行。模型写的内容会编译成程序，在和页面隔开的沙箱里运行；普通的 Markdown 还是普通的 Markdown。

`<Theme>` 应该包在整个应用外面，不用每条回答包一次，这里写上只是为了让例子完整。`catalog` 里的 `language` 决定说明、提示和数字用什么语言，不写就是英文。

回答还可以读数据、请求执行动作：把同一份 `catalog` 交给 `systemPrompt` 和 `GeneratedUI`，再传入 `query` 和 `onAction`。见[登记组件、数据和动作](catalog.md)。

如果回答里的按钮字号或文字颜色不对，原因是你的页面有一条管所有按钮的规则，比如 `button { font: inherit; color: inherit }`。Astryx 的样式写在 CSS 层里，不在层里的规则会盖过它。`reset.css` 已经做了同样的事，所以这条规则可以直接删掉，也可以放进最低的一层：`@layer reset { … }`。

正文多大，由你给 `.oaui` 写的 `font-size` 决定，它是包着每条回答的元素。规则要写在 `style.css` 后面；不写就用主题的正文字号。标题、面板标题和提示框里的字会跟着变，控件、表格和标签保持主题的大小。一行正文最宽是 `--oaui-measure`，默认 `40em`，也就是 40 个汉字左右，同样可以写在 `.oaui` 上来改；图表和表格不受限制，会占满可用的宽度。

## 从头做一个聊天应用

下面是 [`examples/minimal`](../../examples/minimal)，给一家小书店用的聊天应用，一共三个文件。在本仓库里运行 `npm run minimal` 就能打开。

```bash
npm install @openagentui/core @openagentui/react @openagentui/server @astryxdesign/core @astryxdesign/theme-neutral react react-dom
npm install --save-dev vite typescript @types/node @types/react @types/react-dom
```

**`catalog.ts`** 写明模型能用什么：标准组件、一个自己的组件、你的数据，还有一件可以请求执行的事。服务端和页面共用这一份。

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

**`server.ts`** 负责对话。用哪个模型由环境变量决定：`MODEL_NAME` 是名称，`MODEL_BASE_URL` 是地址，`MODEL_API_KEY` 是密钥。[兼容 OpenAI 协议的服务](models.md)都可以，换成 Anthropic 协议只改一行。准备好的那个问题不需要模型。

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

**`main.tsx`** 是页面。每条消息有自己的一块界面，用 `LiveSurface` 画出来。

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

再加一个 `index.html`，里面有 `<div id="app"></div>` 并且加载 `main.tsx`，运行 `node server.ts` 就可以用了。

想让它说中文，在 `catalog.ts` 里给 `mergeCatalogs` 的第二个参数加上 `language: 'zh-CN'`，再把说明和名称写成中文。

## 打包工具和框架

**Vite 8** 和 **Next.js 16**（Turbopack 或 webpack）不用任何设置。在 Next.js 里，`<GeneratedUI>` 可以直接写在服务端组件里。它在浏览器里才画出来，服务端发出的页面上这一块是空的。`@openagentui/server` 的对话要放在一个单独的服务里，因为它需要 WebSocket。

**Vite 7** 在开发时会到错误的位置去找 Worker，加上这段设置就好：

```js
// vite.config.js
export default {
  optimizeDeps: {
    exclude: ['@openagentui/react'],
    include: ['@openagentui/react > @antv/gpt-vis', '@openagentui/react > @antv/g2'],
  },
}
```

**其他打包工具**要能识别 `new Worker(new URL('./worker.js', import.meta.url))`。Worker 启动不了时，程序会在页面里运行，用同样的沙箱和同样的限制。功能都正常，只是卡死的程序会让页面跟着停一下。

## 接下来看什么

- [文档格式](format.md)：模型写的是什么
- [登记组件、数据和动作](catalog.md)
- [聊天应用](chat.md)：改问题、重试、滚动、保存多个聊天
- [大屏](big-screen.md)：每句话都在改同一个界面
- [模型、联网搜索和工具](models.md)
- [能防住什么，防不住什么](security.md)：上线之前请先看
