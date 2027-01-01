# The format

[简体中文](zh-CN/format.md)

What the model writes is a document made of three things: Markdown, components and script. To see what happens as you type, run `npm run playground`.

```jsx
<script>
const [least, setLeast] = useState(50)
const orders = useData('Orders', { shop: 'Riverside' })
const rows = orders.filter(o => o.cups >= least)
const total = rows.reduce((s, o) => s + o.cups, 0)
</script>

## {total} cups in all

<Slider label="At least" value={least} min={0} max={100} unit="cups" onChange={setLeast} />

<Chart type="column" data={rows} x="day" y="cups" group="item" stack />

{rows.length === 0 ? <Callout tone="warn">Nothing is that large.</Callout> : null}
```

You rarely have to write this yourself. It helps to know when you write worked examples for the model, prepared answers or tests.

## Markdown

Headings (levels 1 to 4), paragraphs, bold, italic, strikethrough, inline code, code blocks, ordered and unordered lists, quotes, tables, rules and links. Expressions go in braces: `{rows.length} orders`. One that stands on a line of its own and gives text is a paragraph.

Links lead to `http`, `https` and `mailto` addresses, and to pages of your own site (`/orders`). An address cannot be put together with an expression, because it could carry data away. For an address that is in the data, there is `<Link to={row.url}>`.

What stands in code stays as it is. In `` `useState({})` `` the braces mean nothing, and neither does a `<tag>`.

Formulas are written in LaTeX, `$a^2 + b^2 = c^2$` within a sentence and `$$…$$` on lines of their own. KaTeX draws them, and only loads when there is one. Braces in there belong to the formula. For a number that changes, write the formula as a text in an expression: ``{`$x = \\frac{${a}}{2}$`}``. There every backslash is written twice; if the model forgets that, it is repaired. The dollar sign of an amount stays what it is.

## Components

Written as JSX. Names start with a capital letter, and only registered ones are drawn. Those without content end with `/>`; if the model forgets that, it is repaired.

Props are checked against their registered types. What can be converted is converted (`"3"` becomes 3), and what cannot is dropped, so that the default applies. `className` and `style` are ignored: the theme decides how things look.

Some components belong in certain others, as `<Tab>` does in `<Tabs>`. One in the wrong place is still drawn, and counts as a mistake.

[Standard components](components.md) lists what comes with the library.

## Script

Between `<script>` and `</script>`. There can be several, and later ones see the names of earlier ones. The model is asked to put each right before the first place that needs it, so that what comes before can already be drawn.

