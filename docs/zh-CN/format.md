# 文档格式

[English](../format.md)

模型写的是一份文档，由三样东西组成：Markdown、组件和脚本。想边写边看效果，运行 `npm run playground`。

```jsx
<script>
const [least, setLeast] = useState(50)
const orders = useData('Orders', { shop: '河滨店' })
const rows = orders.filter(o => o.cups >= least)
const total = rows.reduce((s, o) => s + o.cups, 0)
</script>

## 一共 {total} 杯

<Slider label="至少" value={least} min={0} max={100} unit="杯" onChange={setLeast} />

<Chart type="column" data={rows} x="day" y="cups" group="item" stack />

{rows.length === 0 ? <Callout tone="warn">没有卖这么多的。</Callout> : null}
```

平时不用自己写。给模型准备范例、写预置回答或者写测试的时候，知道它长什么样会很有用。

## Markdown

支持标题（1 到 4 级）、段落、粗体、斜体、删除线、行内代码、代码块、有序和无序列表、引用、表格、分隔线和链接。表达式写在花括号里：`{rows.length} 笔订单`。单独写成一行的表达式，算出来是文字时自成一段。

链接可以指向 `http`、`https`、`mailto`，也可以指向本站的页面（`/orders`）。地址里不能有表达式，否则可能把数据带出去。数据里本来就有的网址，用 `<Link to={row.url}>`。

代码里的内容原样保留：`` `useState({})` `` 里的花括号不起作用，`<标签>` 也一样。

公式用 LaTeX 写，句子里写 `$a^2 + b^2 = c^2$`，单独成行写 `$$…$$`。公式由 KaTeX 画，出现第一个公式时才加载。里面的花括号属于公式。要放会变的数，就把公式写成表达式里的字符串：``{`$x = \\frac{${a}}{2}$`}``。字符串里的反斜杠要写两遍，模型忘了也会自动补上。金额前面的 $ 仍然是美元符号。

## 组件

用 JSX 写。名字以大写字母开头，只有登记过的才会画出来。没有内容的组件用 `/>` 结尾，模型忘了也会自动补上。

属性按登记的类型检查。能转换的会转换（`"3"` 变成 3），不能转换的会去掉，改用默认值。`className` 和 `style` 不起作用，样子由主题决定。

有些组件要放在特定的组件里，例如 `<Tab>` 要放在 `<Tabs>` 里。放错了仍然会画出来，但算作一个错误。

库里自带的组件见[标准组件](components.md)。

## 脚本

写在 `<script>` 和 `</script>` 之间。可以有好几段，后面的能用前面定义的名字。模型会把每一段写在第一个用到它的地方前面，这样更前面的内容可以先画出来。

