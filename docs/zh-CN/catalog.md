# 登记组件、数据和动作

[English](../catalog.md)

登记表写明有哪些组件、能读哪些数据、界面能请求做什么。它是普通的数据，不含 React，所以服务端和页面可以共用一份。它同时管四件事：

- 它会写进给模型的说明里，所以描述是写给模型看的：这是什么，什么时候该用它？
- 编译时，名字按它核对。
- 运行时，属性和参数按它检查。
- 表格和图表从它这里取名称和单位。

```ts
import { mergeCatalogs, type CatalogInput } from '@openagentui/core'
import { standardCatalog } from '@openagentui/react/catalog'

export const catalog: CatalogInput = mergeCatalogs(standardCatalog, {
  language: 'zh-CN',
  components: {
    Stars: { desc: '用星星表示 0 到 5 的评分。', props: 'value: number', children: 'none', facts: ['value'] },
  },
  sources: {
    Books: {
      label: '图书',
      desc: '店里的书和今年卖出的册数，每本书一行',
      fields: {
        title: { type: 'string', label: '书名' },
        kind: { type: 'string', label: '类别', values: ['小说', '历史', '科普'] },
        sold: { type: 'number', label: '销量', unit: '册' },
        price: { type: 'number', label: '定价', unit: '元' },
      },
      params: "kind?: '小说' | '历史' | '科普'",
    },
  },
  actions: {
    order: { desc: '再进一些某本书', params: 'title: string; copies: number' },
  },
})
```

写错了，应用启动时就会报错，不用等到有人提问。

## 组件