| Written                               | Does                                                                               |
| ------------------------------------- | ---------------------------------------------------------------------------------- |
| `const [v, setV] = useState(start)`   | State. It has to look like this, because state is kept by the name of the variable |
| `const rows = useData('Name', { … })` | Reads data and gives a list at once. No `await`, no check for loading              |
| `const n = useTick(5)`                | Goes up by one every 5 seconds, for things that take turns                         |
| `const t = useTime(playing)`          | Seconds so far, for animation. Stands still while `playing` is `false`             |
| `layout(nodes, links, { … })`         | Works out positions for many connected things, see [Drawings](#drawings)           |
| `dispatch('action', { … })`           | Asks the app to do something. Only when somebody clicks, drags or enters something |
| `cite(5200, 3)`                       | 5200, as it stands on web page 3, see [Web pages](#web-pages)                      |
| `useMemo(() => …)`, `useCallback(f)`  | May be written, and mean the same as writing the expression or `f`                 |

Callbacks of controls get the new value and not an event: `onChange={setV}`. When values come faster than the interface can be worked out, those in between are skipped, but the last one always arrives. So use the value, and do not count the calls.

Script runs in QuickJS, so everything in the language itself works: `if`, `for`, `while`, `switch`, `try`, destructuring, spreading, regular expressions, `Math`, `Date`, `Map`, `Set`, `JSON`, `Intl.NumberFormat`, and all methods of lists, texts and numbers.

What does not work gives an error that says why. Only that statement is skipped:

- `import`, `export`, `class`, `async`, `await`, generators, `this`, tagged templates, BigInt
- anything of the browser: `window`, `document`, `fetch`, `setTimeout`, `localStorage` and so on
- turning text into code: `eval`, `Function`
- names that start with `$`, which belong to the compiled program

A few rules that are easy to miss:

- State can only change in event handlers. Changing it while everything is worked out is an error.
- Data from `useData` cannot be changed in place. `rows.sort()` copies first, so it is safe to write.
- `Math.random()` is for shapes only, such as scattered dots, and gives the same numbers every time. A number made up with it is not shown.

## Drawings

To explain how something works, how it is built or where things are, and no component fits, the model writes `<svg>`:

```jsx
<script>
const [angle, setAngle] = useState(35)
const rad = angle * Math.PI / 180
const tip = { x: 60 + 230 * Math.cos(rad), y: 250 - 230 * Math.sin(rad) }
const aim = p => setAngle(Math.max(5, Math.min(85, Math.round(Math.atan2(250 - p.y, p.x - 60) * 180 / Math.PI))))
</script>

<svg viewBox="0 0 440 280">
  <line x1="60" y1="250" x2="400" y2="250" stroke="muted" strokeWidth="3" />
  <line x1="60" y1="250" x2={tip.x} y2={tip.y} stroke="blue" strokeWidth="6" strokeLinecap="round" />
  <circle cx={tip.x} cy={tip.y} r="13" fill="blue" onDrag={aim} />
  <text x={tip.x + 20} y={tip.y}>{angle}°</text>
</svg>
```

- **Shapes**: `g` `path` `rect` `circle` `ellipse` `line` `polyline` `polygon` `text` `tspan`, arrow heads, gradients, patterns, masks, clipping, and filters such as blur and shadow.
- **Colours** are names that follow the theme. By meaning: `text` `muted` `line` `panel` `soft` `accent` `good` `warn` `bad`. By colour: `blue` `orange` `teal` `brown` `pink` `green` `purple` `red`, or `c1` to `c8`. A fixed colour such as `#3366cc` works too.
- **Events**: `onClick` (also Enter and Space), `onDrag` and `onDragEnd` (also the arrow keys), `onPointerEnter`, `onPointerLeave`, `onPointerMove`, `onPointerDown` and `onPointerUp`. Handlers get `{ x, y, dx, dy }` in the units of the `viewBox`. While a pointer only enters, leaves or moves, the drawing can change, but `dispatch` does not work.
- **Movement**: work out positions from `useTime()` for what always moves. To glide to a new state, give a shape `smooth`, or `smooth={0.6}` for a number of seconds. `<animate>` works as well.
- **Size**: write only the `viewBox`, and the drawing fills the space there is. Text stays readable when it gets small.
- **Not available**: `<image>`, `<foreignObject>`, `<a>`, `<style>`, `<script>` and any address outside the drawing. `href` and `url()` can only point to an `id` in the same drawing.

Positions do not have to be worked out by hand. `layout()` arranges what is connected, and gives back every node with `x` and `y` and every link with a `path`:

```jsx
<script>
const partners = useData('Partners')
const links = useData('Deliveries')
const g = layout(partners, links, { kind: 'tree', width: 620, size: [130, 34] })
</script>

<svg viewBox={`0 0 ${g.width} ${g.height}`}>
  {g.links.map(l => <path key={l.target} d={l.path} fill="none" stroke={l.late ? 'warn' : 'line'} strokeWidth="2" />)}
  {g.nodes.map(n => (
    <g key={n.id}>
      <rect x={n.x - 65} y={n.y - 17} width="130" height="34" rx="6" fill="soft" />
      <text x={n.x} y={n.y + 5} textAnchor="middle" fontSize="13">{n.name}</text>
    </g>
  ))}
</svg>
```

`kind` is `layers` (everything points one way), `tree`, `radial`, `force` (a network) or `circle`. Most of the time the `Graph` component is simpler, because it measures its own labels, zooms and shows what belongs together.

Do you want components only? Register `drawings: false`.

## HTML pages

For what neither components nor `<svg>` can do, such as 3D, a small game or sound, the model may write a whole HTML page. This is off unless the catalog says `frames: true`.

````
```html run title="A dice" height=420
<!doctype html>
…
```
````

The page runs in a frame of its own, without a network and without your data. Libraries may come from `https://cdn.jsdelivr.net/npm/`. [What is protected](security.md#html-pages) says what such a frame can and cannot do.

## Web pages

Where the model can search the web, every page it found has a number, and it has to say which page something is from:

```jsx
Offshore wind grew by 9.4 GW last year[^3].

<Stat label="Added last year" value={cite(9.4, 3)} unit="GW" />

<Chart type="bar" data={[{ name: 'This year', value: cite(9.4, 3) }, { name: 'The year before', value: cite(7.1, 4) }]} x="name" y="value" />

<List items={[{ title: 'New rules for wind parks at sea[^3]', time: '10-28' }]} />
```

- `[^3]` stands for the sentence before it, and also works inside the text of components.
- `cite(value, page)` is the value itself, so it can be used in a calculation: `cite(9.4, 3) * 2`.
- Numbers have to be found on that page. `5,200`, `5200` and `５２００` are the same number. Dates such as "2026" or "Q3" are not checked.
- A page that does not exist and a number that is not on it both give an error.

## Changing what is there

To change a document, the model writes only the changes, as one or more of these blocks:

```
<<<<<<< SEARCH
<Slider label="At least" value={least} min={0} max={100} unit="cups" onChange={setLeast} />
=======
<Slider label="At least" value={least} min={0} max={200} unit="cups" onChange={setLeast} />
>>>>>>> REPLACE
```

The text under SEARCH has to be there exactly once. In a chat it may be from any earlier answer, and the result is a new answer. When a request has nothing to do with what is there, the model writes a new document.

## Limits

| Limit      | Default                             | Beyond it                                        |
| ---------- | ----------------------------------- | ------------------------------------------------ |
| `time`     | 250 ms for one calculation or event | That piece stops with an error, the others go on |
| `memory`   | 64 MB, with the data that was read  | The same                                         |
| `elements` | 2,000 in one interface              | The rest is not drawn, with an error             |
| `output`   | 4,000,000 characters for one prop   | That prop gives an error                         |

Functions that call each other too deeply are stopped as well. One pause of up to a second does not count, because then it is usually the computer that stood still. To change the limits, give the same `limits` to `Conversation` and to `useConversation` or `useChat`, or to `GeneratedUI`.

Nesting has a limit as well, which cannot be changed. Code that goes more than 500 levels deep gives an error. Quotes and marks such as `**` are only text beyond 20 levels, and lists go no further in than that.
