import { nearest } from '@openagentui/core'
import type { ObjectQuery, Ontology } from '../ontology.ts'

/**
 * A city that does not exist, with everything in it: its map, its companies, its figures and
 * what happens there. Every text comes as [English, Chinese].
 */
type Both = [en: string, zh: string]

const CITY: Both = ['Seaward City', '望海市']
const DISTRICTS: Record<string, Both> = {
  harbour: ['Harbourside', '临港区'],
  eastbay: ['Eastbay', '东湾区'],
  millfield: ['Millfield', '禾丰区'],
  westcliff: ['Westcliff', '西岭区'],
}
const CHAINS: Record<string, Both> = {
  medical: ['Medical devices', '医疗器械'],
  carbon: ['Carbon fibre', '碳纤维'],
  ships: ['Shipbuilding', '船舶海工'],
  seafood: ['Seafood', '海洋食品'],
  electronics: ['Electronics', '电子信息'],
  energy: ['New energy', '新能源'],
  textiles: ['Textiles', '纺织服装'],
}
const FIRMS: Record<
  string,
  { name: Both; in: string; chain: string; revenue: number; growth: number; at: [number, number] }
> = {
  headland: {
    name: ['Headland Medical', '海岬医疗'],
    in: 'harbour',
    chain: 'medical',
    revenue: 186,
    growth: 12.4,
    at: [160.55, 37.42],
  },
  bluebay: {
    name: ['Blue Bay Composites', '蓝湾复材'],
    in: 'harbour',
    chain: 'carbon',
    revenue: 74,
    growth: -3.1,
    at: [160.85, 37.38],
  },
  clearlight: {
    name: ['Clearlight Electronics', '澄光电子'],
    in: 'harbour',
    chain: 'electronics',
    revenue: 58,
    growth: 4.8,
    at: [160.5, 37.24],
  },
  eastpoint: {
    name: ['Eastpoint Offshore', '东岬海工'],
    in: 'eastbay',
    chain: 'ships',
    revenue: 92,
    growth: 18.2,
    at: [161.3, 37.4],
  },
  whale: {
    name: ['Whale Isle Foods', '鲸屿海洋食品'],
    in: 'eastbay',
    chain: 'seafood',
    revenue: 66,
    growth: -1.6,
    at: [161.15, 36.84],
  },
  tidesong: {
    name: ['Tidesong Shipyard', '听涛船舶'],
    in: 'eastbay',
    chain: 'ships',
    revenue: 41,
    growth: -6.8,
    at: [161.1, 37.1],
  },
  millstone: {
    name: ['Millstone Motors', '文泽电机'],
    in: 'millfield',
    chain: 'electronics',
    revenue: 52,
    growth: 9.5,
    at: [160.46, 37.05],
  },
  greenshoot: {
    name: ['Greenshoot Biotech', '青禾生物'],
    in: 'millfield',
    chain: 'medical',
    revenue: 37,
    growth: 6.4,
    at: [160.62, 36.93],
  },
  northlat: {
    name: ['Northern Weavers', '北纬纺织'],
    in: 'millfield',
    chain: 'textiles',
    revenue: 29,
    growth: -4.9,
    at: [160.32, 36.88],
  },
  brightshore: {
    name: ['Brightshore Energy', '曜岸新能源'],
    in: 'westcliff',
    chain: 'energy',
    revenue: 48,
    growth: 7.2,
    at: [160.22, 37.3],
  },
  ebb: {
    name: ['Ebb and Flow Foods', '汐和食品'],
    in: 'westcliff',
    chain: 'seafood',
    revenue: 23,
    growth: 2.7,
    at: [160.16, 37.05],
  },
}
const SUPPLIES: [from: string, to: string, value: number][] = [
  ['bluebay', 'headland', 6.2],
  ['clearlight', 'headland', 9.4],
  ['greenshoot', 'headland', 5.1],
  ['bluebay', 'eastpoint', 11.8],
  ['tidesong', 'eastpoint', 14.6],
  ['clearlight', 'millstone', 4.3],
  ['millstone', 'eastpoint', 3.7],
  ['millstone', 'brightshore', 7.5],
  ['whale', 'ebb', 5.9],
  ['eastpoint', 'brightshore', 2.8],
]
const EVENTS: { title: Both; firm: string; good: boolean; impact: Both; date: string }[] = [
  {
    title: ['New implant approved for sale', '骨科耗材获准上市'],
    firm: 'headland',
    good: true,
    impact: ['New product sooner than planned', '新品上市窗口提前'],
    date: '12-20',
  },
  {
    title: ['Export duty on carbon fibre may rise', '碳纤维制品出口关税可能上调'],
    firm: 'bluebay',
    good: false,
    impact: ['Orders from abroad at risk', '出口订单承压'],
    date: '12-19',
  },
  {
    title: ['Wins contract for a wind installation ship', '中标深远海风电安装船'],
    firm: 'eastpoint',
    good: true,
    impact: ['Work for local suppliers', '带动本地配套'],
    date: '12-18',
  },
  {
    title: ['Delivery of one ship delayed', '一艘在建船舶交付延期'],
    firm: 'tidesong',
    good: false,
    impact: ['Payment comes later', '回款周期拉长'],
    date: '12-17',
  },
  {
    title: ['Second factory opens', '二期厂房竣工投产'],
    firm: 'millstone',
    good: true,
    impact: ['More capacity', '产能释放'],
    date: '12-15',
  },
  {
    title: ['Smaller fishing quotas proposed', '远洋渔业配额收紧征求意见'],
    firm: 'whale',
    good: false,
    impact: ['Raw material gets dearer', '原料成本上行'],
    date: '12-12',
  },
  {
    title: ['Permit for battery storage delayed', '储能项目环评延期'],
    firm: 'brightshore',
    good: false,
    impact: ['Building starts later', '开工节点后移'],
    date: '12-10',
  },
  {
    title: ['Named one of the leading small firms', '入选专精特新名单'],
    firm: 'clearlight',
    good: true,
    impact: ['Easier to raise money', '融资与补贴利好'],
    date: '12-08',
  },
]
const PROJECTS: { name: Both; in: string; progress: number; planned: number; investment: number }[] = [
  {
    name: ['Offshore wind equipment base', '深远海风电装备基地'],
    in: 'eastbay',
    progress: 72,
    planned: 70,
    investment: 58,
  },
  {
    name: ['Medical device park, phase 3', '医疗器械产业园三期'],
    in: 'harbour',
    progress: 45,
    planned: 60,
    investment: 36,
  },
  { name: ['Carbon fibre line', '碳纤维万吨级产线'], in: 'harbour', progress: 88, planned: 85, investment: 42 },
  { name: ['Seafood kitchen', '海洋预制菜加工中心'], in: 'eastbay', progress: 31, planned: 40, investment: 12 },
  { name: ['Smart motor park', '智能电机产业园'], in: 'millfield', progress: 64, planned: 60, investment: 21 },
  { name: ['Battery storage plant', '储能示范电站'], in: 'westcliff', progress: 18, planned: 35, investment: 27 },
]
const INDICATORS: { name: Both; value: number; target: number }[] = [
  { name: ['New jobs in the city', '城镇新增就业'], value: 81, target: 90 },
  { name: ['Days with good air', '空气质量优良天数'], value: 94, target: 90 },
  { name: ['Citizen requests answered in time', '市民诉求按期办结'], value: 97, target: 95 },
  { name: ['First visit at a local clinic', '基层医疗机构首诊'], value: 62, target: 70 },
]
const ECONOMY: Record<
  string,
  { gdp: number; growth: number; industry: number; investment: number; retail: number; share: number }