| 字段       | 含义                                                                                         |
| ---------- | -------------------------------------------------------------------------------------------- |
| `desc`     | 一两句话，写给模型看                                                                         |
| `props`    | 用 TypeScript 的写法：`"label: string; tone?: 'good' \| 'bad'; onPick?: (row: any) => void"` |
| `children` | `none` 没有内容，`inline` 一行文字，`flow` 什么都可以放（默认），或者一份清单：`['Tab']`     |
| `parents`  | 只能放在哪里，不限就不写：`['Tabs']`，见[什么能放在哪里](#什么能放在哪里)                    |
| `example`  | 一行用法。光看属性不够明白时才需要                                                           |
| `facts`    | 哪些属性说的是事实。模型自己写进去的数字会标成没有来源                                       |
| `lookup`   | 哪些属性是要去找的东西：`{ find: '$pictures' }`，见[图片](#图片)                             |
| `distinct` | 哪些行会画在同一个位置，见[每个类别只放一行](#每个类别只放一行)                              |
| `needs`    | 每行必须有哪些字段，见[行里要有的字段](#行里要有的字段)                                      |

类型写成 `url` 的属性，只接受你的数据里原有的网址，模型自己写的不行。

组件长什么样，在页面里给出：

```tsx
import { LiveSurface, type Surface } from '@openagentui/react'

const parts = {
  Stars: ({ value }: { value: number }) => <p>{'★'.repeat(Math.round(value))}</p>,
}

export const Interface = ({ surface }: { surface: Surface }) => <LiveSurface surface={surface} parts={parts} />
```

`parts` 要写在组件外面，这样它一直是同一个对象。它优先于自带的组件，所以也可以换掉某个自带组件：用同样的名字登记，再给出自己的样子。

`onPick` 这类回调收到时就是普通函数。自己写的控件，值会很快地变（比如旋钮），就用 `onChange.latest(value)` 代替 `onChange(value)`：界面还在算上一个值时，只留最新的一个在等。除了自己的属性，组件还会收到：

| 属性       | 含义                                                          |
| ---------- | ------------------------------------------------------------- |
| `$pending` | 哪些属性的数据还没到。这时显示占位                            |
| `$error`   | 为什么没有东西可以显示                                        |
| `$meta`    | 每个值是从哪里来的，交给 `<OriginMark meta={$meta?.value} />` |
| `$news`    | 重新读到的数据改变了它，这个数就加一；用户自己引起的变化不算  |

写组件时可以用这些 Hook：`useFormat()` 按登记表的语言写数字、单位和时间；`useField($meta?.rows)` 查字段的显示名称；`useWords()` 取自带组件用到的几个词；`useLookup()` 取 `lookup` 要找的东西。在画布上画图的组件，可以用 `onThemeChange()` 知道页面颜色什么时候变了。

### 什么能放在哪里

有些组件要放在一起才有意义。自带的 `Tabs` 写了 `children: ['Tab']`，里面只能直接放 `Tab`；`Tab` 写了 `parents: ['Tabs']`，不能放在别处。`'root'` 是最外层，`parents: ['root']` 适合组成整个屏幕的几大块。中间隔着分组（`<>`、`<div>`）不算。`children` 的清单里也可以写 `'svg'`，表示可以放示意图。

模型会读到这些规则。如果还是放错了，内容会在原处画出来，同时算作一个错误，给模型一次修正的机会；经过循环、条件或者模型自己写的组件也一样。所以你的组件收到的 `children` 要全部显示，不该出现的也要。

### 每个类别只放一行

柱状图里一个名字对应一根柱子，饼图里对应一块，折线上对应一个点。两行数据同名，就会画在同一个位置，一行挡住另一行，折线则会上下乱跳。`distinct` 说明怎样算同名。自带的 `Chart` 是这样写的：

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

第一条的意思是：`data` 里的各行，在 `x` 指的字段上要有区别；如果模型还写了 `group`，两个字段里有一个不同就行；`y` 写了多个字段时除外，因为这时每个字段自成一组。最后一条要两个都写了才检查，缺一个就不管。`y` 指的字段里没有数字的行不碍事，不算。`when` 和 `unless` 用在还要看其它属性的组件上。写了 `curve`，线可以往回走：`x` 里的数字先连着变大、再连着变小时（比如把一块铁反复磁化），每行都是线上的另一个点，不算同名。自己写的组件可以用 `@openagentui/core` 里的 `runsBack()` 作同样的判断。

位置相同的行照样会画出来，同时算作一个错误，给模型一次修正的机会：该相加、该取平均，还是该分成几组，只有模型知道。所以你的组件收到这样的数据，也要尽量画清楚。没有分组的柱状图里，`Chart` 每行都画：叠成一根，顶端写合计；不能相加的就并排。上面其它几种图里，它把这些数相加，不能相加的取平均，并写明是哪一种。

### 行里要有的字段

模型可能把字段名写错，也可能指了一个只有文字的字段，比如“40 杯”。这时就没有东西可画。`needs` 说明怎样算缺。自带的 `Chart` 是这样写的：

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

第一条的意思是：`x`、`group` 和 `y` 写的都是 `data` 里的字段名，其中 `y` 指的字段里要有数字。只要有一行写了内容就算有。没写的属性什么也不指，只要另外有数字可画就不算错。写了 `either`，几个属性里有一个指向数字就行，因为其余的可以是名称：热力图的 `y` 也可以是每一行的名字。写了 `fixed`，`names` 和 `numbers` 就不是属性，而是字段本身，因为流向的字段总是那几个。

缺了字段算作一个错误，给模型一次修正的机会，并告诉它有哪些字段：`y names "cpus", which is not in data. Its fields are day, cups`。如果数据源有这个字段，只是什么都没给，那不是谁的错，也就不用修正。所以没有东西可画时，你的组件仍然要说明。`Chart` 会显示“没有可画的数据”。

有些图画不了负数：扇形、漏斗的一层、矩形树图的一块和一条流向，数值多大就画多大，雷达图则是数值多大就离中心多远。写了 `belowZero`，出现负数也算错误，里面写的话会告诉模型怎么改：`y names "profit", which has -47 in data. type="pie" cannot show numbers below zero. Use type="column" instead`。位置相同的行要先汇总，因为某个月亏损，全年不一定亏损。`Chart` 不等模型来改，直接画成柱状图，并在图下注明；流向里有负数时，它说明画不了。`@openagentui/core` 里的 `belowZero()` 能帮你的组件找出负数，小数相加留下的误差不算。

## 数据

`fields` 描述一行数据。`label` 和 `unit` 会用在表格、坐标轴和提示框里。取值只有几种时，用 `values` 全部列出来，对模型帮助很大。

`params` 写明可以按什么条件读。模型写的条件先按它检查，然后才交给你的代码。条件越少越好，例如只支持几个字段的相等。比较、排序和合计都在界面里用普通的 JavaScript 做。

数据在哪里，由你来读：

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

一次最多保留 5000 行（`maxRows`）。模型看不到数据本身，只知道有哪些字段，所以标题里的内容也写成表达式，例如 `{best.title}卖得最好`。文字和数字因此总是对得上。

一个数字是怎么来的，由编译器算出来，运行时一直跟着它：

| 来源       | 含义                         | 界面上显示           |
| ---------- | ---------------------------- | -------------------- |
| `data`     | 直接来自你的数据             | 不显示               |
| `derived`  | 由数据算出来的               | 不显示               |
| `estimate` | 由数据和用户设置的值一起算的 | 「推算」             |
| `input`    | 用户自己设置的               | 不显示               |
| `web`      | 来自网页，并且在原文里找到了 | 网站名称，点开看原文 |
| `literal`  | 模型自己写的                 | 「无来源」           |

登记了数据源，最后一种就会标出来，并要求模型改正。什么都可以问的聊天应用里，模型可以用自己知道的东西：没有数据源，或者写了 `unsourced: 'allow'`，就都不标。

## 动作

界面可以用 `dispatch('order', { … })` 请求做一件事，做不做由你的应用决定：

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
      if (confirm(`再进 ${copies} 册《${title}》？`)) console.log('已下单')
    },
  })
}
```

你的函数只会收到声明过的 `params`，类型都对，也没有多余的。和属性一样，`"3"` 会变成 3。只要有一处不符合，动作就不会发生，并且和处理函数里的其他错误一样，报告给 `<GeneratedUI>` 的 `onProblems`。没有写 `params` 的动作不收参数。

指针只是经过时不能请求动作：`onPointerEnter`、`onPointerLeave` 和 `onPointerMove` 只能改变界面。你自己的组件里叫这些名字的事件也一样，包括 `onMouseEnter` 这类名字。不用点击就会触发的事件，请用这些名字。

花钱的、会改动东西的、不能撤回的，都要让用户确认。按钮是模型写的，可能写错。

## 图片

`Image` 只能显示数据里原有的网址。想让模型给回答配图，加上 `pictureSearch`，再写明图片从哪里找：

```ts
import { Conversation, defineCatalog, mergeCatalogs, systemPrompt } from '@openagentui/core'
import { pictureSearch, standardCatalog } from '@openagentui/react/catalog'
import { openversePictures } from '@openagentui/server'

