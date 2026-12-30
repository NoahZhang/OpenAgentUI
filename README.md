# OpenAgentUI

<!-- badges -->
[![CI](https://github.com/NoahZhang/OpenAgentUI/actions/workflows/ci.yml/badge.svg)](https://github.com/NoahZhang/OpenAgentUI/actions/workflows/ci.yml)
<!-- /badges -->

English | [简体中文](README.zh-CN.md)

**The model draws the interface.** Ask a question, and the answer comes with charts, sliders, tables, graphs or a drawing you can take hold of, while it is still being written. In a chat, or on a big screen that changes with every request.

![Asked whether one can fly to Mars today, a chat draws the orbits, the way of a ship and a slider for the day of the launch, while the answer is still being written. Dragged to day 96, the ship meets Mars](docs/images/chat.gif)

What the model writes is Markdown with components and a little script:

```jsx
<script>
const [wait, setWait] = useState(0)

// Degrees around the sun, from a day when Mars is 88.6 ahead
const earth = day => 360 * day / 365.25
const mars = day => 88.6 + 360 * day / 686.98
// The ship arrives half a round further, after 259 days
const off = mars(wait + 259) - earth(wait) - 180
const miss = Math.round(2 * 228 * Math.abs(Math.sin(off * Math.PI / 360)))
</script>

## {miss ? `You miss Mars by ${miss} million km` : `Leave in ${wait} days, and you meet Mars`}

<Slider label="Launch in" value={wait} min={0} max={180} unit="days" onChange={setWait} />
<Stat label="Off by" value={miss} unit="million km" />
```

OpenAgentUI compiles that to JavaScript as it arrives, runs it in a sandbox, and draws it with your components.

- **It appears while it is written.** Every component is drawn as soon as its opening tag is there, and data is read before the chart that needs it.
- **It is a program, in a cage.** State, calculations and events are real JavaScript in [QuickJS](https://github.com/justjake/quickjs-emscripten), away from the page, without a network and with limits. [What is protected, and what is not](docs/security.md).
- **Your components, your data.** Register what the model may use. 32 components come along: layout, numbers, charts, relation graphs, tables, timelines, controls. Where none fits, it draws with SVG.
- **Numbers say where they come from.** From your data, calculated, estimated, from a web page and found there, or made up and marked as such.
- **Changes keep what people did.** Ask for a change, and only that changes. Sliders, selections and the view of a map stay.
- **Any model.** Every service that speaks the OpenAI or the Anthropic protocol, in the cloud or on your own machine. Or keep your backend and only draw its answers.
- **Several languages.** English and Chinese, for the instructions, the components and the messages. [Others can be added](docs/languages.md).

## Try it

You need Node.js 22.18 or later.

```bash
git clone https://github.com/NoahZhang/OpenAgentUI.git
cd OpenAgentUI
npm install
npm start              # a chat about a made-up city, at localhost:8080
npm run screen         # flights around the world on a big screen, at localhost:8090
npm run playground     # write a document on the left, use it on the right
npm run minimal        # the smallest chat, in three files
```

Everything works without a model for a few prepared questions. To ask anything, press "Settings" and fill in the address, key and name of a model.

![Flights around the world on a big screen: planes on their way around a globe, with key numbers above, and charts, arrivals and events at the sides](docs/images/screen.png)

## Use it

**In a chat you have.** Add the instructions to your system prompt, and draw the answers:

```tsx
import { GeneratedUI } from '@openagentui/react'

export const Answer = ({ text, done }: { text: string; done: boolean }) => (
  <GeneratedUI source={text} streaming={!done} />
)
```

**From nothing.** `Conversation` on the server and `useChat` or `useConversation` in the page add your data, web search, repairs, history, editing and undo.

[Getting started](docs/getting-started.md) shows both in full. The packages are not on npm yet. For now, [build them from this repository](docs/getting-started.md#until-the-packages-are-on-npm).

| Package                                  | What it does                                                                   |
| ---------------------------------------- | ------------------------------------------------------------------------------ |
| [`@openagentui/core`](packages/core)     | The format, the compiler, the sandbox, and conversations. No DOM, no framework |
| [`@openagentui/react`](packages/react)   | Draws it with React 19, with the standard components                           |
| [`@openagentui/server`](packages/server) | Puts a conversation on Node.js, connects models, web search and pictures       |

## Documentation

- [Getting started](docs/getting-started.md)
- [The format](docs/format.md) and the [standard components](docs/components.md)
- [Your own components, data and actions](docs/catalog.md)
- [Chat apps](docs/chat.md) and [big screens](docs/big-screen.md)
- [Models, web search and tools](docs/models.md)
- [Languages](docs/languages.md)
- [What is protected, and what is not](docs/security.md)
- [How it works](docs/how-it-works.md)

## Where it stands

This is version 0.1. The format and the interfaces may still change, and the [changelog](CHANGELOG.md) says when they do.

Tested: automated tests cover the compiler, the sandbox, conversations, sockets, models (with stand-ins), PostgreSQL and every example in the documents. The pages have been used in Chromium, Firefox and WebKit, the engine of Safari, from phone width to 1920 × 1080, in light and dark. The big screen is newer. It has only been used in Chromium, up to 3840 × 2160.

Not tested yet: real phones, screens that run for weeks, scenes with models in 3D, right-to-left languages, and a range of real models. If you try one of these, please [tell us](CONTRIBUTING.md) how it went. `npm run try-model` measures how well a model does in the chat, and with `-w screen` on the big screen.

## Contributing

Bug reports, components, languages and ways out of the sandbox are all welcome. [CONTRIBUTING](CONTRIBUTING.md) says how to start. Report anything about security [in private](SECURITY.md).

## Thanks

The approach follows OpenAI's article [How we built Intelligent UI](https://openai.com/index/how-we-built-intelligent-ui/). The code was written independently, and this project has no connection with OpenAI. [Here is what differs](docs/how-it-works.md#what-is-different-from-openais-article).

It stands on [QuickJS](https://bellard.org/quickjs/) and [quickjs-emscripten](https://github.com/justjake/quickjs-emscripten), [Astryx](https://astryx.atmeta.com/), [GPT-Vis](https://github.com/antvis/GPT-Vis) and [G2](https://g2.antv.antgroup.com/), [acorn](https://github.com/acornjs/acorn), [dagre](https://github.com/dagrejs/dagre) and [D3](https://d3js.org/). The city also uses [MapLibre](https://maplibre.org/) and [deck.gl](https://deck.gl/).

## Licence

[MIT](LICENSE)
