# 参与贡献

[English](CONTRIBUTING.md)

谢谢你愿意花时间看这个项目。小事和大事一样欢迎，例如一个错别字，或者一个没画出来的回答。新组件、格式的改动，以及要花你一个晚上以上的事，请先开一个 Issue，免得白做。

## 准备

需要 Node.js 22.18 或更高版本。

```bash
npm install
npm run dev            # 城市示例的聊天，在 localhost:8080
npm run dev -w screen  # 大屏，在 localhost:8090
npm run playground     # 手写文档，不需要模型
npm run check          # 格式、类型和测试，和自动检查跑的一样
```

开发时不用构建任何东西，Node.js 和 Vite 直接读 TypeScript 源码。所以只能用去掉类型就能运行的写法：不用 `enum`、`namespace` 和构造函数参数属性，引用文件时写上 `.ts`。

## 代码在哪里

| 位置                  | 内容                                                             |
| --------------------- | ---------------------------------------------------------------- |
| `packages/core`       | 文档格式、编译器、沙箱、对话。不知道浏览器、React 和任何具体应用 |
| `packages/react`      | 画图和标准组件                                                   |
| `packages/server`     | WebSocket、模型、搜索、图片                                      |
| `apps/screen`         | 大屏，用城市示例的服务端。讲什么内容，在 `flights` 和 `city` 里  |
| `examples/city`       | 聊天，带服务端、数据库和数据平台                                 |
| `examples/playground` | 手写文档的试写台                                                 |
| `examples/minimal`    | 最小的聊天应用，文档里会完整显示它的文件                         |
| `docs`                | 英文文档，中文的在 `docs/zh-CN`，两边内容相同                    |

各部分怎么配合，见[工作原理](docs/zh-CN/how-it-works.md)。[AGENTS.md](AGENTS.md) 里有简短的规则，给人看，也给编程助手看。

## 重要的规则

1. **模型写的内容只能在沙箱里执行。** 其他地方，不管页面还是服务器，都不用 `eval`、`new Function` 和 `innerHTML`。
2. **沙箱和外面只传文字和 JSON。** 出来的内容由运行时再检查一次，即使沙箱里已经检查过。
3. **每个数字都有来源。** 改了 `emit.ts`，通常 `flow.ts` 也要改。
4. **用户做过的操作要保留。** 界面变了，滑块、选中的项目和地图的视角不变。
5. **业务内容只放在示例里。** `packages` 里的代码不知道数据讲的是什么，`apps/screen` 里只有 `flights` 和 `city` 两个文件夹知道。
6. **接模型只看协议。** 支持 OpenAI 和 Anthropic 两种，代码、默认值和文字都不针对某一家厂商。

如果改了沙箱、SVG 图形清单或者组件接受的属性，请加一个试着滥用它的测试。

## 加一个组件

1. 在 `packages/react/src/catalog.ts` 里登记，用中文和英文写给模型看的描述。
2. 在 `packages/react/src/parts` 里写组件，加进 `parts/index.ts`。颜色和尺寸从主题里取。
3. 在试写台两种语言的「组件一览」里展示它。
4. 运行 `npm run docs`，更新文档里的清单。

先想一想，它是不是更适合放在自己的应用里？完全不同的应用都会用到的，才适合放进标准组件。

## 加一种语言

要翻译三个文件：`packages/core/src/words/en.ts`、`packages/react/src/words/en.ts`，以及 `packages/server/src/words.ts` 里的 `en` 部分。`packages/react/src/catalog.ts` 里的描述可以以后再翻译，在那之前模型看到的是英文。最后把这种语言加进 `packages/core/test/language.test.ts` 的测试。

请写得像一个细心的人在说话，不要逐字翻译。提示要说清楚发生了什么、用户可以做什么。

## 测试

`npm test` 大约一分钟。只跑一个文件：`node --test packages/core/test/layout.test.ts`。

有些测试特意用中文，因为它能发现英文里看不出的错误，例如词和词之间没有空格。

设置了 `TEST_DATABASE_URL`，服务端的测试就用那个 PostgreSQL，不用内嵌的。`npm run check:packages` 把将要发布的包装进一个空项目里试用。

`npm run format` 把所有文件排成统一的格式。注释用平常的话说明为什么这样做。代码和注释都用英文。

## 提交改动

请说明用户会感觉到什么变化。用户会注意到的改动，在 `CHANGELOG.md` 的 "Unreleased" 下面加一行。看得见的改动，附一张图最有用。

提交的内容按 [MIT 许可证](LICENSE)发布。

请友善待人，具体见[行为准则](CODE_OF_CONDUCT.md)。
