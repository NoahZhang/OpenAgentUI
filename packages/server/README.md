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
import { checkInThread, openaiWriter, serveConversation } from '@openagentui/server'

const conversation = new Conversation({
  mode: 'chat',
  catalog: standardCatalog,
  system: systemPrompt({ mode: 'chat', catalog: defineCatalog(standardCatalog) }),
  read: async () => [],
  write: openaiWriter({ baseURL: 'https://models.example.com/v1', model: 'its name', key: process.env.MODEL_API_KEY }),
  check: checkInThread,
})
const server = createServer()
serveConversation(server, { conversation })
server.listen(8080, '127.0.0.1')
```

| Export                                        | What it does                                               |
| --------------------------------------------- | ---------------------------------------------------------- |
| `serveConversation(server, { conversation })` | Opens a WebSocket at `/ws` on a server you have            |
| `openaiWriter({ baseURL, model, key })`       | Writes with any service that speaks the OpenAI protocol    |
| `anthropicWriter({ baseURL, model, key })`    | Writes with any service that speaks the Anthropic protocol |
| `deepseekSearch({ key })`                     | Searches the web with DeepSeek, for whichever model writes |
| `openversePictures()`                         | Finds openly licensed pictures                             |
| `checkInThread`                               | Tries out finished answers without holding up the server   |

`checkInThread` starts a file of its own. A server that is bundled into one file has to leave this package out of the bundle.

[Models, web search and tools](../../docs/models.md) has the details. **Who may open which conversation is up to you**: pass a function as `conversation`, look at the request, and return `null` to turn somebody away.

[What is protected, and what is not](../../docs/security.md) · MIT