> = {
  harbour: { gdp: 1120, growth: 5.8, industry: 7.4, investment: 4.6, retail: 520, share: 34 },
  eastbay: { gdp: 1085, growth: 5.1, industry: 6.9, investment: 5.2, retail: 398, share: 41 },
  millfield: { gdp: 870, growth: 4.6, industry: 6.1, investment: 3.4, retail: 312, share: 38 },
  westcliff: { gdp: 520, growth: 4.2, industry: 5.3, investment: 2.9, retail: 172, share: 33 },
}
const QUARTERS = ['2024 Q4', '2025 Q1', '2025 Q2', '2025 Q3', '2025 Q4', '2026 Q1', '2026 Q2', '2026 Q3']
const TREND: Record<string, { gdp: number[]; industry: number[] }> = {
  harbour: { gdp: [5.1, 5.2, 5.4, 5.3, 5.5, 5.6, 5.7, 5.8], industry: [6.2, 6.4, 6.6, 6.5, 6.9, 7.1, 7.2, 7.4] },
  eastbay: { gdp: [5.6, 5.5, 5.3, 5.4, 5.2, 5.0, 5.0, 5.1], industry: [7.3, 7.2, 7.0, 7.1, 6.8, 6.6, 6.7, 6.9] },
  millfield: { gdp: [4.0, 4.1, 4.3, 4.2, 4.4, 4.5, 4.5, 4.6], industry: [5.1, 5.3, 5.5, 5.4, 5.7, 5.9, 6.0, 6.1] },
  westcliff: { gdp: [3.6, 3.7, 3.9, 3.8, 4.0, 4.1, 4.2, 4.2], industry: [4.4, 4.6, 4.8, 4.7, 5.0, 5.1, 5.2, 5.3] },
}