const catalog = mergeCatalogs(standardCatalog, pictureSearch, { language: 'zh-CN', components: {} })
const pictures = openversePictures({ language: 'zh-CN' })

export const talk = new Conversation({
  mode: 'chat',
  catalog,
  system: systemPrompt({ mode: 'chat', catalog: defineCatalog(catalog) }),
  read: async (source, params) => (source === '$pictures' ? pictures((params as { find: string }).find) : []),
})
```

模型写 `<Image find="趴在树枝上的小熊猫" />`，刚写完这一句就开始找。[Openverse](https://openverse.org) 收录的是开放授权的图片，每张图下面会注明作者。多数图片用英文标注，找图的词写英文更容易找到。要用自己的图库，写一个函数，返回一张或多张 `{ url, alt, credit, page }`。

## 示意图和网页

没有合适的组件时，模型可以用 `<svg>` 画图，写 `drawings: false` 可以关掉。写 `frames: true` 之后，它还可以写完整的网页，用来做三维、声音和游戏。打开之前先看[这样的网页能做什么](security.md#网页)。

## 不开浏览器也能试

`checkDocument` 用真实数据在同样的沙箱里运行一份文档，并告诉你哪里有问题。可以用在测试里，也可以用来比较不同的模型：

```ts
import { checkDocument, defineCatalog } from '@openagentui/core'
import { catalog } from './catalog.ts'
import { readBooks } from './data.ts'

const source = '<script>\nconst books = useData("Books")\n</script>\n\n一共 {books.length} 种书'
const { problems, store } = await checkDocument(source, { catalog: defineCatalog(catalog), read: readBooks })
console.log(problems) // 没有问题时是 []
console.log(store.text()) // 界面上显示的文字
```

如果服务器上同时有人在用，请改用 `@openagentui/server` 的 `checkInThread`。它找出的 `problems` 一样，但在单独的线程里运行，停不下来的程序不会耽误别人。
