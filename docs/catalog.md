# Your own components, data and actions

[简体中文](zh-CN/catalog.md)

The catalog says which components there are, which data can be read and what an interface can ask for. It is plain data without React, so that server and page can share it, and it does four things at once:

- It becomes part of the instructions for the model, so write descriptions for the model: what is this, and when is it the right one?
- The compiler checks names against it.
- The runtime checks props and parameters against it.
- Tables and charts take names and units from it.

```ts
import { mergeCatalogs, type CatalogInput } from '@openagentui/core'
import { standardCatalog } from '@openagentui/react/catalog'

export const catalog: CatalogInput = mergeCatalogs(standardCatalog, {
  components: {
    Stars: { desc: 'Shows a rating from 0 to 5 as stars.', props: 'value: number', children: 'none', facts: ['value'] },
  },
  sources: {
    Books: {
      label: 'Books',
      desc: 'Books in the shop and how many were sold this year, one row for each book',
      fields: {
        title: { type: 'string', label: 'Title' },
        kind: { type: 'string', label: 'Kind', values: ['novel', 'history', 'science'] },
        sold: { type: 'number', label: 'Sold' },
        price: { type: 'number', label: 'Price', unit: '$' },
      },
      params: "kind?: 'novel' | 'history' | 'science'",
    },
  },
  actions: {
    order: { desc: 'Orders more copies of a book', params: 'title: string; copies: number' },
  },
})
```

Mistakes in it are found when the app starts and not when somebody asks a question.

## Components

