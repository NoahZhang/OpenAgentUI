# Models, web search and tools

[简体中文](zh-CN/models.md)

## Which model

Any service that speaks the OpenAI or the Anthropic protocol will do, in the cloud or on your own machine. If it speaks both, take the one it recommends.

| Protocol  | Writer                                                        | `baseURL` is the part before | Without `baseURL`           |
| --------- | ------------------------------------------------------------- | ---------------------------- | --------------------------- |
| OpenAI    | `openaiWriter({ baseURL, model, key, effort, extra })`        | `/chat/completions`          | `https://api.openai.com/v1` |
| Anthropic | `anthropicWriter({ baseURL, model, key, effort, maxTokens })` | `/v1/messages`               | `https://api.anthropic.com` |

```ts
import { openaiWriter } from '@openagentui/server'

export const write = openaiWriter({
  baseURL: 'https://models.example.com/v1',
  model: 'the name it has there',
  key: process.env.MODEL_API_KEY,
})
```

- Leave out `key` if the service asks for none. A writer does not look for one in the environment by itself, so a key only goes to the address you give it for.
- `effort` is how much the model thinks before it writes, such as `low` or `high`. Less gets the first words on screen sooner. Not every service knows this, so nothing is sent if you leave it out.
- `extra` is sent along with every request, for whatever else a service knows.
- `maxTokens` is the most it may write, thinking included. The Anthropic protocol asks for such a limit. It is 16,000 unless you change it.

The instructions for the model take about 3,000 tokens with the standard components alone, and 5,000 to 7,000 with data and worked examples. They are the same every time, so services with a prompt cache charge little for them. If you run a model yourself, give it a context of at least 16,384 tokens, or the instructions do not fit.

A key never belongs in a page. Everything here runs on a server.

To change the model while people are looking, call `talk.update({ write })`. An answer that is being written is finished by the old one.

### While it thinks

Many models think before they write, some for a minute or longer. With `thoughts: true` in the conversation, people can [read along](chat.md#while-the-model-thinks).

- Not every service sends what its model thinks. Then there is only the time to show.
- With the Anthropic protocol, some models think and do not show it until they are asked. `anthropicWriter` notices that with the first answer, and asks from the next one on. What comes then is a summary, with some models only when they are done thinking.
- For a shorter wait, set a lower `effort`.

### Another protocol

A writer is one function. It gets the instructions and the messages, and yields text:

```ts
import { WriterError, type Writer } from '@openagentui/core'

export const own: Writer = async function* ({ system, turns, signal }) {
  const response = await fetch('https://models.example.com/write', {
    method: 'POST',
    signal,
    body: JSON.stringify({ system, turns }),
  })
  // People get to read this message. Any other error is only logged.
  if (!response.ok) throw new WriterError('The model is busy. Please try again in a moment.')
  for await (const text of response.body!.pipeThrough(new TextDecoderStream())) yield text
  // When it ran out of room: return 'truncated'
}
```

If the service also sends what the model thinks, yield that as `{ thought: '…' }`, bit by bit like the text.

### How good is it at this?

Models differ. `npm run try-model` asks the model you set up what people ask in the chat of the sample city, runs every answer, and reports how many worked at once, how many after a repair, and how long people would have waited. `npm run try-model -w screen` does the same for the big screen. For your own app, [`checkDocument`](catalog.md#try-it-without-a-browser) does the checking.

What helps most is two to five worked examples with your own data: `systemPrompt({ examples: [{ ask, answer }] })`. The model copies their style, mistakes included, so keep a test that says they run without problems. Put every script right before what needs it: while one is being written, people see nothing new.

## Web search

With a `search`, the model looks up what your data does not have before it writes:

```ts
import { Conversation, defineCatalog, systemPrompt } from '@openagentui/core'
import { deepseekSearch, openaiWriter } from '@openagentui/server'
import { catalog } from './catalog.ts'
import { readBooks } from './data.ts'

export const talk = new Conversation({
  catalog,
  system: systemPrompt({ catalog: defineCatalog(catalog) }),
  read: readBooks,
  write: openaiWriter({ baseURL: 'https://models.example.com/v1', model: 'its name', key: process.env.MODEL_API_KEY }),
  search: deepseekSearch({ key: process.env.SEARCH_API_KEY }),
})
```

Search is a service of its own, for whichever model writes, and is billed separately. The one that comes along asks DeepSeek, and needs a key from there. For any other, write one function:

```ts
import type { FoundPage, Search } from '@openagentui/core'

export const search: Search = {
  async find(query, signal) {
    const response = await fetch(`https://search.example.com/?q=${encodeURIComponent(query)}`, { signal })
    const { results } = (await response.json()) as { results: FoundPage[] }
    return results // url, title and text for each, and site and date if you have them
  },
  // open(url, signal) is optional. With it, the model can read a page it found in full.
}
```

- `text` is what stands on the page. Every number the model takes from there is looked up in it, and marked if it is not there.
- The model can only open pages that a search found, never an address it wrote itself.
- One answer may look things up 6 times (`lookups`).
- For one question without the web: `chat.ask(text, { search: false })`.

## Tools

Give the model other things to look up before it writes, such as the rules of your organisation:

```ts
import type { Tool } from '@openagentui/core'

export const rules: Tool = {
  name: 'find_rules',
  description: 'Finds what our travel rules say about a topic.',
  input: { type: 'object', properties: { topic: { type: 'string' } }, required: ['topic'] },
  say: (input) => `Reading the rules about ${(input as { topic: string }).topic}`, // shown while it runs
  run: async (input) => `Trains are first class above four hours. (${(input as { topic: string }).topic})`,
}
```

Hand them over as `tools: [rules]`. The result goes to the model only. Tools are for reading. What changes something belongs into an [action](catalog.md#actions), where a person decides.

Your own writer supports search and tools when it passes `tools` on to the model, runs each call with `runTool` and hands back the result. [`packages/server/src/openai.ts`](../packages/server/src/openai.ts) shows how. A writer that ignores them works as well, only without looking anything up.
