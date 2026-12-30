# 模型、联网搜索和工具

[English](../models.md)

## 用哪个模型

兼容 OpenAI 或 Anthropic 协议的服务都可以，云端的和自己电脑上的都行。两种都兼容的，用它自己推荐的那种。

| 协议      | 接法                                                          | `baseURL` 填到哪里为止   | 不写 `baseURL` 时           |
| --------- | ------------------------------------------------------------- | ------------------------ | --------------------------- |
| OpenAI    | `openaiWriter({ baseURL, model, key, effort, extra })`        | `/chat/completions` 之前 | `https://api.openai.com/v1` |
| Anthropic | `anthropicWriter({ baseURL, model, key, effort, maxTokens })` | `/v1/messages` 之前      | `https://api.anthropic.com` |

```ts
import { openaiWriter } from '@openagentui/server'

export const write = openaiWriter({
  baseURL: 'https://models.example.com/v1',
  model: '它在那里的名称',
  key: process.env.MODEL_API_KEY,
  language: 'zh-CN',
})
```

- 服务不要密钥时，不写 `key`。它不会自己去环境变量里找，所以密钥只会发到你写的那个地址。
- `effort` 是动笔前思考多少，例如 `low` 或 `high`。想得越少，画面出来越快。有的服务不认识这一项，所以不写就不发送。
- `extra` 随每次请求一起发送，用来设置服务支持的其他选项。
- `maxTokens` 是最多能写多少，思考也算在内。Anthropic 协议要求有这个上限，默认 16000。

给模型的说明，只有标准组件时大约 3000 个 token，加上数据和范例后是 5000 到 7000 个。每次都一样，所以支持提示缓存的服务对这部分收费很少。自己运行模型时，上下文长度至少要有 16384，否则说明放不下。

密钥绝对不能放进页面。这一页的代码都在服务器上运行。

用户正在看的时候也可以换模型，调用 `talk.update({ write })`。正在写的回答由原来的模型写完。

### 模型思考的时候

很多模型动笔前要先思考，有的要想一分钟以上。对话里写上 `thoughts: true`，用户就能[跟着看它在想什么](chat.md#模型思考的时候)。

- 不是每个服务都会发来思考内容。没有的话，只能显示想了多久。
- 用 Anthropic 协议时，有的模型会思考，但要求了才给出内容。`anthropicWriter` 从第一次回答看出这一点，下一次起就会要求。这时给出的是摘要，有的模型要等全部想完才给。
- 要让等待本身变短，把 `effort` 调低。

### 接别的协议

接模型只要一个函数。它收到说明和之前的消息，一段一段地给出文字：

```ts
import { WriterError, type Writer } from '@openagentui/core'

export const own: Writer = async function* ({ system, turns, signal }) {
  const response = await fetch('https://models.example.com/write', {
    method: 'POST',
    signal,
    body: JSON.stringify({ system, turns }),
  })
  // 这句话会显示给用户。其他错误只写进日志。
  if (!response.ok) throw new WriterError('模型正忙，请稍后再试。')
  for await (const text of response.body!.pipeThrough(new TextDecoderStream())) yield text
  // 因为太长没写完时：return 'truncated'
}
```

服务如果也发来思考内容，就写成 `{ thought: '…' }` 交出去，和正文一样一段一段地给。

### 这个模型写得好不好

不同的模型差别不小。`npm run try-model` 会向你接的模型提一批聊天里常问的问题，内容是示例城市，把每个回答都运行一遍，然后报告有多少一次就对、多少修正后才对，以及用户要等多久。`npm run try-model -w screen` 测的是大屏。你自己的应用可以用 [`checkDocument`](catalog.md#不开浏览器也能试) 来检查。

最有用的办法是用自己的数据写两到五个范例：`systemPrompt({ examples: [{ ask, answer }] })`。模型会照着范例的写法来，里面的错误也会照学，所以要有一个测试保证范例能正常运行。每段脚本都写在用到它的内容前面：模型写脚本的时候，用户看不到新内容。

## 联网搜索

给了 `search`，数据里没有的内容，模型会先查再写：

```ts
import { Conversation, defineCatalog, systemPrompt } from '@openagentui/core'
import { deepseekSearch, openaiWriter } from '@openagentui/server'
import { catalog } from './catalog.ts'
import { readBooks } from './data.ts'

export const talk = new Conversation({
  catalog,
  system: systemPrompt({ catalog: defineCatalog(catalog) }),
  read: readBooks,
  write: openaiWriter({ baseURL: 'https://models.example.com/v1', model: '它的名称', key: process.env.MODEL_API_KEY }),
  search: deepseekSearch({ key: process.env.SEARCH_API_KEY }),
})
```

搜索是单独的服务，用哪个模型写回答都可以，费用也另算。自带的这个用的是 DeepSeek 的搜索，需要那里的密钥。接别的搜索服务，写一个函数：

```ts
import type { FoundPage, Search } from '@openagentui/core'

export const search: Search = {
  async find(query, signal) {
    const response = await fetch(`https://search.example.com/?q=${encodeURIComponent(query)}`, { signal })
    const { results } = (await response.json()) as { results: FoundPage[] }
    return results // 每条要有 url、title、text，有 site 和 date 更好
  },
  // open(url, signal) 可以不写。写了，模型就能打开搜到的网页看全文。
}
```

- `text` 是网页上的原文。模型从网页上抄来的每个数字都会在里面找一遍，找不到就标出来。
- 模型只能打开搜到的网页，不能打开它自己写的地址。
- 一次回答最多查 6 次（`lookups`）。
- 某个问题不想联网：`chat.ask(text, { search: false })`。

## 工具

也可以让模型在动笔之前查别的东西，例如单位的规章制度：

```ts
import type { Tool } from '@openagentui/core'

export const rules: Tool = {
  name: 'find_rules',
  description: '查差旅规定里关于某个主题的内容。',
  input: { type: 'object', properties: { topic: { type: 'string' } }, required: ['topic'] },
  say: (input) => `查差旅规定：${(input as { topic: string }).topic}`, // 查的时候显示
  run: async (input) => `火车超过 4 小时可以坐一等座。（${(input as { topic: string }).topic}）`,
}
```

用 `tools: [rules]` 交给对话。结果只给模型看。工具只用来查，会改动东西的事应该做成[动作](catalog.md#动作)，由人决定。

自己接的模型要支持搜索和工具，就把 `tools` 传给模型，每次调用交给 `runTool` 执行，再把结果传回去。写法见 [`packages/server/src/openai.ts`](../../packages/server/src/openai.ts)。不理会它们也能用，只是查不了东西。
