import type { CatalogInput } from '@openagentui/core'

const TONES = "'neutral' | 'accent' | 'good' | 'warn' | 'bad'"

/**
 * The standard set. Plain data with no React in it, so a server can import it to build
 * the prompt and to compile. Nothing here knows what the interface is about.
 */
export const standardCatalog: CatalogInput = {
  components: {
    // Layout
    Row: {
      props: 'cols?: string',
      desc: {
        en: 'Things side by side. What does not fit goes on the next line. cols are the widths in proportion.',
        'zh-CN': '横向排开，放不下会自动换行。cols 是各列的宽度比例。',
      },
      example: '<Row cols="2:1">…</Row>',
    },
    Col: {
      desc: {
        en: 'Things below each other, for a column of a Row with several parts.',
        'zh-CN': '纵向排列。放在 Row 里，让一列里有上下几块。',
      },
    },
    Grid: {
      props: "cols?: number; min?: 'sm' | 'md' | 'lg'",
      desc: {
        en: 'Cells of the same width, as many beside each other as there is room for. For a list of cards. cols is the most in one line.',
        'zh-CN': '一格一格等宽排列，一行放得下几个就放几个。适合一组卡片。cols 是一行最多几个。',
      },
    },
    Panel: {
      props: 'title?: string; note?: string',
      desc: {
        en: 'An area with a title, for what belongs together. Not inside another one.',
        'zh-CN': '有标题的一块区域，把相关的内容归在一起。不要嵌套。',
      },
    },
    Box: {
      props: `tone?: ${TONES} | 'none'; dir?: 'col' | 'row'; gap?: 'none' | 'sm' | 'md' | 'lg'; pad?: 'none' | 'sm' | 'md' | 'lg'; align?: 'start' | 'center' | 'end' | 'stretch'; justify?: 'start' | 'center' | 'end' | 'between'; border?: boolean; grow?: number; onClick?: () => void`,
      desc: {
        en: 'The basic building block: a small area on a soft background, for a card, or for what should stand out. dir says how its content is arranged. With onClick it can be pressed.',
        'zh-CN':
          '最基本的积木：带浅底色的一小块，用来做卡片，或者突出一小段内容。dir 决定里面怎么排。写了 onClick 就可以点。',
      },
      example:
        '<Box dir="row" justify="between" align="center" tone={on ? \'accent\' : \'neutral\'} onClick={() => setOn(!on)}>…</Box>',
    },
    Tabs: {
      desc: {
        en: 'Several views of which one is shown. Nothing important may be hidden in the later ones.',
        'zh-CN': '几个页签，一次看一个。重要的内容不要藏在后面的页签里。',
      },
      children: ['Tab'],
      example: '<Tabs><Tab title="…">…</Tab><Tab title="…">…</Tab></Tabs>',
    },
    Tab: {
      props: 'title: string',
      desc: { en: 'One of the views in Tabs.', 'zh-CN': 'Tabs 里的一页。' },
      parents: ['Tabs'],
    },
    Details: {
      props: 'title: string; open?: boolean',
      desc: {
        en: 'Folded up under its title until somebody opens it. For what only some want to read, such as a derivation or the sources. Nothing important.',
        'zh-CN': '折叠起来的一段，点标题展开。放只有一部分人想看的，比如推导过程、口径说明。重要的内容不要放进来。',
      },
    },
    Divider: { desc: { en: 'A line between two parts.', 'zh-CN': '分隔线。' }, children: 'none' },

    // Words
    Text: {
      props: `size?: 'sm' | 'md' | 'lg' | 'xl' | 'hero'; tone?: 'normal' | 'muted' | 'accent' | 'good' | 'warn' | 'bad'; strong?: boolean`,
      desc: {
        en: 'Text that is larger or smaller than the rest. Ordinary text is Markdown and needs no component.',
        'zh-CN': '比正文大或小的文字。正文直接写 Markdown，不用它。',
      },
      children: 'inline',
    },
    Badge: {
      props: `tone?: ${TONES}`,
      desc: { en: 'A very short state or category.', 'zh-CN': '很短的状态或分类标签。' },
      children: 'inline',
    },
    Link: {
      props: 'to: url',
      desc: {
        en: 'Leads to an address that is in the data. to is that field as it is, never an address of your own.',
        'zh-CN': '通向数据里的一个网址。to 只能原样用数据里的字段，不能自己写地址。',
      },
      children: 'inline',
      example: {
        en: '<Link to={article.url}>{article.title}</Link>',
        'zh-CN': '<Link to={article.url}>{article.title}</Link>',
      },
    },
    Callout: {
      props: "title?: string; tone?: 'info' | 'good' | 'warn' | 'bad'",
      desc: { en: 'One thing people should not miss.', 'zh-CN': '一条需要注意的话。' },
    },

    // Data
    Stat: {
      props:
        "label: string; value: number | string; unit?: string; digits?: number; delta?: number; deltaLabel?: string; note?: string; size?: 'md' | 'lg' | 'hero'; warnBelow?: number; warnAbove?: number",
      desc: {
        en: 'One important number. value is the plain number; separators and decimals are taken care of. delta is the change in percent and gets its arrow by itself. warnBelow and warnAbove are limits that people have named; beyond them the number stands out.',
        'zh-CN':
          '一个关键数字。value 传数值，千分位和小数位会自动处理。delta 是变化的百分比，正负自动带箭头。warnBelow 和 warnAbove 写人们说过的下限和上限，超出时会标出来。',
      },
      children: 'none',
      facts: ['value', 'delta'],
      example: {
        en: '<Stat label="Output" value={d.output} unit="t" delta={d.growth} deltaLabel="on last year" />',
        'zh-CN': '<Stat label="产值" value={d.output} unit="亿元" delta={d.growth} deltaLabel="同比" />',
      },
    },
    Chart: {
      props:
        "type: 'column' | 'bar' | 'line' | 'area' | 'pie' | 'radar' | 'scatter' | 'heatmap' | 'funnel' | 'treemap' | 'sankey'; data: any[]; x?: string; y?: string | string[]; names?: string[]; group?: string; size?: string; stack?: boolean; title?: string; unit?: string; mark?: 'mean' | 'max' | 'min' | 'last'; height?: 'sm' | 'md' | 'lg'; onPick?: (row: any) => void",
      desc: {
        en: 'A chart. data is a list of objects, x and y are names of fields; y can be several, or group names the field that tells the series apart. column or bar to compare, line or area over time, pie for shares, none of them below zero, radar for several measures, scatter for how two numbers relate, heatmap for a number over two things at once, such as weekday and hour (x is the columns, group the rows, y the number), sankey for flows (rows with source, target, value). column, bar, line, area, pie, radar, funnel and heatmap take one row for each x, or for each x and group, so add up or average first where there are more. onPick gets the row that was clicked.',
        'zh-CN':
          '图表。data 是一组对象，x 和 y 写字段名；y 可以写多个字段，或用 group 指定分组字段。类别对比用 column 或 bar，时间变化用 line 或 area，占比用 pie（不能有负数），多维对比用 radar，两个数值的关系用 scatter，一个数随两种分类变化（比如星期和小时）用 heatmap（x 是列，group 是行，y 是数值），流向用 sankey（每行 source、target、value）。column、bar、line、area、pie、radar、funnel 和 heatmap 里每个 x 只放一行，有 group 时每个 x 和 group 一行，多出来的先汇总。onPick 在点某一项时收到那一行。',
      },
      children: 'none',
      facts: ['data'],
      distinct: [
        { rows: 'data', by: ['x'], also: 'group', value: 'y', when: { type: ['column', 'bar'] }, unless: 'stack' },
        { rows: 'data', by: ['x'], also: 'group', value: 'y', when: { type: ['line', 'area'] }, curve: true },
        { rows: 'data', by: ['x'], also: 'group', value: 'y', when: { type: ['radar'] } },
        { rows: 'data', by: ['x'], value: 'y', when: { type: ['pie', 'funnel'] } },
        // Without a group, a heat map finds out by itself what its rows are.
        { rows: 'data', by: ['x', 'group'], value: 'y', when: { type: ['heatmap'] } },
      ],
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
        // In a heat map, y may also be the names of its rows. Then group or size has the numbers.
        {
          rows: 'data',
          names: ['x', 'y', 'group', 'size'],
          either: ['y', 'group', 'size'],
          when: { type: ['heatmap'] },
        },
        {
          rows: 'data',
          names: ['source', 'target'],
          numbers: ['value'],
          fixed: true,
          belowZero: 'Swap source and target of what flows back',
          when: { type: ['sankey'] },
        },
      ],
      example: '<Chart type="bar" data={rows} x="name" y="output" />',
    },
    Graph: {
      props: `links: { source: string; target: string; label?: string; tone?: ${TONES} }[]; nodes?: { id: string; label?: string; note?: string; value?: string | number; unit?: string; group?: string; tone?: ${TONES} }[]; kind?: 'layers' | 'tree' | 'radial' | 'force' | 'circle'; direction?: 'right' | 'down'; title?: string; height?: 'sm' | 'md' | 'lg'; picked?: string; onPick?: (node: any) => void`,
      desc: {
        en: 'Things and how they are connected, arranged by itself: steps, causes, supply chains, organisations, relations. kind: layers where everything points one way (default), tree for who belongs to whom, radial for a tree around a centre, force for a network, circle for a few that are all connected. Leave out direction, and the one that fits is chosen. nodes can be left out when their names in links are enough. onPick gets the node that was clicked.',
        'zh-CN':
          '东西和它们之间的关系，位置自动排好：流程、因果、供应链、组织架构、关系网。kind：layers 是有方向的一层层（默认），tree 是上下级，radial 是围着中心展开的树，force 是没有方向的关系网，circle 是少数几个互相都有联系。direction 不写就自动选放得下的方向。links 里有名字就够时，nodes 可以不写。onPick 在点某个节点时收到那个节点。',
      },
      children: 'none',
      facts: ['nodes'],
      example: '<Graph nodes={plants.map(p => ({ id: p.id, label: p.name, value: p.output }))} links={supplies} />',
    },
    Table: {
      props:
        'rows: any[]; columns?: (string | { key: string; label?: string; unit?: string; digits?: number })[]; limit?: number; onPick?: (row: any) => void',
      desc: {
        en: 'Rows in detail. People can sort them by any column, and open those beyond limit (50). Without columns, all fields are shown under the names people know them by. onPick gets the row that was clicked.',
        'zh-CN':
          '明细表。点表头就能排序，超出 limit（默认 50）的行可以点开。columns 不写就显示全部字段，表头自动用中文名。onPick 在点某一行时收到那一行。',
      },
      children: 'none',
      facts: ['rows'],
    },
    List: {
      props: `items: { title: string; note?: string; tag?: string; tone?: ${TONES}; time?: string }[]; limit?: number; onPick?: (item: any) => void`,
      desc: {
        en: 'Entries, such as news, events or tasks. People can open those beyond limit (8). onPick gets the entry that was clicked.',
        'zh-CN': '一条条的内容，比如新闻、事件、待办。超出 limit（默认 8）的可以点开。onPick 在点某一条时收到那一条。',
      },
      children: 'none',
      facts: ['items'],
    },
    Timeline: {
      props: `items: { time: string; title: string; note?: string; tone?: ${TONES} }[]`,
      desc: { en: 'What happened when, in order.', 'zh-CN': '按时间排开的经过。' },
      children: 'none',
      facts: ['items'],
    },
    Steps: {
      props:
        "items: { title: string; note?: string; status?: 'done' | 'now' | 'todo' | 'failed' }[]; dir?: 'col' | 'row'",
      desc: {
        en: 'What to do one after the other, or how far something is. Without status they are just numbered.',
        'zh-CN': '一步一步怎么做，或者进行到哪一步。不写 status 就只是编号。',
      },
      children: 'none',
    },
    Meter: {
      props:
        "label: string; value: number; max?: number; unit?: string; target?: number; tone?: 'accent' | 'good' | 'warn' | 'bad'",
      desc: {
        en: 'How much of something is done or used. target marks where it should be.',
        'zh-CN': '完成度或占比。target 会在条上标出目标位置。',
      },
      children: 'none',
      facts: ['value'],
    },
    Image: {
      props: "src: url; alt: string; caption?: string; ratio?: 'wide' | 'square' | 'tall'",
      desc: {
        en: 'A picture. src is a field of the data as it is, never an address of your own.',
        'zh-CN': '图片。src 只能原样用数据里的字段，不能自己写地址。',
      },
      children: 'none',
    },

    // Controls
    Slider: {
      props:
        'label: string; value: number; min?: number; max?: number; step?: number; unit?: string; onChange: (v: number) => void',
      desc: { en: 'Picks a number by dragging.', 'zh-CN': '拖动选一个数值。' },
      children: 'none',
      example: {
        en: '<Slider label="Growth" value={rate} min={0} max={10} step={0.5} unit="%" onChange={setRate} />',
        'zh-CN': '<Slider label="涨幅" value={rate} min={0} max={10} step={0.5} unit="%" onChange={setRate} />',
      },
    },
    Segmented: {
      props:
        'value: string | number; options: (string | { value: string | number; label: string })[]; label?: string; onChange: (v: any) => void',
      desc: {
        en: 'One of a few options, all of them visible. For 2 to 5 short ones.',
        'zh-CN': '几个选项里选一个，选项都摆在外面。适合 2 到 5 个短选项。',
      },
      children: 'none',
    },
    Select: {
      props:
        'label: string; value: string | number; options: (string | { value: string | number; label: string })[]; onChange: (v: any) => void',
      desc: { en: 'One of many options, from a menu.', 'zh-CN': '下拉选一个。选项超过 5 个时用它。' },
      children: 'none',
    },
    MultiSelect: {
      props:
        'label: string; value: (string | number)[]; options: (string | { value: string | number; label: string })[]; placeholder?: string; onChange: (v: any[]) => void',
      desc: {
        en: 'Several of many options, from a menu. value is a list. placeholder says what an empty one means.',
        'zh-CN': '下拉选几个，value 是数组。placeholder 写一个都没选时是什么意思。',
      },
      children: 'none',
      example: {
        en: '<MultiSelect label="Shops" value={shops} options={names} placeholder="All" onChange={setShops} /> with rows.filter(r => !shops.length || shops.includes(r.shop))',
        'zh-CN':
          '<MultiSelect label="门店" value={shops} options={names} placeholder="全部" onChange={setShops} />，配合 rows.filter(r => !shops.length || shops.includes(r.shop))',
      },
    },
    Toggle: {
      props: 'label: string; value: boolean; onChange: (v: boolean) => void',
      desc: { en: 'Turns something on or off.', 'zh-CN': '开关。' },
      children: 'none',
    },
    Checkbox: {
      props: 'label: string; value: boolean; onChange: (v: boolean) => void',
      desc: { en: 'Ticks something off.', 'zh-CN': '勾选框，用来打勾。' },
      children: 'none',
    },
    NumberInput: {
      props:
        'label: string; value: number; min?: number; max?: number; step?: number; unit?: string; onChange: (v: number) => void',
      desc: { en: 'Takes an exact number.', 'zh-CN': '输入一个数值。' },
      children: 'none',
    },
    TextInput: {
      props: 'label: string; value: string; placeholder?: string; onChange: (v: string) => void',
      desc: { en: 'Takes some text.', 'zh-CN': '输入一段文字。' },
      children: 'none',
    },
    DateInput: {
      props:
        'label: string; value?: string | { from?: string; to?: string }; range?: boolean; min?: string; max?: string; onChange: (v: any) => void',
      desc: {
        en: 'Picks a day from a calendar, as text such as "2026-03-15". With range two days: { from, to }.',
        'zh-CN': '在日历上选一天，值是 "2026-03-15" 这样的文字。写了 range 就选起止两天，值是 { from, to }。',
      },
      children: 'none',
      example: {
        en: '<DateInput label="Period" range value={span} onChange={setSpan} /> with rows.filter(r => r.date >= span.from && r.date <= span.to)',
        'zh-CN':
          '<DateInput label="时间" range value={span} onChange={setSpan} />，配合 rows.filter(r => r.date >= span.from && r.date <= span.to)',
      },
    },
    Button: {
      props: "onClick: () => void; tone?: 'main' | 'normal' | 'quiet'; disabled?: boolean",
      desc: { en: 'A button. At most one main in an area.', 'zh-CN': '按钮。一块区域里最多一个 main。' },
      children: 'inline',
    },
  },
}

/**
 * Lets the model illustrate things: add this to the catalog when your app can look for pictures.
 * It then gets to read "$pictures" with { find: 'red panda' }, and answers with
 * { url, alt?, width?, height?, page?, credit? } or a list of them.
 */
export const pictureSearch: CatalogInput = {
  components: {
    Image: {
      props: "find?: string; src?: url; alt?: string; caption?: string; ratio?: 'wide' | 'square' | 'tall'",
      desc: {
        en: 'A picture. find says in a few specific words what it should show, and the app looks for one. Or src is a field of the data as it is. Never write an address yourself.',
        'zh-CN': '图片。find 用几个具体的词写要什么图，应用会去找。或者 src 原样用数据里的字段。不要自己写地址。',
      },
      children: 'none',
      example: '<Image find="red panda on a branch" caption="…" />',
      lookup: { find: '$pictures' },
    },
  },
}
