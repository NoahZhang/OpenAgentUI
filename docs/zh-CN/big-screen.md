# 大屏

[English](../big-screen.md)

墙上的大屏、仪表盘、柜台上的平板，都只有一个界面，每句话都在改它。这就是 `mode: 'screen'`，也是默认的模式。模型只写不同的部分，用户做过的都会保留：滑块、选中的项目、手动转过的地图。

```tsx
import { type ConversationPort } from '@openagentui/core'
import { LiveSurface, useConversation, useRefresh } from '@openagentui/react'
import { catalog } from './catalog.ts'

export function Wall({ connection }: { connection: ConversationPort }) {
  const screen = useConversation(connection, { catalog })
  const { at, stale } = useRefresh(screen.surface, 60)
  return (
    <main style={{ height: '100dvh' }}>
      {screen.surface ? <LiveSurface surface={screen.surface} fill /> : null}
      <p role="status">
        {screen.doing ?? screen.notice}
        {at ? ` ${new Date(at).toLocaleTimeString()}` : ''}
        {stale ? '（没能更新）' : ''}
      </p>
      <button type="button" onClick={screen.undo} disabled={screen.steps.length < 2}>
        撤销
      </button>
    </main>
  )
}
```

- `fill` 让界面撑满父元素的高度。图表、地图和列表分配现有的空间，列表只显示放得下的完整条目。
- `useRefresh(surface, 60)` 每 60 秒把屏上的数据重新读一遍，数字原地更新。读不到时保留上一次的，由你来提示。
- 连到同一个对话的几块屏幕，内容一样，滑块和选中的项目各自独立。
- 所有东西都跟着页面的字号变大，换更大的屏幕只要一条样式：`html { font-size: 155% }`。
- `screen.change(number, source, what)` 直接换上一份没有经过模型的文档，用在有人手动移动了什么的时候。它会成为第 `number` 步，也就是最后一步的下一步，`what` 是历史记录里显示的说法。

下面讲一个把这些都用上的应用，以及它背后的服务端。

## 大屏应用

地球在中间慢慢转，飞机在二十座城市之间飞，其他内容都浮在四周；没有人的时候，它会自己巡视。这个应用在 [`apps/screen`](../../apps/screen)，建立在几个包之上，包本身不管大屏上东西怎么摆。

![大屏上是全球航班：飞机绕着地球飞，上面是关键数字，两边是图表、即将降落的航班和要留意的事](../images/screen.zh-CN.png)

```bash
npm run screen           # http://localhost:8090
npm run dev -w screen    # 开发时用，改了代码页面会跟着变
```

第一次启动要先构建页面，等几秒。城市是真实的，城市之间的距离也是，其他数字都是虚构的。没接模型时，只能用准备好的几句。点「过程」可以看到模型写了什么、编译成了什么 JavaScript，以及每一步用了多久。

大屏也可以讲别的。打开 http://localhost:8090/?about=city ，是一座虚构的城市，深色，带三维地图。两个主题的数据、准备好的几句和屏幕都是分开的。