export interface Sample {
  ontology: Ontology
  query(type: string, q?: ObjectQuery): Record<string, unknown>[]
}

const made = new Map<string, Sample>()

/** The sample city in one language, the way an ontology platform would describe it. */
export function sampleCity(language: string): Sample {
  const code = nearest(['en', 'zh-CN'], language)!
  let sample = made.get(code)
  if (!sample) made.set(code, (sample = make(code)))
  return sample
}

function make(language: string): Sample {
  const say = ([en, zh]: Both) => (language === 'en' ? en : zh)
  const names = (list: Record<string, Both>) => Object.values(list).map(say)
  const money = say(['$m', '亿元'])
  const district = { type: 'string' as const, label: say(['District', '所在区']), values: names(DISTRICTS) }
  const tone = { good: say(['Good', '正向']), bad: say(['Bad', '负向']) }

  const ontology: Ontology = {
    name: say(CITY),
    language,
    types: [
      {
        name: 'District',
        label: say(['Districts', '各区']),
        desc: say(['Latest figures of the four districts, one row each', '四个区的最新经济指标，每个区一行']),
        properties: {
          name: { type: 'string', label: say(['District', '区']), values: names(DISTRICTS) },
          gdp: { type: 'number', label: 'GDP', unit: money },
          gdpGrowth: { type: 'number', label: say(['GDP growth', 'GDP 增速']), unit: '%' },
          industryGrowth: { type: 'number', label: say(['Industrial growth', '工业增速']), unit: '%' },
          investmentGrowth: { type: 'number', label: say(['Investment growth', '投资增速']), unit: '%' },
          retail: { type: 'number', label: say(['Retail sales', '社零总额']), unit: money },
          industryShare: { type: 'number', label: say(['Industry, share of GDP', '工业占 GDP 比重']), unit: '%' },
        },
      },
      {
        name: 'DistrictTrend',
        label: say(['Growth by quarter', '各区季度走势']),
        desc: say([
          'Growth of each district in the last 8 quarters, one row per district and quarter',
          '各区最近 8 个季度的增速，每个区每季度一行',
        ]),
        properties: {
          district,
          quarter: { type: 'string', label: say(['Quarter', '季度']) },
          gdpGrowth: { type: 'number', label: say(['GDP growth', 'GDP 增速']), unit: '%' },
          industryGrowth: { type: 'number', label: say(['Industrial growth', '工业增速']), unit: '%' },
        },
      },
      {
        name: 'Enterprise',
        label: say(['Companies', '企业']),
        desc: say(['The most important companies', '重点企业']),
        properties: {
          name: { type: 'string', label: say(['Company', '企业']) },
          district,
          chain: { type: 'string', label: say(['Industry', '产业链']), values: names(CHAINS) },
          revenue: { type: 'number', label: say(['Revenue', '营收']), unit: money },
          growth: { type: 'number', label: say(['Revenue growth', '营收增速']), unit: '%' },
          lng: { type: 'number', label: say(['Longitude', '经度']) },
          lat: { type: 'number', label: say(['Latitude', '纬度']) },
        },
      },
      {
        name: 'Supply',
        label: say(['Supplies', '供应关系']),
        desc: say([
          'Who supplies whom: source supplies target, value is what for per year',
          '企业之间的供货关系，source 供货给 target，value 是年供货额',
        ]),
        properties: {
          source: { type: 'string', label: say(['Supplier', '供货方']) },
          target: { type: 'string', label: say(['Buyer', '采购方']) },
          value: { type: 'number', label: say(['Supplied per year', '供货额']), unit: money },
        },
      },
      {
        name: 'Event',
        label: say(['News', '产业事件']),
        desc: say([
          'News of the last 30 days about these companies, each judged good or bad',
          '最近 30 天和重点企业有关的新闻事件，每条有正负判断',
        ]),
        properties: {
          title: { type: 'string', label: say(['Title', '标题']) },
          enterprise: { type: 'string', label: say(['Company', '企业']) },
          tone: { type: 'string', label: say(['Judged', '判断']), values: [tone.good, tone.bad] },
          impact: { type: 'string', label: say(['What it means', '影响']) },
          date: { type: 'string', label: say(['Date', '日期']) },
        },
      },
      {
        name: 'Project',
        label: say(['Projects', '重点项目']),
        desc: say(['Large projects being built', '在建重点项目']),
        properties: {
          name: { type: 'string', label: say(['Project', '项目']) },
          district,
          progress: { type: 'number', label: say(['Done', '进度']), unit: '%' },
          planned: { type: 'number', label: say(['Planned by now', '计划进度']), unit: '%' },
          investment: { type: 'number', label: say(['Investment', '总投资']), unit: money },
        },
      },
      {
        name: 'Indicator',
        label: say(['Quality of life', '民生指标']),
        desc: say(['How far the goals for the people of the city are met', '全市民生指标的完成情况']),
        properties: {
          name: { type: 'string', label: say(['Goal', '指标']) },
          value: { type: 'number', label: say(['Reached', '完成率']), unit: '%' },
          target: { type: 'number', label: say(['Target', '目标']), unit: '%' },
        },
      },
    ],
  }

  const firm = (id: string) => say(FIRMS[id].name)
  const rows: Record<string, Record<string, unknown>[]> = {
    District: Object.entries(ECONOMY).map(([id, e]) => ({
      id,
      name: say(DISTRICTS[id]),
      gdp: e.gdp,
      gdpGrowth: e.growth,
      industryGrowth: e.industry,
      investmentGrowth: e.investment,
      retail: e.retail,
      industryShare: e.share,
    })),
    DistrictTrend: Object.entries(TREND).flatMap(([id, t]) =>
      QUARTERS.map((quarter, i) => ({
        id: `${id}-${i}`,
        district: say(DISTRICTS[id]),
        quarter,
        gdpGrowth: t.gdp[i],
        industryGrowth: t.industry[i],
      })),
    ),
    Enterprise: Object.entries(FIRMS).map(([id, f]) => ({
      id,
      name: say(f.name),
      district: say(DISTRICTS[f.in]),
      chain: say(CHAINS[f.chain]),
      revenue: f.revenue,
      growth: f.growth,
      lng: f.at[0],
      lat: f.at[1],
    })),
    Supply: SUPPLIES.map(([from, to, value], i) => ({ id: `s${i + 1}`, source: firm(from), target: firm(to), value })),
    Event: EVENTS.map((e, i) => ({
      id: `v${i + 1}`,
      title: say(e.title),
      enterprise: firm(e.firm),
      tone: e.good ? tone.good : tone.bad,
      impact: say(e.impact),
      date: e.date,
    })),
    Project: PROJECTS.map((p, i) => ({
      id: `p${i + 1}`,
      name: say(p.name),
      district: say(DISTRICTS[p.in]),
      progress: p.progress,
      planned: p.planned,
      investment: p.investment,
    })),
    Indicator: INDICATORS.map((n, i) => ({ id: `i${i + 1}`, name: say(n.name), value: n.value, target: n.target })),
  }

  return {
    ontology,
    query(type, q = {}) {
      const all = rows[type]
      if (!all) throw new Error(`There is no object type called "${type}"`)
      let list = all.filter((row) =>
        Object.entries(q.where ?? {}).every(([k, want]) =>
          Array.isArray(want) ? want.includes(row[k]) : row[k] === want,
        ),
      )
      if (q.sort) {
        const down = q.sort.startsWith('-')
        const key = q.sort.replace(/^[-+]/, '')
        const order = new Intl.Collator(language)
        list = [...list].sort((a, b) => {
          const [x, y] = [a[key], b[key]]
          const d = typeof x === 'number' && typeof y === 'number' ? x - y : order.compare(String(x), String(y))
          return down ? -d : d
        })
      }
      return list.slice(0, q.limit ?? 500)
    },
  }
}
