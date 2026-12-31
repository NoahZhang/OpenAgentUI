# 标准组件

[English](../components.md)

这份清单由 [`packages/react/src/catalog.ts`](../../packages/react/src/catalog.ts) 生成，模型看到的也是同一份说明，所以描述是写给模型看的。组件的样子由主题决定，因此都没有颜色、尺寸和类名这类属性。

用不到的可以去掉，也可以加自己的，见[登记组件、数据和动作](catalog.md)。想动手试，运行 `npm run playground`，选「组件一览」。

## 排版

### Row

横向排开，放不下会自动换行。cols 是各列的宽度比例。

```
cols?: string
```

```
<Row cols="2:1">…</Row>
```

### Col

纵向排列。放在 Row 里，让一列里有上下几块。

### Grid

一格一格等宽排列，一行放得下几个就放几个。适合一组卡片。cols 是一行最多几个。

```
cols?: number
min?: 'sm' | 'md' | 'lg'
```

### Panel

有标题的一块区域，把相关的内容归在一起。不要嵌套。

```
title?: string
note?: string
```

### Box

最基本的积木：带浅底色的一小块，用来做卡片，或者突出一小段内容。dir 决定里面怎么排。写了 onClick 就可以点。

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

几个页签，一次看一个。重要的内容不要藏在后面的页签里。

```
<Tabs><Tab title="…">…</Tab><Tab title="…">…</Tab></Tabs>
```

### Tab

Tabs 里的一页。

```
title: string
```

### Details

折叠起来的一段，点标题展开。放只有一部分人想看的，比如推导过程、口径说明。重要的内容不要放进来。

```
title: string
open?: boolean
```

### Divider

分隔线。

## 文字

### Text

比正文大或小的文字。正文直接写 Markdown，不用它。

```
size?: 'sm' | 'md' | 'lg' | 'xl' | 'hero'
tone?: 'normal' | 'muted' | 'accent' | 'good' | 'warn' | 'bad'
strong?: boolean
```

### Badge

很短的状态或分类标签。

```
tone?: 'neutral' | 'accent' | 'good' | 'warn' | 'bad'
```

### Link

通向数据里的一个网址。to 只能原样用数据里的字段，不能自己写地址。

```
to: url
```

```
<Link to={article.url}>{article.title}</Link>
```

### Callout

一条需要注意的话。

```
title?: string
tone?: 'info' | 'good' | 'warn' | 'bad'
```

## 数据

### Stat

一个关键数字。value 传数值，千分位和小数位会自动处理。delta 是变化的百分比，正负自动带箭头。warnBelow 和 warnAbove 写人们说过的下限和上限，超出时会标出来。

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
<Stat label="产值" value={d.output} unit="亿元" delta={d.growth} deltaLabel="同比" />
```

### Chart

图表。data 是一组对象，x 和 y 写字段名；y 可以写多个字段，或用 group 指定分组字段。类别对比用 column 或 bar，时间变化用 line 或 area，占比用 pie（不能有负数），多维对比用 radar，两个数值的关系用 scatter，一个数随两种分类变化（比如星期和小时）用 heatmap（x 是列，group 是行，y 是数值），流向用 sankey（每行 source、target、value）。column、bar、line、area、pie、radar、funnel 和 heatmap 里每个 x 只放一行，有 group 时每个 x 和 group 一行，多出来的先汇总。onPick 在点某一项时收到那一行。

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

东西和它们之间的关系，位置自动排好：流程、因果、供应链、组织架构、关系网。kind：layers 是有方向的一层层（默认），tree 是上下级，radial 是围着中心展开的树，force 是没有方向的关系网，circle 是少数几个互相都有联系。direction 不写就自动选放得下的方向。links 里有名字就够时，nodes 可以不写。onPick 在点某个节点时收到那个节点。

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

明细表。点表头就能排序，超出 limit（默认 50）的行可以点开。columns 不写就显示全部字段，表头自动用中文名。onPick 在点某一行时收到那一行。

```
rows: any[]
columns?: (string | { key: string; label?: string; unit?: string; digits?: number })[]
limit?: number
onPick?: (row: any) => void
```

### List

一条条的内容，比如新闻、事件、待办。超出 limit（默认 8）的可以点开。onPick 在点某一条时收到那一条。

```
items: { title: string; note?: string; tag?: string; tone?: 'neutral' | 'accent' | 'good' | 'warn' | 'bad'; time?: string }[]
limit?: number
onPick?: (item: any) => void
```

### Timeline

按时间排开的经过。

```
items: { time: string; title: string; note?: string; tone?: 'neutral' | 'accent' | 'good' | 'warn' | 'bad' }[]
```

### Steps

一步一步怎么做，或者进行到哪一步。不写 status 就只是编号。

```
items: { title: string; note?: string; status?: 'done' | 'now' | 'todo' | 'failed' }[]
dir?: 'col' | 'row'
```

### Meter

完成度或占比。target 会在条上标出目标位置。

```
label: string
value: number
max?: number
unit?: string
target?: number
tone?: 'accent' | 'good' | 'warn' | 'bad'
```

### Image

图片。src 只能原样用数据里的字段，不能自己写地址。

```
src: url
alt: string
caption?: string
ratio?: 'wide' | 'square' | 'tall'
```

## 控件

### Slider

拖动选一个数值。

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
<Slider label="涨幅" value={rate} min={0} max={10} step={0.5} unit="%" onChange={setRate} />
```

### Segmented

几个选项里选一个，选项都摆在外面。适合 2 到 5 个短选项。

```
value: string | number
options: (string | { value: string | number; label: string })[]
label?: string
onChange: (v: any) => void
```

### Select

下拉选一个。选项超过 5 个时用它。

```
label: string
value: string | number
options: (string | { value: string | number; label: string })[]
onChange: (v: any) => void
```

### MultiSelect

下拉选几个，value 是数组。placeholder 写一个都没选时是什么意思。

```
label: string
value: (string | number)[]
options: (string | { value: string | number; label: string })[]
placeholder?: string
onChange: (v: any[]) => void
```

```
<MultiSelect label="门店" value={shops} options={names} placeholder="全部" onChange={setShops} />，配合 rows.filter(r => !shops.length || shops.includes(r.shop))
```

### Toggle

开关。

```
label: string
value: boolean
onChange: (v: boolean) => void
```

### Checkbox

勾选框，用来打勾。

```
label: string
value: boolean
onChange: (v: boolean) => void
```

### NumberInput

输入一个数值。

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

输入一段文字。

```
label: string
value: string
placeholder?: string
onChange: (v: string) => void
```

### DateInput

在日历上选一天，值是 "2026-03-15" 这样的文字。写了 range 就选起止两天，值是 { from, to }。

```
label: string
value?: string | { from?: string; to?: string }
range?: boolean
min?: string
max?: string
onChange: (v: any) => void
```

```
<DateInput label="时间" range value={span} onChange={setSpan} />，配合 rows.filter(r => r.date >= span.from && r.date <= span.to)
```

### Button

按钮。一块区域里最多一个 main。

```
onClick: () => void
tone?: 'main' | 'normal' | 'quiet'
disabled?: boolean
```
