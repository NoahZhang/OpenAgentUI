# How it works

[简体中文](zh-CN/how-it-works.md)

The model does not write a web page. It writes a document of Markdown, components and a little script. The document is compiled to JavaScript while it arrives, the JavaScript runs in a sandbox, and the page only hears what changed.

```
model ──text──▶ compiler ──JavaScript──▶ QuickJS ──changes──▶ page
                   │                      ▲  ▲                  │
                   └──▶ read data ──rows──┘  └───── events ── people
```

## Step by step

### 1. The model writes

[The format](format.md) is close to what models write anyway: Markdown and JSX. If there is a web search, the model looks things up first, and every page it finds gets a number that it has to quote. What it thinks before it writes [can be shown](chat.md#while-the-model-thinks) to those who wait, and is never part of the document.

### 2. The compiler reads along ([`compiler.ts`](../packages/core/src/compiler.ts), [`emit.ts`](../packages/core/src/emit.ts))

It does not wait for the end of anything. A component is drawn as soon as its opening tag is complete, a statement counts as soon as its line is, and half a word in bold is bold already. `useData('Orders', { shop: 'Riverside' })` starts reading before the chart that needs it has been written.

Every statement and every expression becomes a piece of JavaScript of its own. This document

```jsx
<script>
const [rate, setRate] = useState(5)
const orders = useData('Orders')
const total = orders.reduce((s, o) => s + o.cups, 0)
</script>

<Slider label="Increase" value={rate} onChange={setRate} />

<Stat label="After that" value={total * (1 + rate / 100)} unit="cups" />
```

becomes

```js
$step(["rate","setRate"], () => { [$.rate, $.setRate] = useState("rate", 5) });
$step(["orders"], () => { $.orders = useData(1, 'Orders') });
$step(["total"], () => { $.total = $.orders?.reduce((s, o) => s + o?.cups, 0) });
$set("n1.value", () => $.rate);
$set("n1.onChange", () => $.setRate);
$set("n2.value", () => $.total * (1 + $.rate / 100));
```

`$` holds the names of the document. When a piece fails or waits for data, only what depends on it is missing. The compiler adds each `?.`, so a row that lacks a field leaves a dash and not an error. What never changes, such as `label="Increase"`, is not part of the program.

To see this for any document, open "The JavaScript it becomes" in the playground, or call `toJavaScript(compile(source, defineCatalog(catalog)).ops)`.

### 3. The sandbox runs it ([`engine.ts`](../packages/core/src/engine.ts), [`prelude.ts`](../packages/core/src/prelude.ts), [`runtime.ts`](../packages/core/src/runtime.ts))

QuickJS is a complete JavaScript engine, compiled to WebAssembly. It runs in a worker, with nothing in it but the language. All interfaces on a page share one worker and one engine, and each has a sandbox of its own.

The document works like one React component. When more of it arrives, when data comes in, when somebody moves a slider or a timer goes off, everything is worked out again from the top, compared with the last result, and only the differences leave the sandbox. Outside, the runtime checks them once more: is the component registered, may it stand there, do the props fit, is this shape allowed?

[What is protected, and what is not](security.md) has the details.

### 4. The page draws ([`view.tsx`](../packages/react/src/view.tsx))

Every element listens for itself, so a change redraws only the element it is about. Functions never leave the sandbox. The page gets a number for each, and sends it back with the new value when somebody uses the control.

When somebody drags or types faster than the program can be worked out, nothing piles up: for each control only the newest value waits, and what it shows is always what was entered last. Charts in sight are drawn first, the others when there is time. A name keeps its colour in a chart, also when others overtake it or a filter takes them away, and what somebody has switched off in a legend stays off.

### 5. The next request changes it

The model writes only [what to replace](format.md#changing-what-is-there). The changed document is compiled again and compared with what is there. State is kept by the name of the variable, so sliders, selections and the view of a map stay as they are.

### 6. Afterwards it is checked

When an answer is complete, it runs once more on the side with real data, on a server in a thread of its own ([`check.ts`](../packages/server/src/check.ts)). If something is wrong, the model gets the reasons and one chance to repair it. After that it is shown as it is, and what does not work says so.

## Where numbers come from

The compiler works out which data, which controls and which fixed numbers a value is made of ([`flow.ts`](../packages/core/src/flow.ts)). While the program runs, the sandbox notes which of them were used this time. Together that gives every number its origin, [as listed here](catalog.md#data): from data, calculated, estimated, from a web page, or made up.

A number from the web is looked up in the text of the page it is said to be from. If it is not there, the model has to correct it, and otherwise it is marked.

## Where the code runs

|                                        | Without a server | With one                        |
| -------------------------------------- | ---------------- | ------------------------------- |
| Model, compiler, reading data, history | In the page      | Node.js                         |
| Trying out a finished answer           | In the page      | Node.js, in a thread of its own |
| Sandbox and drawing                    | In the page      | In the browser of each visitor  |
| Between them                           | Function calls   | A WebSocket that reconnects     |

It is the same `Conversation` in both cases.

## Why QuickJS

- **It is closed.** A worker belongs to the same site as the page. Taking `fetch` away from it is not enough, because `import()` still loads from anywhere. QuickJS has no network to begin with.
- **It also runs on the server.** The check after every answer happens in the process that holds your keys. The same engine means the same protection, and the same results.
- **It can be stopped.** Endless loops, too much memory and too deep recursion end the piece that caused them, and the rest goes on. When a single step is too slow for that, the thread is ended and a new one started.

The price is a download of 264 KB (compressed) for the first interface, and an engine that is slower than the browser's own. Measured on a developer's computer:

| What                                                                    | Time                         |
| ----------------------------------------------------------------------- | ---------------------------- |
| Starting the engine, once for each page                                 | about 50 ms                  |
| Compiling one of the example answers                                    | up to 7 ms                   |
| Drawing it for the first time, with its data there                      | up to 10 ms                  |
| Moving a slider in it                                                   | mostly under 1 ms, at most 6 |
| Filtering, sorting and adding up 5,000 rows, for every step of a slider | about 4 ms                   |

## What is different from OpenAI's article

The approach follows [How we built Intelligent UI](https://openai.com/index/how-we-built-intelligent-ui/): Markdown with components, compiled to JavaScript as it arrives, run in isolation on the client, with only changes going to the page. The code was written independently, from the article alone.

- The article does not name its engine. This is QuickJS.
- Data sources, the origin of numbers and checking them against web pages are added here, because business data needs them.
- So are changes to an existing interface that keep what people set, for screens that stay open.
- Drawings are `<svg>` in the document itself, with a list of allowed shapes, and events for clicking and dragging.
- HTML pages for 3D and sound run in a frame, and are off by default.
- The article describes a product, with models trained for it and native views on phones. This is a library for web pages, and works with models as they are.
