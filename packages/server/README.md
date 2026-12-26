# @openagentui/server

Puts a conversation of [`@openagentui/core`](../core) on a server: a WebSocket for browsers, connections to models, web search and pictures. Needs Node.js 22.18 or later.

```bash
npm install @openagentui/core @openagentui/react @openagentui/server
```

Not on npm yet. For now, [build it from the repository](../../docs/getting-started.md#until-the-packages-are-on-npm).

```ts
import { createServer } from 'node:http'
import { Conversation, defineCatalog, systemPrompt } from '@openagentui/core'
import { standardCatalog } from '@openagentui/react/catalog'
import { deepseekWriter, serveConversation } from '@openagentui/server'

const conversation = new Conversation({
  mode: 'chat',
  catalog: standardCatalog,
  system: systemPrompt({ mode: 'chat', catalog: defineCatalog(standardCatalog) }),
  read: async () => [],
  write: deepseekWriter(), // reads DEEPSEEK_API_KEY
})
const server = createServer()
serveConversation(server, { conversation })
server.listen(8080, '127.0.0.1')
```

| Export                                        | What it does                                                                        |
| --------------------------------------------- | ----------------------------------------------------------------------------------- |
| `serveConversation(server, { conversation })` | Opens a WebSocket at `/ws` on a server you have                                     |
| `deepseekWriter({ key, model, effort })`      | Writes with DeepSeek                                                                |
| `claudeWriter({ key, model, effort })`        | Writes with Claude                                                                  |
| `chatWriter({ baseURL, model, key })`         | Writes with any service that speaks the OpenAI chat format, such as Ollama and vLLM |
| `deepseekSearch({ key })`                     | Searches the web, for whichever model writes                                        |
| `openversePictures()`                         | Finds openly licensed pictures                                                      |

[Models, web search and tools](../../docs/models.md) has the details. **Who may open which conversation is up to you**: pass a function as `conversation`, look at the request, and return `null` to turn somebody away.

[What is protected, and what is not](../../docs/security.md) · MIT
