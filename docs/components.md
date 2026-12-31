# Standard components

[简体中文](zh-CN/components.md)

This list is made from [`packages/react/src/catalog.ts`](../packages/react/src/catalog.ts), which is also what the model reads. Descriptions are written for the model. How a component looks is decided by the theme, so none of them takes colours, sizes or class names.

Leave out what an app does not need, and add your own: see [Your own components, data and actions](catalog.md). To try them, run `npm run playground` and pick "All components".

## Layout

### Row

Things side by side. What does not fit goes on the next line. cols are the widths in proportion.

```
cols?: string
```

```
<Row cols="2:1">…</Row>
```

### Col

Things below each other, for a column of a Row with several parts.

### Grid

Cells of the same width, as many beside each other as there is room for. For a list of cards. cols is the most in one line.

```
cols?: number
min?: 'sm' | 'md' | 'lg'
```

### Panel

An area with a title, for what belongs together. Not inside another one.

```
title?: string
note?: string
```

### Box

The basic building block: a small area on a soft background, for a card, or for what should stand out. dir says how its content is arranged. With onClick it can be pressed.

```
tone?: 'neutral' | 'accent' | 'good' | 'warn' | 'bad' | 'none'
dir?: 'col' | 'row'
gap?: 'none' | 'sm' | 'md' | 'lg'
pad?: 'none' | 'sm' | 'md' | 'lg'
align?: 'start' | 'center' | 'end' | 'stretch'
justify?: 'start' | 'center' | 'end' | 'between'
border?: boolean
grow?: number
onClick?: () => void
```

```
<Box dir="row" justify="between" align="center" tone={on ? 'accent' : 'neutral'} onClick={() => setOn(!on)}>…</Box>
```

### Tabs

Several views of which one is shown. Nothing important may be hidden in the later ones.

```
<Tabs><Tab title="…">…</Tab><Tab title="…">…</Tab></Tabs>
```

### Tab

One of the views in Tabs.

```
title: string
```

### Details

Folded up under its title until somebody opens it. For what only some want to read, such as a derivation or the sources. Nothing important.

```
title: string
open?: boolean
```

### Divider

A line between two parts.

## Words

### Text

Text that is larger or smaller than the rest. Ordinary text is Markdown and needs no component.

```
size?: 'sm' | 'md' | 'lg' | 'xl' | 'hero'
tone?: 'normal' | 'muted' | 'accent' | 'good' | 'warn' | 'bad'
strong?: boolean
```

### Badge

A very short state or category.

```
tone?: 'neutral' | 'accent' | 'good' | 'warn' | 'bad'
```

### Link

Leads to an address that is in the data. to is that field as it is, never an address of your own.

```
to: url
```

```
<Link to={article.url}>{article.title}</Link>
```

### Callout

One thing people should not miss.

```
title?: string
tone?: 'info' | 'good' | 'warn' | 'bad'
```

## Data

### Stat

One important number. value is the plain number; separators and decimals are taken care of. delta is the change in percent and gets its arrow by itself. warnBelow and warnAbove are limits that people have named; beyond them the number stands out.

```
label: string
value: number | string
unit?: string
digits?: number
delta?: number
deltaLabel?: string
note?: string
size?: 'md' | 'lg' | 'hero'
warnBelow?: number
warnAbove?: number
```

```
<Stat label="Output" value={d.output} unit="t" delta={d.growth} deltaLabel="on last year" />
```

### Chart

A chart. data is a list of objects, x and y are names of fields; y can be several, or group names the field that tells the series apart. column or bar to compare, line or area over time, pie for shares, none of them below zero, radar for several measures, scatter for how two numbers relate, heatmap for a number over two things at once, such as weekday and hour (x is the columns, group the rows, y the number), sankey for flows (rows with source, target, value). column, bar, line, area, pie, radar, funnel and heatmap take one row for each x, or for each x and group, so add up or average first where there are more. onPick gets the row that was clicked.

```
type: 'column' | 'bar' | 'line' | 'area' | 'pie' | 'radar' | 'scatter' | 'heatmap' | 'funnel' | 'treemap' | 'sankey'
data: any[]
x?: string
y?: string | string[]
names?: string[]
group?: string
size?: string
stack?: boolean
title?: string
unit?: string
mark?: 'mean' | 'max' | 'min' | 'last'
height?: 'sm' | 'md' | 'lg'
onPick?: (row: any) => void
```

```
<Chart type="bar" data={rows} x="name" y="output" />
```

### Graph