| Field      | Meaning                                                                                             |
| ---------- | --------------------------------------------------------------------------------------------------- |
| `desc`     | One or two sentences for the model                                                                  |
| `props`    | In TypeScript: `"label: string; tone?: 'good' \| 'bad'; onPick?: (row: any) => void"`               |
| `children` | `none`, `inline` for a label on one line, `flow` for anything (default), or a list: `['Tab']`       |
| `parents`  | Where it may stand, if not everywhere: `['Tabs']`. See [What stands where](#what-stands-where)      |
| `example`  | One line that shows how it is used. Worth it where the props alone do not say enough                |
| `facts`    | Props that state facts. A number the model writes into them by itself is marked as having no source |
| `lookup`   | Props that name something to look up: `{ find: '$pictures' }`. See [Pictures](#pictures)            |
| `distinct` | Which rows would be drawn in one place. See [One row for each](#one-row-for-each)                   |
| `needs`    | Which fields rows have to have. See [Fields that rows need](#fields-that-rows-need)                 |

A prop of the type `url` only takes addresses that come from your data as they are, never one the model wrote.

On the page, hand over how your components look:

```tsx
import { LiveSurface, type Surface } from '@openagentui/react'

const parts = {
  Stars: ({ value }: { value: number }) => <p>{'★'.repeat(Math.round(value))}</p>,
}

export const Interface = ({ surface }: { surface: Surface }) => <LiveSurface surface={surface} parts={parts} />
```

Define `parts` outside of your components, so that it stays the same. It wins over the standard set, so you can also replace a component that is there: register it under the same name, and bring your own look.

Callbacks such as `onPick` arrive as ordinary functions. For a control of your own whose value changes quickly, such as a dial, call `onChange.latest(value)` instead of `onChange(value)`: while the interface is still busy with one value, only the newest waits. Besides its own props, a component gets:

| Prop       | Meaning                                                              |
| ---------- | -------------------------------------------------------------------- |
| `$pending` | Names of props whose data is still on its way. Show a placeholder    |
| `$error`   | Why there is nothing to show                                         |
| `$meta`    | Where each value came from, for `<OriginMark meta={$meta?.value} />` |
| `$news`    | How often new data has changed it. What people do does not count     |

Hooks for components: `useFormat()` for numbers, units and times in the language of the catalog, `useField($meta?.rows)` for what people call a field, `useWords()` for the few words of the standard set, and `useLookup()` for what `lookup` names. If you draw on a canvas, `onThemeChange()` tells you when the colours of the page changed.

### What stands where

Some components only make sense together. In the standard set, `Tabs` says `children: ['Tab']`, so that only a `Tab` may stand directly in it, and `Tab` says `parents: ['Tabs']`, so that it may stand nowhere else. `'root'` is the top level: `parents: ['root']` is for the few big parts a whole screen consists of. Groups (`<>`, `<div>`) in between do not count. A list of `children` may also name `'svg'`, for a drawing.

The model reads these rules. What it puts in the wrong place all the same, also by way of a loop, a condition or a component of its own, is drawn there, and is a mistake that it gets one chance to repair. So let your component show everything it gets as `children`, even what does not belong in it.

### One row for each

A chart of columns has one column for every name, a pie one slice, and a line one point. Two rows with the same name would end up in one place, where one hides the other, or the line jumps up and down. `distinct` says how to tell. In the standard set, `Chart` has:

```ts
const Chart = {
  distinct: [
    { rows: 'data', by: ['x'], also: 'group', value: 'y', when: { type: ['column', 'bar'] }, unless: 'stack' },
    { rows: 'data', by: ['x'], also: 'group', value: 'y', when: { type: ['line', 'area'] }, curve: true },
    { rows: 'data', by: ['x'], also: 'group', value: 'y', when: { type: ['radar'] } },
    { rows: 'data', by: ['x'], value: 'y', when: { type: ['pie', 'funnel'] } },
    { rows: 'data', by: ['x', 'group'], value: 'y', when: { type: ['heatmap'] } },
  ],
}
```

The first rule says that the rows in `data` have to differ in the field that `x` names. Where the model also gives a `group`, it is enough that they differ in one of the two. That is not so if `y` names several fields, because each of these is a group of its own. The last rule needs both, and says nothing where one is missing. A row that has no number in the field of `y` is in nobody's way. `when` and `unless` are for components where it depends on other props. With `curve`, a line may run back: where the numbers in `x` rise for a while and fall for a while, as they do for a magnet that is driven up and down, every row is a point of its own. `runsBack()` from `@openagentui/core` tells a component of yours the same.

Rows that share a place are drawn all the same, and they are a mistake that the model gets one chance to repair: only the model knows whether to add them up, to average them, or to tell them apart. So let your component make the best of them. In columns without groups, `Chart` shows every row: on top of each other, with the total at the end, or next to each other where a total would be wrong. In all others of these charts it adds the numbers up, or averages them where a total would be wrong, and says which of the two.

### Fields that rows need

A model may misspell the name of a field, or name one that has only text in it, such as "40 cups". Then there is nothing to draw. `needs` says how to tell. In the standard set, `Chart` has:

```ts
const Chart = {
  needs: [
    { rows: 'data', names: ['x', 'group'], numbers: ['y'], when: { type: ['column', 'bar', 'line', 'area'] } },
    {
      rows: 'data',
      names: ['x', 'group'],
      numbers: ['y'],
      belowZero: 'Use type="column" instead',
      when: { type: ['pie', 'radar', 'funnel', 'treemap'] },
    },
    { rows: 'data', names: ['group'], numbers: ['x', 'y', 'size'], when: { type: ['scatter'] } },
    { rows: 'data', names: ['x', 'y', 'group', 'size'], either: ['y', 'group', 'size'], when: { type: ['heatmap'] } },
    {
      rows: 'data',
      names: ['source', 'target'],
      numbers: ['value'],
      fixed: true,
      belowZero: 'Swap source and target of what flows back',
      when: { type: ['sankey'] },
    },
  ],
}
```

The first rule says that `x`, `group` and `y` name fields of the rows in `data`, and that the field of `y` has numbers in it. It is enough if one row has something there. A prop that is left out names nothing, and is no problem as long as there are other numbers to draw. With `either`, one of several props has to name numbers, as the others may be names: in a heat map, `y` can also be what stands beside the rows. With `fixed`, `names` and `numbers` are the fields themselves instead of props, because a flow always has the same ones.

What is missing is a mistake that the model gets one chance to repair. It reads which fields there are: `y names "cpus", which is not in data. Its fields are day, cups`. Where a data source has such a field but nothing to say in it, nobody made a mistake, and nothing is repaired. So your component still has to say something when there is nothing to draw. `Chart` says "No data to draw".

Some pictures have no room for numbers below zero: a slice, a stage, a tile and a flow are as large as their number, and a corner of a radar is as far out. With `belowZero`, such a number is a mistake as well, and what you write there tells the model what to do: `y names "profit", which has -47 in data. type="pie" cannot show numbers below zero. Use type="column" instead`. Rows that share a place have to be put together first, as a loss in one month may be none in the whole year. `Chart` does not wait for the model. It draws columns and says so below them, and where flows are below zero, it says that it cannot draw them. `belowZero()` from `@openagentui/core` finds such numbers for a component of yours, and passes over what is left when fractions are added up.

## Data

`fields` describes one row. `label` and `unit` end up in tables, on axes and in tooltips; `values` lists all values where there are only a few, and helps the model a lot. A currency sign as `unit` goes before the number, and "$m" makes "$120m".

`params` says what can be asked for. Whatever the model writes is checked against it before your code sees it. Keep it small, for example equality on a few fields. Comparing, sorting and adding up happens in the interface, with ordinary JavaScript.

You read the data, wherever it is:

```ts
import { Conversation, defineCatalog, systemPrompt } from '@openagentui/core'
import { catalog } from './catalog.ts'
import { readBooks } from './data.ts'

export const talk = new Conversation({
  catalog,
  system: systemPrompt({ catalog: defineCatalog(catalog) }),
  read: (source, params) => readBooks(source, params),
})
```

At most 5,000 rows of one request are kept (`maxRows`). The model never sees the rows. It knows the fields, and writes headings as expressions, such as `{best.title} sells best`. That is why the words fit the numbers.

Where a number came from is worked out by the compiler and followed at run time:

| Origin     | Meaning                                     | On screen                               |
| ---------- | ------------------------------------------- | --------------------------------------- |
| `data`     | Straight from your data                     | Nothing                                 |
| `derived`  | Calculated from it                          | Nothing                                 |
| `estimate` | Calculated from it and from what people set | "Estimate"                              |
| `input`    | What people set                             | Nothing                                 |
| `web`      | From a web page, and found in its text      | The name of the site, which leads there |
| `literal`  | Written by the model                        | "No source"                             |

If there are data sources, the last kind is marked, and the model is asked to correct it. In a chat about anything and everything, the model may use what it knows: without data sources, or with `unsourced: 'allow'`, nothing is marked.

## Actions

An interface can ask for something to happen with `dispatch('order', { … })`. Your app decides:

```tsx
import { type ConversationPort } from '@openagentui/core'
import { useChat } from '@openagentui/react'
import { catalog } from './catalog.ts'

export function useShop(connection: ConversationPort) {
  return useChat(connection, {
    catalog,
    onAction: (name, params) => {
      if (name !== 'order') return
      const { title, copies } = params as { title: string; copies: number }
      if (confirm(`Order ${copies} copies of ${title}?`)) console.log('ordered')
    },
  })
}
```

Your function only gets the `params` you declared, in their types, and nothing else. As with props, `"3"` becomes 3. If anything does not fit, the action does not happen. That is reported like any other mistake in a handler, to `onProblems` of `<GeneratedUI>`. An action without `params` takes none.

A pointer that only passes asks for nothing: `onPointerEnter`, `onPointerLeave` and `onPointerMove` can change the interface, and that is all. The same goes for events of your own components that have one of these names, or one such as `onMouseEnter`. Use them for whatever fires without a click.

Let people confirm whatever costs money, changes something or cannot be undone. The model wrote that button, and may have written it wrongly.

## Pictures

`Image` shows addresses that come from your data. To let the model illustrate its answers, add `pictureSearch` and say where pictures come from:

```ts
import { Conversation, defineCatalog, mergeCatalogs, systemPrompt } from '@openagentui/core'
import { pictureSearch, standardCatalog } from '@openagentui/react/catalog'
import { openversePictures } from '@openagentui/server'

const catalog = mergeCatalogs(standardCatalog, pictureSearch)
const pictures = openversePictures()

export const talk = new Conversation({
  mode: 'chat',
  catalog,
  system: systemPrompt({ mode: 'chat', catalog: defineCatalog(catalog) }),
  read: async (source, params) => (source === '$pictures' ? pictures((params as { find: string }).find) : []),
})
```

The model writes `<Image find="red panda on a branch" />`, and the search starts as soon as that is written. [Openverse](https://openverse.org) searches openly licensed pictures, and whom to name is shown below each of them. For your own archive, write a function that returns `{ url, alt, credit, page }` or a list of them.

## Drawings and HTML pages

The model may draw with `<svg>` where no component fits, unless you say `drawings: false`. With `frames: true` it may also write whole HTML pages, for 3D, sound and games. Read [what such a page can do](security.md#html-pages) first.

## Try it without a browser

`checkDocument` runs a document with real data in the same sandbox and tells you what went wrong. Use it in tests, or to compare models:

```ts
import { checkDocument, defineCatalog } from '@openagentui/core'
import { catalog } from './catalog.ts'
import { readBooks } from './data.ts'

const source = '<script>\nconst books = useData("Books")\n</script>\n\n{books.length} books'
const { problems, store } = await checkDocument(source, { catalog: defineCatalog(catalog), read: readBooks })
console.log(problems) // [] when all is well
console.log(store.text()) // what stands on screen
```

On a server that people are using, take `checkInThread` from `@openagentui/server` instead. It finds the same `problems` in a thread of its own, so that a program that never ends holds up nobody.
