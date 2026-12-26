# @openagentui/react

Draws what a language model writes with [`@openagentui/core`](../core): text, formulas, charts, tables, relation graphs, controls and drawings, while it is still being written. Needs React 19.

```bash
npm install @openagentui/core @openagentui/react @astryxdesign/core @astryxdesign/theme-neutral
```

Not on npm yet. For now, [build it from the repository](../../docs/getting-started.md#until-the-packages-are-on-npm).

```tsx
import { GeneratedUI } from '@openagentui/react'

export const Answer = ({ text, done }: { text: string; done: boolean }) => (
  <GeneratedUI source={text} streaming={!done} />
)
```

It needs three style sheets and a theme around the app. [Getting started](../../docs/getting-started.md) shows them, and the instructions for the model.

| Export                                                        | What it does                                                                         |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| `GeneratedUI`                                                 | Draws one answer, whatever backend it comes from                                     |
| `useChat`                                                     | Connects a chat: messages, asking, editing, trying again. [More](../../docs/chat.md) |
| `useConversation`                                             | Connects one interface that every request changes. [More](../../docs/big-screen.md)  |
| `LiveSurface`                                                 | Draws a surface. `parts` are your own components                                     |
| `useFollowEnd`                                                | Keeps the end of a chat in sight while an answer grows                               |
| `useRefresh`                                                  | Reads what is on screen again every so often                                         |
| `useFormat` `useField` `useWords` `useLookup` `onThemeChange` | For your own components. [More](../../docs/catalog.md#components)                    |
| `OriginMark` `WebMark`                                        | Show where a value came from                                                         |
| `Surface`                                                     | One interface without React around it: sandbox, data and elements                    |
| `addComponentWords`                                           | Adds a language, or changes words. [More](../../docs/languages.md)                   |

`@openagentui/react/catalog` has the [standard components](../../docs/components.md) as plain data without React, for servers. `@openagentui/react/style.css` is the style sheet.

[What is protected, and what is not](../../docs/security.md) · MIT
