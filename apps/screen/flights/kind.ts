import { mergeCatalogs, nearest } from '@openagentui/core'
import type { Example } from '../../../examples/city/shared/sample/examples.ts'
import { blankWith, PLACE_RULES, places } from '../shared/places.ts'
import type { Subject } from '../shared/subject.ts'
import { examples as en } from './examples.en.ts'
import { examples as zh } from './examples.zh-CN.ts'
import { sampleFlights } from './sample.ts'

const EXAMPLES: Record<string, Example[]> = { en, 'zh-CN': zh }

const GLOBE = {
  components: {
    Globe: {
      desc: {
        en: 'The earth, which can be turned. places takes rows with name, lng and lat; size is the name of the field that says how important each of them is, as only the most important ones have room for their names. links takes rows with source and target, both of them names of places, and draws ways with planes on them; with a field progress, the plane of a row starts at that many percent of the way. focus is the name of a place to turn to, and null shows the whole earth. onPick gets { kind, name } of what was clicked. Next to every place, name is null.',
        'zh-CN':
          '地球，可以转动。places 传带 name、lng、lat 的行；size 写用哪个字段表示重要程度，位置不够时只标出重要的地名。links 传带 source、target 的行（都写地名），会画成航线，线上有飞机在飞；行里有 progress 时，飞机从全程的这个百分比处开始。focus 写地名，地球会转过去，null 是看全球。onPick 在点某个地点时收到 { kind, name }，点在旁边时 name 是 null。',
      },
      props: 'places: any[]; size?: string; links?: any[]; focus?: string; onPick?: (hit: any) => void',
      children: 'none' as const,
      example:
        '<Globe places={airports} size="departures" links={routes} focus={picked} onPick={hit => setPicked(hit.name)} />',
    },
  },
}

/** A big screen about flights between large cities, in daylight. This folder is what to replace for one about something else. */
export const FLIGHTS: Subject = {
  id: 'flights',
  mode: 'screen',
  look: 'light',
  catalog: mergeCatalogs(GLOBE, places(['Globe'])),
  sample: sampleFlights,
  moves: 20,
  purpose: {
    en: 'This interface fills a big screen that shows the flights between large cities all over the world. Most of the time people only look at it from a few metres away, and now and then one of them uses it.',
    'zh-CN': '这块界面占满一整块大屏，展示全球大城市之间的航班。平时大家只是在几米外看，偶尔有一个人操作。',
  },
  rules: [
    ...PLACE_RULES,
    {
      en: 'Use Globe as the scene unless the request is about something that has no place. Show all the cities on it, also while one of them is picked. Elsewhere in the interface, it only goes into a <Panel>.',
      'zh-CN':
        '主景一般用 Globe，和地点没有关系的问题才用别的。选中某座城市时，地球上仍然保留全部城市。不当主景时，它只放在 <Panel> 里。',
    },
  ],
  examples: (language) => EXAMPLES[nearest(Object.keys(EXAMPLES), language)!],
  blank: blankWith(`<script>
const airports = useData('Airport', { sort: '-inbound' })
const routes = useData('Route', { sort: '-inAir' })
const [picked, setPicked] = useState(null)
</script>

<Scene>
  <Globe places={airports} size="departures" links={routes.slice(0, 40)} focus={picked} onPick={hit => setPicked(hit.name)} />
</Scene>
`),
}
