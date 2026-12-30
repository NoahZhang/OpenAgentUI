# Contributing

[简体中文](CONTRIBUTING.zh-CN.md)

Thank you for looking into this. Small things, such as a typo or an answer that did not draw, are as welcome as large ones. For a new component, a change of the format or anything else that takes you more than an evening, please open an issue first, so that nobody works for nothing.

## Set up

You need Node.js 22.18 or later.

```bash
npm install
npm run dev            # the chat about a city, at localhost:8080
npm run dev -w screen  # the big screen, at localhost:8090
npm run playground     # documents by hand, without a model
npm run check          # formatting, types and tests: what CI runs
```

Nothing has to be built while you work. Node.js and Vite read the TypeScript sources directly. Because of that, only write syntax that can simply be erased: no `enum`, no `namespace`, no parameter properties, and imports of files with their `.ts`.

## Where things are

| Place                 | What is there                                                                                   |
| --------------------- | ----------------------------------------------------------------------------------------------- |
| `packages/core`       | The format, compiler, sandbox, conversations. It knows nothing about browsers, React or any app |
| `packages/react`      | Drawing, and the standard components                                                            |
| `packages/server`     | WebSocket, models, search, pictures                                                             |
| `apps/screen`         | The big screen, with the server of the city. What it is about is in `flights` and `city`        |
| `examples/city`       | A chat with a server, a database and a data platform                                            |
| `examples/playground` | Documents by hand                                                                               |
| `examples/minimal`    | The smallest chat. The documents show its files in full                                         |
| `docs`                | English, with the same in Chinese in `docs/zh-CN`                                               |

[How it works](docs/how-it-works.md) explains how the parts fit together. [AGENTS.md](AGENTS.md) has the rules in short, for people and coding agents alike.

## Rules that matter

1. **Whatever a model writes only runs in the sandbox.** No `eval`, `new Function` or `innerHTML` anywhere else, on the page or on a server.
2. **Only text and JSON pass between the sandbox and the outside.** What comes out is checked again by the runtime, even if the sandbox checked it before.
3. **Every number has an origin.** A change in `emit.ts` usually needs one in `flow.ts`.
4. **What people did stays.** Sliders, selections and the view of a map survive a change of the interface.
5. **Business stays in the examples.** Nothing in `packages` knows what the data is about, and in `apps/screen` only the folders `flights` and `city` do.
6. **Models are reached by protocol.** That is OpenAI or Anthropic. No code, default or text is about a certain vendor.

If you change the sandbox, the list of SVG shapes or what a component accepts, add a test that tries to misuse it.

## A component

1. Register it in `packages/react/src/catalog.ts`, with a description for the model in English and Chinese.
2. Write it in `packages/react/src/parts`, and add it to `parts/index.ts`. Take colours and sizes from the theme.
3. Show it in "All components" in both languages of the playground.
4. Run `npm run docs`, which updates the lists in the documents.

Would an app of its own be the better place? A component belongs into the standard set if apps about entirely different things would use it.

## Another language

Translate three files: `packages/core/src/words/en.ts`, `packages/react/src/words/en.ts` and the `en` part of `packages/server/src/words.ts`. The descriptions in `packages/react/src/catalog.ts` can follow later; until then the model reads them in English. Add the language to the tests in `packages/core/test/language.test.ts`.

Write what a careful person would say, and not word for word. Messages tell people what happened and what they can do.

## Tests

`npm test` takes about a minute. To run one file: `node --test packages/core/test/layout.test.ts`.

Some tests use Chinese text on purpose. It finds mistakes that English hides, for example with words that have no spaces between them.

With `TEST_DATABASE_URL` set, the server tests use that PostgreSQL instead of the embedded one. `npm run check:packages` installs what would be published into an empty project and uses it there.

`npm run format` puts everything into the common form. Comments say why, in plain words.

## Pull requests

Say what changes for the people who use it. Add a line to `CHANGELOG.md` under "Unreleased" if they would notice. A picture helps for everything one can see.

By contributing you agree that your work is published under the [MIT licence](LICENSE).

Please be kind. The [code of conduct](CODE_OF_CONDUCT.md) says what that means.
