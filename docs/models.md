# Models, web search and tools

[简体中文](zh-CN/models.md)

## Which model

| Writer                                       | For                                                                                                    |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `deepseekWriter({ key, model, effort })`     | DeepSeek. Without options: the key in `DEEPSEEK_API_KEY`, `deepseek-flash`                             |
| `claudeWriter({ key, model, effort })`       | Claude. Without options: the key in `ANTHROPIC_API_KEY`, `claude-sonnet-5-6`                           |
| `chatWriter({ baseURL, model, key, extra })` | Everything else that speaks the OpenAI chat format, such as Qwen, GLM, and Ollama or vLLM on your side |

```ts
import { chatWriter } from '@openagentui/server'

export const write = chatWriter({ baseURL: 'http://localhost:11434/v1', model: 'the name it has there' })
```

The instructions for the model take about 3,000 tokens with the standard components alone, and 5,000 to 7,000 with data and worked examples. They are the same every time, so services with a prompt cache charge little for them. For Ollama, raise the context length to at least 16384 (`OLLAMA_CONTEXT_LENGTH`), or the instructions do not fit.

A key never belongs in a page. Everything here runs on a server.

To change the model while people are looking, call `talk.update({ write })`. An answer that is being written is finished by the old one.

### Another service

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

### How good is it at this?

Models differ. `npm run try-model` asks the model you set up what people ask in the chat of the sample city, runs every answer, and reports how many worked at once, how many after a repair, and how long people would have waited. `npm run try-model -w screen` does the same for the big screen. For your own app, [`checkDocument`](catalog.md#try-it-without-a-browser) does the checking.

What helps most is two to five worked examples with your own data: `systemPrompt({ examples: [{ ask, answer }] })`. The model copies their style, mistakes included, so keep a test that says they run without problems.

## Web search

With a `search`, the model looks up what your data does not have before it writes:

```ts
import { Conversation, defineCatalog, systemPrompt } from '@openagentui/core'
import { deepseekSearch, deepseekWriter } from '@openagentui/server'
import { catalog } from './catalog.ts'
import { readBooks } from './data.ts'

export const talk = new Conversation({
  catalog,
  system: systemPrompt({ catalog: defineCatalog(catalog) }),
  read: readBooks,
  write: deepseekWriter(),
  search: deepseekSearch(), // the same key, billed separately
})
```

Search and writer have nothing to do with each other: Claude can write with what DeepSeek finds. For another service, write one function:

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

Your own writer supports search and tools when it passes `tools` on to the model, runs each call with `runTool` and hands back the result. [`packages/server/src/chat.ts`](../packages/server/src/chat.ts) shows how. A writer that ignores them works as well, only without looking anything up.
