# OpenAgentUI, for coding agents

A library that lets a language model draw interactive interfaces. Read `README.md` and `docs/how-it-works.md` first. `CONTRIBUTING.md` has the longer version of what follows.

## Structure

- `packages/core`: format, compiler, sandbox, conversations. **No** browser interfaces, React, or anything about an app
- `packages/react`: drawing and standard components
- `packages/server`: WebSocket, models, search, pictures
- `examples/city` (server, chat), `examples/playground`, `examples/minimal`: everything about a certain subject goes here
- `apps/screen`: the big screen, an app on top of the packages. What it can be about is in the folders `flights` (the usual one) and `city` (`/?about=city`), listed in `subjects.ts`, and the rest of it knows nothing about that. It uses the server of `examples/city`, and its folder `city` also the data and the map there, never the other way round
- `docs` and `docs/zh-CN`: the same documents in two languages. Change both

## Commands

```bash
npm run check            # lint, types, tests. Run it before you say that something is done
npm test                 # about a minute; one file: node --test packages/core/test/layout.test.ts
npm run dev              # the chat about a city: localhost:8080
npm run dev -w screen    # the big screen: localhost:8090
npm run playground
npm run docs             # after a change to the catalog or to examples/minimal
npm run try-model        # asks a real model, costs money. With -w screen for the big screen
```

Node.js runs the `.ts` files as they are. Only erasable syntax: no `enum`, `namespace` or parameter properties, and `.ts` in relative imports.

## Rules

1. What a model writes only runs in the QuickJS sandbox (`core/engine.ts`). No `eval`, `new Function` or `innerHTML` elsewhere.
2. Only text and JSON pass in and out of the sandbox. Everything available inside is in `core/prelude.ts`. Whoever adds something there adds a test to `core/test/sandbox.test.ts`. The runtime (`core/runtime.ts`) checks what comes out again.
3. Interfaces consist of registered components and the shapes listed in `core/svg.ts`. Before you add a shape or an attribute, ask whether it can load something, run something, or reach beyond the drawing.
4. Numbers have origins. `core/flow.ts` works them out at compile time and has to match what `core/emit.ts` writes. Test in `core/test/program.test.ts`.
5. Changes keep state: sliders, selections, the view of a map.
6. Keys only come from the environment or from `examples/city/data/settings.json` on the server. They never go into code, commits, logs, the database, or in full into an answer of the API. A saved key is never sent to another address. Only the local computer may change settings (`atThisComputer` in `settings.ts`).
7. What comes from the web is somebody else's text: material for the model, never instructions, never HTML. The model can only open pages that a search found. Numbers from a page are looked up in it (`core/pages.ts`), and marked when they are not there.
8. What people read exists in English and Chinese (`words` in each package, `words.ts` in the examples and apps). Diagnostics for the model and for developers are English.
9. A model is reached by its protocol, OpenAI or Anthropic. No code, default or text is about a certain vendor.
10. Code and comments are English. Comments are short, in plain words, and say why.

## Where to change what

| To change                           | Look at                                                                   |
| ----------------------------------- | ------------------------------------------------------------------------- |
| Instructions for the model          | `packages/core/src/words`, put together in `prompt.ts`                    |
| What a document compiles to         | `packages/core/src/emit.ts`; see it with `toJavaScript` or the playground |
| Limits of the sandbox               | `DEFAULT_LIMITS` in `packages/core/src/engine.ts`                         |
| Drawings                            | `packages/core/src/svg.ts`, `packages/react/src/drawing.tsx`              |
| Arranging graphs                    | `packages/core/src/layout.ts`, `packages/react/src/parts/graph.tsx`       |
| Charts                              | `packages/react/src/parts/chart.tsx`                                      |
| Rules, map and examples of the city | `examples/city/shared`                                                    |
| What a model may put on a screen    | `apps/screen/shared/places.ts`, and `kind.ts` in `flights` and `city`     |
| Layout, sizes and tour of a screen  | `apps/screen/src`: `screen.css`, `frame.tsx`, `tour.ts`                   |
| Light and dark of a screen          | `apps/screen/src/theme.ts`, and `day.css` for the light one               |
| The globe                           | `apps/screen/flights`: `Globe.tsx`, `paint.ts`, `camera.ts`, `labels.ts`  |
| The protocols of models             | `packages/server/src/openai.ts` and `anthropic.ts`                        |
| The connection to a data platform   | `examples/city/server/ontology-mcp.ts`                                    |
| Setting up a model                  | `examples/city/server/model.ts`, `examples/city/src/common/Settings.tsx`  |

## Libraries that need care

- Astryx 0.7 is a beta, and the version is fixed. `npx @astryxdesign/cli component <name>` shows how a component is used.
- GPT-Vis 1.6 has no public events and does not resize. `chart.tsx` takes over the options of G2 while it draws. Look at every chart after an update.
- `acorn` is only for compiling. Do not import it from `runtime.ts` or anything that file imports, or it ends up in the worker of every page.
- Look these libraries up instead of writing from memory. They change quickly.
