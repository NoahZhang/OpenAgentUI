import {
  type CatalogInput,
  defineCatalog,
  inLanguage,
  type Mode,
  mergeCatalogs,
  systemPrompt,
  type Text,
} from '@openagentui/core'
import { standardCatalog } from '@openagentui/react/catalog'
import { type Ontology, toSources } from './ontology.ts'
import { chatExamples, type Example } from './sample/examples.ts'
import type { Sample } from './sample/sample.ts'

/** A map of the city, for the pages that are about it. */
export const CITY_MAP = {
  components: {
    CityMap: {
      desc: {
        en: 'A map of the city that can be moved, zoomed and turned. regions takes the rows of District, height the name of the field that decides how tall they are; points takes rows of Enterprise; links takes rows of Supply and draws them as arcs; focus is the name of a company or district to fly to, and null shows the whole city; view="2d" shows it from above. onPick gets { kind, name } of what was clicked. Next to everything, name is null.',
        'zh-CN':
          '城市地图，可以拖动、缩放、旋转。regions 传 District 的行，height 写用哪个字段决定柱体高度；points 传 Enterprise 的行；links 传 Supply 的行，会画成飞线；focus 写企业名或区名，镜头会飞过去，null 是看全市；view 用 2d 看平面。onPick 在点某个区或企业时收到 { kind, name }，点在空白处时 name 是 null。',
      },
      props:
        "regions?: any[]; height?: string; points?: any[]; links?: any[]; focus?: string; view?: '3d' | '2d'; onPick?: (hit: any) => void",
      children: 'none',
      example:
        '<CityMap regions={districts} height="gdp" points={firms} focus={picked} onPick={hit => setPicked(hit.name)} />',
    },
  },
} satisfies CatalogInput

/** One thing that an interface can ask for, whatever it is about. */
const ASK = {
  components: {},
  actions: {
    ask: {
      desc: {
        en: 'Says something in the name of whoever is using this, so that things go on from there. For buttons like "Tell me more".',
        'zh-CN': '替用户说一句话，让界面接着变。用在"展开看看"这类按钮上。',
      },
      params: 'text: string',
    },
  },
} satisfies CatalogInput

/** A sort of page: what can be on it, what the model is told about it, and which answers are prepared for it. */
export interface Kind {
  /** What its history is kept under. Several sorts may share a database, and cannot read each other's documents. */
  id: string
  mode: Mode
  /** Components of its own, and what it changes about those that every sort of page has. */
  catalog?: CatalogInput
  /** Made-up data of its own, which the prepared answers are about. Without it, that is the sample city. */
  sample?: (language: string) => Sample
  /** Seconds after which its made-up data is worth reading again. Without it, nothing ever happens there. */
  moves?: number
  /** Where it is, and who looks at it. */
  purpose: Text
  rules: Text[]
  examples: (language: string) => Example[]
  /** The document that a new screen begins with: a scene on the made-up data, and nothing else. A chat begins with nothing. */
  blank?: string
}

export const CHAT: Kind = {
  id: 'chat',
  mode: 'chat',
  catalog: CITY_MAP,
  purpose: {
    en: 'People who work for the city ask about its economy, its companies and its goals here, and about anything else that comes up at work.',
    'zh-CN': '在城市部门工作的人在这里问经济、企业和各项目标，也会问工作里遇到的别的事。',
  },
  rules: [
    {
      en: 'At most one Chart, Graph, Table or CityMap for each thing you want to show. Several of them only when the question asks for an overview.',
      'zh-CN': '想说明一件事，最多用一个 Chart、Graph、Table 或 CityMap。只有要看整体情况时才放几个。',
    },
    {
      en: 'Put controls and the numbers they change into one Box with tone="none" and border.',
      'zh-CN': '控件和它改变的数字放进同一个 Box，写 tone="none" 和 border。',
    },
  ],
  examples: chatExamples,
}

const WHERE: Text = {
  en: 'where only takes values to be equal to, one or several. Compare, sort and add up after reading, with the methods of lists. sort is the name of a field, with a - in front for the largest first.',
  'zh-CN':
    'where 只写相等条件，可以给一组值；大小比较、排序、求和在取回之后用数组方法做。sort 写字段名，前面加 - 表示从大到小。',
}
const OTHER_DATA: Text = {
  en: 'These examples use other sample data. Take the way of writing from them, and data sources, fields and values only from the list above.',
  'zh-CN': '这几个例子用的是另一份示例数据，只学写法。能用的数据源、字段和取值以上面列出的为准。',
}

/** The components and the data of a page. The same everywhere, apart from what a kind of page changes. */
export function cityCatalog(ontology: Ontology, language: string, kind: Kind = CHAT): CatalogInput {
  return mergeCatalogs(standardCatalog, ASK, ...(kind.catalog ? [kind.catalog] : []), {
    language,
    components: {},
    sources: toSources(ontology),
  })
}

/** What the model is told. On another ontology than the sample one, the examples only show how to write. */
export function cityPrompt(kind: Kind, ontology: Ontology, language: string, sample = true): string {
  const say = (text: Text) => inLanguage(text, language)
  return systemPrompt({
    mode: kind.mode,
    catalog: defineCatalog(cityCatalog(ontology, language, kind)),
    purpose: say(kind.purpose),
    rules: [...kind.rules, WHERE].map(say),
    examples: kind.examples(language).filter((e) => e.teach),
    examplesNote: sample ? undefined : say(OTHER_DATA),
  })
}