东西放在哪里、怎么动、有多大，由应用决定，除非有人[手动调整](#手动调整)过大小。模型只决定四个位置各放什么：

| 位置      | 放什么                                                     |
| --------- | ---------------------------------------------------------- |
| `<Scene>` | 主景，铺满屏幕的一样东西：地球、地图、关系图、图表或示意图 |
| `<Top>`   | 3 到 5 个关键数字                                          |
| `<Left>`  | 两三块面板：现在是什么情况                                 |
| `<Right>` | 两三块面板：有什么需要留意                                 |

```jsx
<script>
const airports = useData('Airport', { sort: '-inbound' })
const routes = useData('Route', { sort: '-inAir', limit: 40 })
const [picked, setPicked] = useState(null)
</script>

## 此刻飞往{airports[0].name}的飞机最多

<Scene>
  <Globe places={airports} size="departures" links={routes} focus={picked} onPick={hit => setPicked(hit.name)} />
</Scene>

<script>
const here = airports.filter(a => !picked || a.name === picked)
</script>

<Top>
  <Stat label={`正飞往${picked ?? '各个城市'}`} value={here.reduce((s, a) => s + a.inbound, 0)} unit="架" size="lg" />
</Top>

<Left>
  <Panel title="正飞往哪里">
    <Chart type="bar" data={airports.slice(0, 6)} x="name" y="inbound" onPick={row => setPicked(row.name)} />
  </Panel>
</Left>
```

- **主景一直在。** 新画面的主景写出来之前，屏上还是上一个画面；换过去之后也还是同一个地球，只有镜头在动。连接断了，画面也不会清空。
- **主景不用等面板。** 写脚本的时候，画面上什么也看不到。所以每一段都写在用到它的位置前面。主景出来之前，页面会说明正在准备哪些数据。
- **看得到模型在想什么。** 模型思考的时候，输入框上方会显示它想到的一句话，过几秒换下一句。「过程」里能看到全部内容。
- **重要的内容不会被挡住。** 应用告诉主景每一边被面板占了多少，镜头把重要的内容放在露出的部分。
- **没有人时自己巡视。** 一分钟没有人操作，就依次显示全球、一座城市、全球、下一座城市，从西到东，只去最重要的几座。如果飞机都飞往同一座城市，就改为逐个看它们从哪里来。每到一处，文档收到的和有人点击时一样，所以两边的面板会跟着变。有人动了鼠标、碰了屏幕或按了键，马上停在当前的位置。`?tour=30` 是 30 秒后开始，`?tour=0` 关掉巡视。
- **适应各种形状的屏幕。** 文字、线条和图表随屏幕的高度变大。两块屏并排时，每边排成两列；竖着的屏幕，面板在主景下方；手机上可以滚动。
- **放错位置会自动修正。** 没有主景、有两个主景，或者四个位置之外写了正文，会让模型改一次。

### 手动调整

点「撤销」旁边那个分格的图标，就可以直接动手，不用说话，也不需要模型：

- **调大小。** 拖动两栏内侧的边缘改宽度，拖动面板的下边缘改高度。主景会自己让开，图表会重新画。
- **换位置。** 把面板拖到别处，拖到另一边也可以。点 × 去掉它。
- **加一块。** 选用什么数据、怎么显示、看什么，可以是数字、排行、曲线、列表或表格。选了第一项，它就已经在栏里了，后面每选一项都能马上看到效果。能选什么，取决于平台怎么描述自己的数据。也可以用一句话说想看什么，由模型来写。
- 「撤销」退回一步，「恢复自动大小」去掉所有手动定的尺寸，「完成」或 Esc 结束。这些用键盘也能做。

要对着某一块讲解，把鼠标移上去，点角上的箭头，它就会放大到屏幕中间。这只影响当前的页面，不会改动内容。

调整的结果写在文档里：`<Left width={28} rows="60:40">` 表示这一栏占屏幕宽度的 28%，里面两块按 60 比 40 分。所以这块屏的每个页面都会跟着变，第二天还在，下一句话会接着往下改，「撤销」也能像其他步骤一样退回去。模型也认识这两项，有人说“左边宽一点”时用得上。面板始终放在两侧，因为随便摆的位置只适合当时那一块屏幕。

有些面板是同一个表达式画出来的（比如一个循环），只能一起动，指到其中一块时会一起亮起来。超宽的屏幕每边有两列，高度仍由应用来排；手机上没有可以调的。

### 换成别的内容

每个主题一个文件夹：[`flights`](../../apps/screen/flights) 是航班，[`city`](../../apps/screen/city) 是城市。应用的其他部分不知道自己在讲什么，数据来自你接的平台。所以挑一个和你的内容更接近的文件夹，改里面的东西就行：

| 文件            | 内容                                                                              |
| --------------- | --------------------------------------------------------------------------------- |
| `kind.ts`       | 哪些组件可以当主景，给模型的说明，以及用浅色还是深色                              |
| `scenes.tsx`    | 它们铺满屏幕时怎么画                                                              |
| `stops.ts`      | 没有人时去哪些地方                                                                |
| `sample.ts`     | 没接平台时用的虚构数据。城市用的是聊天的那一份                                    |
| `examples.*.ts` | 准备好的回答，写了 `teach: true` 的会作为范例给模型看                             |
| `asks.ts`       | `npm run try-model -w screen` 会问模型哪些问题，加上 `-- --about city` 问的是城市 |

有哪些主题，列在 [`subjects.ts`](../../apps/screen/subjects.ts) 里。网址里不写 `?about=` 时，打开的是第一个。要加第三个，在这里登记，类型检查会告诉你还有哪里没写。

当主景的组件会得到整块屏幕。`useScene()` 告诉它哪一部分看得见，`useTour()` 告诉它没有人时该看哪里。三维的厂区或园区也可以这样接进来，不过还没有人实际试过。

## 模型、数据和地图

这个应用用的是城市示例的服务端，`npm start` 打开的[聊天](chat.md)也是。下面说的对两边都适用。

### 选一个模型

点「配置」，选服务使用的协议：OpenAI 或 Anthropic。填上地址、密钥和模型名称，点「测试并保存」。兼容其中一种的服务都可以，自己电脑上运行的也行。测试会让模型说一个字，密钥、地址或名称填错了马上就能看到。保存后，所有正在看的人都用新模型继续，已有的内容不受影响。

- 密钥存在运行服务的那台电脑上，在 `examples/city/data/settings.json` 里，只有那个用户能读。它不会进数据库和日志，页面只能看到末四位。
- 只有在那台电脑上，用 `localhost` 或 `127.0.0.1` 打开，才能改配置。
- 保存过的密钥不会发往别的地址。改了地址就要重新填密钥。
- 选好的模型对大屏和聊天都有效。如果两个都开着，另一个要到下次启动才会用上。
- `SETTINGS=off` 会去掉这个按钮，以环境变量为准。

其他设置都写在应用文件夹里的 `.env`，包括[联网搜索](models.md#联网搜索)的密钥，那是单独的服务。[`apps/screen/.env.example`](../../apps/screen/.env.example) 列出大屏单独的设置，其余的在 [`examples/city/.env.example`](../../examples/city/.env.example) 里，两边都能用。http://localhost:8090/api/health 会显示正在用哪个数据库、哪个平台和哪个模型。

### 接自己的数据

服务端通过 MCP 从本体平台读数据。本体平台知道有哪些对象类型、各有什么属性、彼此有什么关系。它需要提供两个工具，名字可以在 `.env` 里改。

**一个列出类型**（`describe_ontology`）。没有参数，返回：

```json
{
  "name": "望海市",
  "types": [
    {
      "name": "Enterprise",
      "label": "企业",
      "desc": "对全市最重要的企业",
      "properties": {
        "name": { "type": "string", "label": "企业名称" },
        "district": { "type": "string", "label": "所在区", "values": ["临港区", "东湾区"] },
        "revenue": { "type": "number", "label": "营收", "unit": "亿元" }
      }
    }
  ]
}
```

`desc`、`label`、`unit` 和 `values` 写得越清楚，回答就越好。

**一个查询对象**（`query_objects`）。参数是 `{ type, where?, sort?, limit? }`，返回 `{ "rows": [ … ] }`。`where` 只支持相等，可以写一个或多个值：`{ "district": ["临港区", "东湾区"] }`。`sort` 写属性名，前面加 `-` 表示从大到小。

你的平台格式不一样，只需要改 [`server/ontology-mcp.ts`](../../examples/city/server/ontology-mcp.ts) 里的 `toOntology`、`toRows` 和 `query`。

建议按这个顺序来：

1. 运行 `npm run mock-ontology`，单独启动示例平台，对照看看它的两个工具和你的有什么不同。
2. 设置 `ONTOLOGY_MCP_URL`，启动后打开 `/api/health` 看有没有连上。
3. 本体很大时，用 `ONTOLOGY_TYPES` 选出需要的类型。每多一种类型，给模型的说明就更长，回答也更慢、更贵。
4. 运行 `npm run try-model -w screen -- "你们平时会问的话"`。去掉 `-w screen`，测的就是聊天。

接了真实的平台，准备好的几句就不再出现，因为它们说的是示例数据。对模型最有帮助的，是用自己的数据写的范例。大屏的写在那个主题的文件夹里，聊天的写在 [`shared/sample`](../../examples/city/shared/sample) 里，都要加上 `teach: true`。

### 地球

| 属性     | 需要的字段                                                                      |
| -------- | ------------------------------------------------------------------------------- |
| `places` | `name`、`lng`、`lat`。`size` 写一个数字字段，位置不够时先标出这个数字大的       |
| `links`  | `source` 和 `target`，写地点的名字；`progress` 是这架飞机已经飞了全程的百分之几 |

它不需要联网。陆地用圆点表示，没有国界，也没有国名。可以拖着转，用滚轮或两根手指拉近，点一个地点选中它，也可以用键盘选。放在面板里时，是一个独立的小地球。

### 地图

城市主题里的地图是 `<CityMap>`，聊天里也有。

| 属性      | 需要的字段                                                              |
| --------- | ----------------------------------------------------------------------- |
| `regions` | `name`，以及 `height` 指定的那个数字字段                                |
| `points`  | `name`、`lng`、`lat`；`district` 表示在哪个区，`revenue` 决定柱子有多高 |
| `links`   | `source` 和 `target`，写点的名字；`value` 决定线有多粗                  |

换成自己的城市，准备一份各区边界的 GeoJSON，然后运行：

```bash
node examples/city/scripts/make-regions.mjs city.geojson --name 存放名称的属性
```

名称要和平台里用的一致。地面默认是纯色，不需要联网。`VITE_TILES` 可以加上地图瓦片，改了要重新启动。很多国家对公开展示地图有规定。在中国大陆公开展示，边界和瓦片都要有审图号。

### 数据库

没有设置 `DATABASE_URL` 时，用内嵌的 PostgreSQL，文件放在应用文件夹的 `data` 里，只适合试用。大屏和聊天可以共用一个真正的 PostgreSQL，各自只看到自己的。表会在启动时自动建好：

- `talk`：每块大屏、每个聊天一行。
- `talk_step`：每句话一行，包括说了什么、完整的文档、引用的网页、哪个模型写的、什么时候撤销的，还有一份 `outline`。手动调整也算一行，写的人是 `hand`。

`outline` 是不用运行就能从文档里读出来的内容：组件、标题、数据、控件、动作。所以大屏本身也可以查询，例如找出所有用到企业数据的：`GET /api/screens?about=city&uses=Enterprise`。

要多块不同的大屏，换个名字就行：`/?screen=lobby`。讲航班的 `lobby` 和讲城市的 `lobby` 是两块。

## 正式使用

- **没有登录。** 能打开页面的人就能提问，花的是你的钱，也能读到数据平台提供的所有内容。默认只有本机能打开。请放在单位已有的登录后面，不要直接把 `HOST` 改成 `0.0.0.0`。
- 前面有反向代理时，要放行 `/ws` 的 WebSocket，并把用户看到的网址写进 `ALLOWED_ORIGINS`。
- 换成真正的 PostgreSQL。
- 应用只读数据。要加会改动东西的动作，在你那个主题的 `kind.ts` 里登记，并在 `onAction` 里让人逐个确认。
- 先看[能防住什么，防不住什么](security.md)。