Things and how they are connected, arranged by itself: steps, causes, supply chains, organisations, relations. kind: layers where everything points one way (default), tree for who belongs to whom, radial for a tree around a centre, force for a network, circle for a few that are all connected. Leave out direction, and the one that fits is chosen. nodes can be left out when their names in links are enough. onPick gets the node that was clicked.

```
links: { source: string; target: string; label?: string; tone?: 'neutral' | 'accent' | 'good' | 'warn' | 'bad' }[]
nodes?: { id: string; label?: string; note?: string; value?: string | number; unit?: string; group?: string; tone?: 'neutral' | 'accent' | 'good' | 'warn' | 'bad' }[]
kind?: 'layers' | 'tree' | 'radial' | 'force' | 'circle'
direction?: 'right' | 'down'
title?: string
height?: 'sm' | 'md' | 'lg'
picked?: string
onPick?: (node: any) => void
```

```
<Graph nodes={plants.map(p => ({ id: p.id, label: p.name, value: p.output }))} links={supplies} />
```

### Table

Rows in detail. People can sort them by any column, and open those beyond limit (50). Without columns, all fields are shown under the names people know them by. onPick gets the row that was clicked.

```
rows: any[]
columns?: (string | { key: string; label?: string; unit?: string; digits?: number })[]
limit?: number
onPick?: (row: any) => void
```

### List

Entries, such as news, events or tasks. People can open those beyond limit (8). onPick gets the entry that was clicked.

```
items: { title: string; note?: string; tag?: string; tone?: 'neutral' | 'accent' | 'good' | 'warn' | 'bad'; time?: string }[]
limit?: number
onPick?: (item: any) => void
```

### Timeline

What happened when, in order.

```
items: { time: string; title: string; note?: string; tone?: 'neutral' | 'accent' | 'good' | 'warn' | 'bad' }[]
```

### Steps

What to do one after the other, or how far something is. Without status they are just numbered.

```
items: { title: string; note?: string; status?: 'done' | 'now' | 'todo' | 'failed' }[]
dir?: 'col' | 'row'
```

### Meter

How much of something is done or used. target marks where it should be.

```
label: string
value: number
max?: number
unit?: string
target?: number
tone?: 'accent' | 'good' | 'warn' | 'bad'
```

### Image

A picture. src is a field of the data as it is, never an address of your own.

```
src: url
alt: string
caption?: string
ratio?: 'wide' | 'square' | 'tall'
```

## Controls

### Slider

Picks a number by dragging.

```
label: string
value: number
min?: number
max?: number
step?: number
unit?: string
onChange: (v: number) => void
```

```
<Slider label="Growth" value={rate} min={0} max={10} step={0.5} unit="%" onChange={setRate} />
```

### Segmented

One of a few options, all of them visible. For 2 to 5 short ones.

```
value: string | number
options: (string | { value: string | number; label: string })[]
label?: string
onChange: (v: any) => void
```

### Select

One of many options, from a menu.

```
label: string
value: string | number
options: (string | { value: string | number; label: string })[]
onChange: (v: any) => void
```

### MultiSelect

Several of many options, from a menu. value is a list. placeholder says what an empty one means.

```
label: string
value: (string | number)[]
options: (string | { value: string | number; label: string })[]
placeholder?: string
onChange: (v: any[]) => void
```

```
<MultiSelect label="Shops" value={shops} options={names} placeholder="All" onChange={setShops} /> with rows.filter(r => !shops.length || shops.includes(r.shop))
```

### Toggle

Turns something on or off.

```
label: string
value: boolean
onChange: (v: boolean) => void
```

### Checkbox

Ticks something off.

```
label: string
value: boolean
onChange: (v: boolean) => void
```

### NumberInput

Takes an exact number.

```
label: string
value: number
min?: number
max?: number
step?: number
unit?: string
onChange: (v: number) => void
```

### TextInput

Takes some text.

```
label: string
value: string
placeholder?: string
onChange: (v: string) => void
```

### DateInput

Picks a day from a calendar, as text such as "2026-03-15". With range two days: { from, to }.

```
label: string
value?: string | { from?: string; to?: string }
range?: boolean
min?: string
max?: string
onChange: (v: any) => void
```

```
<DateInput label="Period" range value={span} onChange={setSpan} /> with rows.filter(r => r.date >= span.from && r.date <= span.to)
```

### Button

A button. At most one main in an area.

```
onClick: () => void
tone?: 'main' | 'normal' | 'quiet'
disabled?: boolean
```
