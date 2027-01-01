# What is protected, and what is not

[简体中文](zh-CN/security.md)

A language model writes programs here, and they run in front of people. This page says what such a program can do, what it cannot, and what is left to your app.

We assume that the model may write anything: by mistake, because somebody asked it to, or because a web page it read told it to. If you find a way around what this page promises, please [report it](../SECURITY.md).

## What a generated interface can do

- Show registered components, SVG shapes from a fixed list, and text.
- Read registered data sources, with parameters that fit what you declared.
- Ask for registered actions, with parameters that fit what you declared, and only when somebody clicks, drags or types. A pointer that only passes over something does not count. Your app decides whether anything happens.

## What it cannot do

**Reach the page, the network or the computer.** Programs run in QuickJS, a JavaScript engine compiled to WebAssembly, in a thread of its own. In there is only the language itself: no `window`, `document`, `fetch`, `import` or timers. No object of the page is ever handed in; only text and JSON pass in either direction. The library itself never uses `eval`, `new Function` or `innerHTML`. On a server the same engine checks answers, so a program cannot reach your keys either.

**Draw something else.** What comes out of the sandbox is checked again outside of it, as if the sandbox had been broken: only registered components, props that fit their types, and listed shapes and attributes. A program cannot make `<script>`, `<iframe>`, `<foreignObject>`, event attributes or styles.

**Send data away through an address.** Links and pictures only take addresses that the model wrote as fixed text (links) or that are in your data as they are. An address put together from data is refused. Links open only after a click, in a new tab, without a way back to your page.

**Block the page.** One calculation may take 250 milliseconds, 64 MB of memory and 2,000 elements. What goes beyond is stopped, and the rest goes on. One pause of up to a second does not count, because then it is usually the computer that stood still. If the engine itself gets stuck, it is ended after three seconds and replaced.

**Hold up the server.** A finished answer runs once more on the server, to find mistakes in it. The engine only looks at the clock between two steps, and a single step can be slow, such as copying a long list. With `check: checkInThread`, as in all examples with a server, this happens in a thread of its own, which is ended after three seconds without a sign of life. Without it, such a program holds up everybody, for half a minute or longer. A conversation that runs in the page itself, as in a demo, has no such thread: there it holds up that page. A model that gets stuck and writes the same mark thousands of times does not end the server either, because [nesting has a limit](format.md#limits).

**Pass off an invented number as data.** Numbers without a source are marked, and numbers from the web are looked up on the page they are said to be from. This finds what is made up. It does not find what is misunderstood: a real number can still stand under the wrong heading. Let people look at the source of whatever matters.

## What is left to you

**Who may see what.** Everybody who can open a conversation can read every data source that is registered in it, with all parameters it allows, whatever the model does. Check rights where you read the data, and give different people different conversations. `serveConversation` calls your `conversation` function for every connection with the request, so that you can look at its cookies.

**What actions do.** Parameters have the names and types you declared, and that is all that is certain about them. They may still be wrong, or say something that nobody sees on screen. Show what will happen, and let people confirm it. Check rights again on your server.

**What questions cost.** There is no limit to how much somebody may ask. Put one in front of `/ws`.

**What the model learns.** The model gets the question, what was said before, what controls are set to, the description of your data, and web pages it looked up. It does not get the rows of your data. If a control offers names out of your data, a picked name is part of what controls are set to. Search queries go to the search service.

**What its thinking gives away.** With `thoughts: true`, which is off by default, people can read what the model thinks before it writes. It may repeat your instructions there, or what a tool has found, or something it then decided not to say, and its numbers are not looked up. Nothing of it is ever run. Show it as plain text, apart from the answer.

**What stands on web pages.** Pages can contain text that is meant for the model. It is told not to follow it, which helps and guarantees nothing. That is why the list above does not depend on the model behaving well: the worst such a page can do is to make the model write something wrong or misleading, in an interface that can still do no more than what is said here.

## HTML pages

With `frames: true`, which is off by default, the model may write whole HTML pages with ordinary JavaScript. They run in an `<iframe>` with `sandbox="allow-scripts allow-pointer-lock"` and a strict content security policy:

- It has no origin, so it cannot read cookies, storage or the page around it.
- It cannot make requests, send forms or open windows. It cannot lead itself to another address either, which would be a way to take something along. If it tries, it is closed. One small gap is known: Firefox and WebKit, the engine of Safari, let every page open a connection to a server (`preconnect`) without asking the policy. Nothing is sent over it, but the name of the server could carry a few words.
- It can load libraries from `https://cdn.jsdelivr.net/npm/`. That is code from strangers. It is locked in as well, but a request for a file could carry something in its address.
- It gets none of your data. It only knows what the model wrote into it.
- It can use the processor as much as it likes. It can also draw anything, such as a form that looks like yours, and has no way to send what is typed there.

Leave it off where you do not need 3D, sound or games.

## Settings for your page

If your page has a content security policy, it needs `'wasm-unsafe-eval'` in `script-src`, for the engine. That allows WebAssembly and not `eval`. The thread the engine runs in is a script file of its own; if your server sends a policy with that file, it needs the same. Otherwise programs run in the page. Charts set styles, so `style-src` needs `'unsafe-inline'`. Formulas bring fonts, so `font-src` needs `'self'`, and `data:` where your build puts small ones into the style sheet. [`examples/city/server/pages.ts`](../examples/city/server/pages.ts) has a policy that works.

Browsers apply the policy of your page inside of [HTML pages](#html-pages) too. The scripts in there stand in the page itself, so with a policy like this one they do not run, and only `'unsafe-inline'` in `script-src` would let them. That makes everything else on your page weaker. If you need such pages, show them at an address of its own.

By default, only pages from the same host may connect to `serveConversation`. Others need `allowOrigin`. A request or a message that makes no sense ends only itself. What goes wrong while it is handled is told to `onError`.

## How this is tested

[`sandbox.test.ts`](../packages/core/test/sandbox.test.ts) collects documents that try to get out: through constructors and prototypes, shared objects, endless loops and recursion, memory, links and drawings. [`hostile.test.ts`](../packages/core/test/hostile.test.ts) goes further and skips the compiler, as if somebody had found a way to get any code into the sandbox. New attempts are welcome in both. Nobody outside of this project has examined the code yet.