| 写法                                  | 作用                                                           |
| ------------------------------------- | -------------------------------------------------------------- |
| `const [v, setV] = useState(start)`   | 状态。必须写成这样，因为状态是按变量名保存的                   |
| `const rows = useData('Name', { … })` | 读数据，直接得到一个列表。不用 `await`，也不用判断有没有加载完 |
| `const n = useTick(5)`                | 每 5 秒加一，用来轮流显示                                      |
| `const t = useTime(playing)`          | 到现在过了多少秒，用来做动画。`playing` 是 `false` 时停住      |
| `layout(nodes, links, { … })`         | 给很多互相连接的东西排位置，见[示意图](#示意图)                |
| `dispatch('action', { … })`           | 请应用做一件事。只能在有人点击、拖动或输入时用                 |
| `cite(5200, 3)`                       | 值是 5200，出自第 3 个网页，见[网页来源](#网页来源)            |
| `useMemo(() => …)`、`useCallback(f)`  | 可以写，效果等于直接写表达式或者 `f`                           |

控件的回调收到的是新的值，不是事件对象：`onChange={setV}`。值来得比界面算得还快时，中间的会跳过，最后一个一定会到。所以要用收到的值，不要数回调了几次。

脚本在 QuickJS 里执行，所以语言本身的东西都能用：`if`、`for`、`while`、`switch`、`try`、解构、展开、正则表达式、`Math`、`Date`、`Map`、`Set`、`JSON`、`Intl.NumberFormat`，以及列表、文字和数字的所有方法。

不能用的会报错并说明原因，只跳过那一句：

- `import`、`export`、`class`、`async`、`await`、生成器、`this`、带标签的模板字符串、BigInt
- 浏览器里的东西：`window`、`document`、`fetch`、`setTimeout`、`localStorage` 等
- 把文字变成代码：`eval`、`Function`
- 以 `$` 开头的名字，留给编译后的程序用

有几条容易忽略：

- 状态只能在事件里改。计算过程中改状态会报错。
- `useData` 得到的数据不能直接改。`rows.sort()` 会先复制一份，可以放心写。
- `Math.random()` 只适合决定形状，比如撒一些点，而且每次得到的数都一样。用它编出来的数字不会显示。

## 示意图

要说明一样东西怎么运作、怎么组成、在什么位置，又没有合适的组件时，模型会写 `<svg>`：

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

- **图形**：`g` `path` `rect` `circle` `ellipse` `line` `polyline` `polygon` `text` `tspan`，还有箭头、渐变、图案、蒙版、裁剪，以及模糊、投影等滤镜。
- **颜色**写名字，会跟着主题变。按意思：`text` `muted` `line` `panel` `soft` `accent` `good` `warn` `bad`。按颜色：`blue` `orange` `teal` `brown` `pink` `green` `purple` `red`，或者 `c1` 到 `c8`。也可以写固定的颜色，例如 `#3366cc`。
- **事件**：`onClick`（回车和空格也会触发）、`onDrag` 和 `onDragEnd`（方向键也会触发）、`onPointerEnter`、`onPointerLeave`、`onPointerMove`、`onPointerDown`、`onPointerUp`。回调收到 `{ x, y, dx, dy }`，单位和 `viewBox` 一致。指针只是进入、离开或移动时，图可以变，但不能用 `dispatch`。
- **动起来**：一直在动的，用 `useTime()` 算位置。想平滑地变到新的样子，给图形加上 `smooth`，或者写 `smooth={0.6}` 指定秒数。也可以用 `<animate>`。
- **大小**：只写 `viewBox`，图会占满能用的宽度。图变小时，文字仍然看得清。
- **不能用**：`<image>`、`<foreignObject>`、`<a>`、`<style>`、`<script>`，以及图以外的任何地址。`href` 和 `url()` 只能指向同一张图里的 `id`。

位置不一定要自己算。`layout()` 会排好互相连接的东西，每个节点得到 `x` 和 `y`，每条连线得到 `path`：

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

`kind` 可以是 `layers`（都朝一个方向）、`tree`（上下级）、`radial`（围着中心展开）、`force`（关系网）或 `circle`（围成一圈）。多数时候用 `Graph` 组件更省事，它会自己量文字、可以缩放，也会标出相关的部分。

只想用组件？登记时写 `drawings: false`。

## 网页

组件和 `<svg>` 都做不到的，例如三维、小游戏或声音，模型可以写一个完整的网页。默认是关的，登记时写 `frames: true` 才会打开。

````
```html run title="掷骰子" height=420
<!doctype html>
…
```
````

网页在单独的框里运行，不能联网，也拿不到你的数据。可以从 `https://cdn.jsdelivr.net/npm/` 加载库。它能做什么、不能做什么，见[能防住什么，防不住什么](security.md#网页)。

## 网页来源

模型能上网搜索时，找到的每个网页都有编号，写到网页上的内容就要注明出自哪一个：

```jsx
去年海上风电新增 9.4 GW[^3]。

<Stat label="去年新增" value={cite(9.4, 3)} unit="GW" />

<Chart type="bar" data={[{ name: '去年', value: cite(9.4, 3) }, { name: '前年', value: cite(7.1, 4) }]} x="name" y="value" />

<List items={[{ title: '海上风电场有了新规定[^3]', time: '10-28' }]} />
```

- `[^3]` 注明的是它前面那句话，写在组件的文字里也可以。
- `cite(value, page)` 就是这个数值本身，可以接着算：`cite(9.4, 3) * 2`。
- 数字必须能在那个网页上找到。`5,200`、`5200` 和 `５２００` 算同一个数。「2026 年」「三季度」这类日期不检查。
- 没有这个网页，或者网页上没有这个数字，都会报错。

## 修改已有的内容

要改一份文档，模型只写改动的部分，可以有一处或多处：

```
<<<<<<< SEARCH
<Slider label="至少" value={least} min={0} max={100} unit="杯" onChange={setLeast} />
=======
<Slider label="至少" value={least} min={0} max={200} unit="杯" onChange={setLeast} />
>>>>>>> REPLACE
```

SEARCH 下面的文字必须在原文里正好出现一次。在聊天里可以引用之前任何一条回答，结果是一条新的回答。如果新的要求和现有内容无关，模型就重新写一份。

## 限制

| 限制       | 默认值                      | 超过以后                   |
| ---------- | --------------------------- | -------------------------- |
| `time`     | 一次计算或一个事件 250 毫秒 | 这一处停下并报错，其余照常 |
| `memory`   | 64 MB，包括读到的数据       | 同上                       |
| `elements` | 一个界面 2000 个元素        | 多出来的不画，并报错       |
| `output`   | 一个属性 400 万个字符       | 这个属性报错               |

函数互相调用得太深也会被停下。计算途中一次不超过 1 秒的停顿不算时间，因为那通常是电脑自己卡住了。要改这些限制，把同样的 `limits` 交给 `Conversation` 和 `useConversation` 或 `useChat`；只画回答的，交给 `GeneratedUI`。

嵌套也有上限，不能改。代码嵌套超过 500 层会报错；引用和 `**` 这样的标记超过 20 层，更深的只当普通文字；列表也最多缩进 20 层。
