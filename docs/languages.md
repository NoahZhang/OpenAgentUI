# Languages

[简体中文](zh-CN/languages.md)

English is the default, and Chinese comes along. The language of a catalog decides about everything: the instructions for the model, the few words components say by themselves, messages, and how numbers and times are written.

```ts
import { mergeCatalogs } from '@openagentui/core'
import { standardCatalog } from '@openagentui/react/catalog'

export const catalogIn = (language: string) => mergeCatalogs(standardCatalog, { language, components: {} })
```

`language` is a tag such as `en`, `en-GB` or `zh-CN`. What is not there falls back to the nearest that is, and to English in the end. The model answers in the language of the question, whichever language the instructions are in; instructions in the language of your users still give better headings and labels.

On the server, `deepseekWriter`, `claudeWriter`, `chatWriter`, `deepseekSearch` and `openversePictures` take `language` for their messages. So does `RemoteConversation` in the page. The controls of the standard set come from Astryx. Their calendar and the names that screen readers use follow the language of the catalog, in English and Chinese. For another language, put [the provider of Astryx](https://astryx.atmeta.com/) around your app. Where that has the same language as the catalog, its words count.

## Your own texts in several languages

Every text in a catalog can be one string, or one for each language:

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

## Another language

Three lists of words make a language complete. Each has an `en.ts` to translate:

| Words                                                                                        | Add with                           |
| -------------------------------------------------------------------------------------------- | ---------------------------------- |
| Instructions for the model, and what a conversation says: [core](../packages/core/src/words) | `addWords('de', { talk, prompt })` |
| What components say: [react](../packages/react/src/words)                                    | `addComponentWords('de', { … })`   |
| What goes wrong with models and searches: [server](../packages/server/src/words.ts)          | `addServiceWords('de', { … })`     |

```ts
import { addWords } from '@openagentui/core'
import { addComponentWords } from '@openagentui/react'

addWords('de', { talk: { failed: 'Das hat nicht geklappt. Bitte noch einmal versuchen.' } })
addComponentWords('de', { loading: 'Wird geladen', close: 'Schließen' })
```

What you leave out stays English. The instructions for the model may stay English for good; begin with what people get to read.

We would like to have more languages in the library itself. [CONTRIBUTING](../CONTRIBUTING.md#another-language) says how.

The same calls change single words in a language that is there, for example what your app calls an estimate.
