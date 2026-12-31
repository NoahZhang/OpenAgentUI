import { mergeCatalogs, nearest } from '@openagentui/core'
import { CITY_MAP } from '../../../examples/city/shared/catalog.ts'
import type { Example } from '../../../examples/city/shared/sample/examples.ts'
import { blankWith, PLACE_RULES, places } from '../shared/places.ts'
import type { Subject } from '../shared/subject.ts'
import { examples as en } from './examples.en.ts'
import { examples as zh } from './examples.zh-CN.ts'

const EXAMPLES: Record<string, Example[]> = { en, 'zh-CN': zh }

/** A big screen about a city, dark like the rooms where such screens hang. */
export const CITY: Subject = {
  id: 'stage',
  mode: 'screen',
  look: 'dark',
  catalog: mergeCatalogs(CITY_MAP, places(['CityMap'])),
  purpose: {
    en: 'This interface fills the big screen of a city operations centre. Most of the time people only look at it from a few metres away, and now and then one of them uses it.',
    'zh-CN': '这块界面占满城市运行中心的一整块大屏。平时大家只是在几米外看，偶尔有一个人操作。',
  },
  rules: [
    ...PLACE_RULES,
    {
      en: 'Use CityMap as the scene unless the request is about something that has no place. It is never in a <Panel>, and it shows all the companies, also while one of them is picked.',
      'zh-CN':
        '主景一般用 CityMap，和地点没有关系的问题才用别的。它不放进 <Panel>；选中某一家时，地图上仍然保留全部企业。',
    },
  ],
  examples: (language) => EXAMPLES[nearest(Object.keys(EXAMPLES), language)!],
  blank: blankWith(`<script>
const districts = useData('District', { sort: '-gdp' })
const firms = useData('Enterprise', { sort: '-revenue' })
const [picked, setPicked] = useState(null)
</script>

<Scene>
  <CityMap regions={districts} height="gdp" points={firms} focus={picked} onPick={hit => setPicked(hit.name)} />
</Scene>
`),
}
