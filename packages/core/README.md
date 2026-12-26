# @openagentui/core

Lets a language model write interactive interfaces. It compiles what the model writes, a mix of Markdown, components and script, to JavaScript while it arrives, and runs that in a QuickJS sandbox. It needs no DOM and no framework, and runs in browsers and in Node.js.

```bash
npm install @openagentui/core @openagentui/react
```

Not on npm yet. For now, [build it from the repository](../../docs/getting-started.md#until-the-packages-are-on-npm).

You will want [`@openagentui/react`](../react) to draw it, and [`@openagentui/server`](../server) to connect models. Begin with [Getting started](../../docs/getting-started.md).

| Export                                           | What it does                                                                                                           |
| ------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------- |
| `mergeCatalogs` `defineCatalog`                  | Register components, data and actions. [More](../../docs/catalog.md)                                                   |
| `systemPrompt`                                   | The instructions for the model, made from what is registered                                                           |
| `Conversation`                                   | One interface or one chat: calls the model, reads data, repairs, undoes, keeps the history. [More](../../docs/chat.md) |
| `RemoteConversation`                             | The same at the other end of a WebSocket                                                                               |
| `checkDocument`                                  | Runs a document with real data and without a browser, and says what went wrong                                         |
| `compile` `toJavaScript`                         | Shows what a document becomes                                                                                          |
| `outline`                                        | What is in a document: components, data, actions                                                                       |
| `addWords`                                       | Adds a language, or changes words. [More](../../docs/languages.md)                                                     |
| `runTool`                                        | Runs what a model wants to look up, for [writers of your own](../../docs/models.md#another-service)                    |
| `StreamCompiler` `UiSession` `Runtime` `UiStore` | The parts all this is made of                                                                                          |

`@openagentui/core/layout` arranges graphs: `layout(nodes, links, { kind: 'tree' })`.

[What is protected, and what is not](../../docs/security.md) · [How it works](../../docs/how-it-works.md) · MIT
