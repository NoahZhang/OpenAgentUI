# OpenAgentUI

<!-- badges -->
[![CI](https://github.com/NoahZhang/OpenAgentUI/actions/workflows/ci.yml/badge.svg)](https://github.com/NoahZhang/OpenAgentUI/actions/workflows/ci.yml)
<!-- /badges -->

[English](README.md) | 简体中文

**界面由模型来画。** 问一个问题，回答里直接带着能操作的图表、滑块、表格、关系图或示意图，还没写完就可以上手。可以用在聊天里，也可以用在每句话都会改变的大屏上。

![聊天里的回答有文字、图表，还有可以算出涨薪成本的滑块](docs/images/chat.zh-CN.gif)

模型写的是 Markdown，加上组件和少量脚本：

```jsx
<script>
const firm = useData('Enterprise', { where: { name: '海岬医疗' } })[0]
const [rise, setRise] = useState(3)
</script>

设一个涨薪幅度，看看要多花多少：

<Slider label="涨薪" value={rise} min={0} max={10} unit="%" onChange={setRise} />
<Stat label="每年多花" value={firm.revenue * 0.3 * rise / 100} unit="亿元" />
```

OpenAgentUI 一边接收一边把它编译成 JavaScript，在沙箱里运行，再用你的组件画出来。

- **边写边出现。** 组件的开始标签一写完就画出来；图表还没写到，它要用的数据已经在读了。
- **是真正的程序，但关在笼子里。** 状态、计算和事件都是 JavaScript，在 [QuickJS](https://github.com/justjake/quickjs-emscripten) 里运行，和页面隔开，没有网络，时间和内存都有上限。[能防住什么，防不住什么](docs/zh-CN/security.md)写得很清楚。
- **用你的组件和数据。** 模型只能用登记过的东西。自带 32 个组件：排版、数字、图表、关系图、表格、时间线、控件。没有合适的，它会用 SVG 画。
- **数字都说得清来源。** 来自数据、算出来的、推算的、来自网页并且在原文里找到了，或者是编的并且标了出来。
- **修改时保留用户的操作。** 只改要改的地方，滑块、选中的项目、地图的视角都不变。
- **不限模型。** DeepSeek、Claude，以及所有兼容 OpenAI 聊天格式的服务，包括自己电脑上的 Ollama 和 vLLM。也可以保留现有的后端，只用它来画回答。
- **多种语言。** 模型说明、组件和提示都有中文和英文，[还可以加别的](docs/zh-CN/languages.md)。

## 试一试

需要 Node.js 22.18 或更高版本。

```bash
git clone https://github.com/NoahZhang/OpenAgentUI.git
cd OpenAgentUI
npm install
npm start              # 聊天，问的是一座虚构的城市，在 localhost:8080
npm run screen         # 大屏，内容是同一座城市，在 localhost:8090
npm run playground     # 左边写，右边马上能用
npm run minimal        # 最小的聊天应用，只有三个文件
```

不接模型也能试几个准备好的问题。想随便问，点「配置」填一个密钥。

![大屏上是一座虚构的城市：三维地图铺满屏幕，上面是关键数字，两边是对比、新闻和项目](docs/images/screen.zh-CN.png)

## 怎么用

**已经有聊天应用。** 把说明加进系统提示，再用一个组件画出回答：

```tsx
import { GeneratedUI } from '@openagentui/react'

export const Answer = ({ text, done }: { text: string; done: boolean }) => (
  <GeneratedUI source={text} streaming={!done} />
)
```

**从头开始。** 服务端用 `Conversation`，页面用 `useChat` 或 `useConversation`，就有了读数据、联网搜索、自动修正、历史记录、修改问题和撤销。

两种用法的完整代码见[快速开始](docs/zh-CN/getting-started.md)。这几个包还没发布到 npm，目前要[从本仓库构建](docs/zh-CN/getting-started.md#发布到-npm-之前)。

| 包                                       | 作用                                            |
| ---------------------------------------- | ----------------------------------------------- |
| [`@openagentui/core`](packages/core)     | 文档格式、编译器、沙箱和对话。不依赖 DOM 和框架 |
| [`@openagentui/react`](packages/react)   | 用 React 19 画出来，带标准组件                  |
| [`@openagentui/server`](packages/server) | 在 Node.js 上运行对话，接模型、联网搜索和图片   |

## 文档

- [快速开始](docs/zh-CN/getting-started.md)
- [文档格式](docs/zh-CN/format.md)和[标准组件](docs/zh-CN/components.md)
- [登记组件、数据和动作](docs/zh-CN/catalog.md)
- [聊天应用](docs/zh-CN/chat.md)和[大屏](docs/zh-CN/big-screen.md)
- [模型、联网搜索和工具](docs/zh-CN/models.md)
- [多语言](docs/zh-CN/languages.md)
- [能防住什么，防不住什么](docs/zh-CN/security.md)
- [工作原理](docs/zh-CN/how-it-works.md)

## 现在到了哪一步

现在是 0.1 版。格式和接口还可能变，变了会写在[更新记录](CHANGELOG.md)里。

测过的：自动测试覆盖编译器、沙箱、对话、连接、模型（用替身）、PostgreSQL，以及文档里的每个例子。页面在 Chromium、Firefox 和 WebKit（Safari 用的引擎）里实际操作过，从手机宽度到 1920 × 1080，浅色和深色都看过。大屏比较新，只在 Chromium 里用过，最大到 3840 × 2160。

还没测的：真实的手机、连续运行几个星期的大屏、用三维模型做主景、从右往左书写的语言，以及各种真实的模型。如果你试了，欢迎[告诉我们](CONTRIBUTING.zh-CN.md)结果。`npm run try-model` 可以测一个模型在聊天里写得好不好，加上 `-w screen` 测的是大屏。

## 参与贡献

欢迎报告问题、增加组件和语言，也欢迎想办法突破沙箱。从[参与贡献](CONTRIBUTING.zh-CN.md)开始看。和安全有关的问题请[私下报告](SECURITY.md)。

## 致谢

做法参考了 OpenAI 的文章 [How we built Intelligent UI](https://openai.com/index/how-we-built-intelligent-ui/)。代码是独立写的，本项目和 OpenAI 没有关系。[不同之处在这里](docs/zh-CN/how-it-works.md#和-openai-那篇文章有什么不同)。

它建立在这些项目上：[QuickJS](https://bellard.org/quickjs/) 和 [quickjs-emscripten](https://github.com/justjake/quickjs-emscripten)、[Astryx](https://astryx.atmeta.com/)、[GPT-Vis](https://github.com/antvis/GPT-Vis) 和 [G2](https://g2.antv.antgroup.com/)、[acorn](https://github.com/acornjs/acorn)、[dagre](https://github.com/dagrejs/dagre)、[D3](https://d3js.org/)。城市示例还用了 [MapLibre](https://maplibre.org/) 和 [deck.gl](https://deck.gl/)。

## 许可证

[MIT](LICENSE)
