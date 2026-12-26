# 多语言

[English](../languages.md)

默认是英文，自带中文。登记表的语言决定所有文字：给模型的说明、组件自己说的几个词、提示信息，以及数字和时间的写法。

```ts
import { mergeCatalogs } from '@openagentui/core'
import { standardCatalog } from '@openagentui/react/catalog'

export const catalogIn = (language: string) => mergeCatalogs(standardCatalog, { language, components: {} })
```

`language` 是 `en`、`en-GB`、`zh-CN` 这样的语言标记。没有的语言会用最接近的一种，最后用英文。不管说明用什么语言写，模型都会用提问的语言回答，不过说明和用户用同一种语言时，标题和名称会更好。

在服务端，`deepseekWriter`、`claudeWriter`、`chatWriter`、`deepseekSearch` 和 `openversePictures` 都可以用 `language` 指定提示信息的语言，页面里的 `RemoteConversation` 也一样。标准控件来自 Astryx，日历上的文字和读屏软件念的名称跟着登记表的语言走，自带中文和英文。用别的语言时，在应用外面套上 [Astryx 自己的 Provider](https://astryx.atmeta.com/)；它的语言和登记表相同时，以它的文字为准。

## 自己的文字用多种语言

登记表里的每段文字，可以写成一个字符串，也可以按语言分开写：

```ts
import type { CatalogInput } from '@openagentui/core'

export const own: CatalogInput = {
  components: {
    Stars: {
      desc: { en: 'Shows a rating from 0 to 5 as stars.', 'zh-CN': '用星星表示 0 到 5 的评分。' },
      props: 'value: number',
      children: 'none',
    },
  },
}
```

## 加一种语言

一种语言由三份词语表组成，每份都有英文版可以照着翻译：

| 词语                                                                 | 用什么加上                         |
| -------------------------------------------------------------------- | ---------------------------------- |
| 给模型的说明、对话的提示：[core](../../packages/core/src/words)      | `addWords('de', { talk, prompt })` |
| 组件说的话：[react](../../packages/react/src/words)                  | `addComponentWords('de', { … })`   |
| 模型和搜索出错时的提示：[server](../../packages/server/src/words.ts) | `addServiceWords('de', { … })`     |

```ts
import { addWords } from '@openagentui/core'
import { addComponentWords } from '@openagentui/react'

addWords('de', { talk: { failed: 'Das hat nicht geklappt. Bitte noch einmal versuchen.' } })
addComponentWords('de', { loading: 'Wird geladen', close: 'Schließen' })
```

没写的部分用英文。给模型的说明可以一直用英文，先翻译用户能看到的文字。

我们希望库里自带更多语言，做法见[参与贡献](../../CONTRIBUTING.zh-CN.md#加一种语言)。

用同样的函数也可以改已有语言里的个别词，例如「推算」在你的应用里该怎么说。
