import type { Ontology } from '../../../examples/city/shared/ontology.ts'
import { type Both, sampleOf } from '../../../examples/city/shared/sample/sample.ts'
import { angleBetween, unit } from './sphere.ts'

/*
 * What flies between twenty cities. The cities and where they are, are real, and so are the
 * distances. Everything else is made up: the figures, the delays, and what happens there.
 *
 * It goes on by itself: planes land, numbers move, and every few minutes something happens somewhere. All of that
 * follows from how long it has been going on, so whoever looks at the same moment sees the same.
 */
const REGIONS: Record<string, Both> = {
  europe: ['Europe', '欧洲'],
  asia: ['Asia', '亚洲'],
  africa: ['Africa', '非洲'],
  north: ['North America', '北美洲'],
  south: ['South America', '南美洲'],
  oceania: ['Oceania', '大洋洲'],
}

interface City {
  name: Both
  in: keyof typeof REGIONS
  at: [lng: number, lat: number]
  /** Planned for today. */
  departures: number
  /** In percent, against the same day of last week. */
  change: number
  /** Planes that are on their way there now, from anywhere. */
  inbound: number
  onTime: number
  delay: number
  /** Busy at night as well, because long flights meet there. */
  night?: boolean
}
const CITIES: Record<string, City> = {
  newyork: city(['New York', '纽约'], 'north', [-74, 40.7], 1610, 2.1, 312, 76, 22),
  tokyo: city(['Tokyo', '东京'], 'asia', [139.7, 35.7], 1260, 3.4, 226, 93, 6),
  london: city(['London', '伦敦'], 'europe', [-0.1, 51.5], 1204, 0.8, 286, 81, 17),
  shanghai: city(['Shanghai', '上海'], 'asia', [121.5, 31.2], 1145, 5.2, 241, 88, 11),
  beijing: city(['Beijing', '北京'], 'asia', [116.4, 39.9], 1020, 3.9, 198, 87, 12),
  paris: city(['Paris', '巴黎'], 'europe', [2.35, 48.86], 692, 1.6, 214, 84, 14),
  delhi: city(['Delhi', '德里'], 'asia', [77.2, 28.6], 690, 6.8, 156, 72, 27),
  moscow: city(['Moscow', '莫斯科'], 'europe', [37.6, 55.7], 655, -1.2, 118, 85, 12),
  saopaulo: city(['São Paulo', '圣保罗'], 'south', [-46.6, -23.5], 604, 1.1, 122, 82, 15),
  dubai: city(['Dubai', '迪拜'], 'asia', [55.3, 25.2], 598, 4.7, 232, 86, 12, true),
  sanfrancisco: city(['San Francisco', '旧金山'], 'north', [-122.4, 37.8], 566, -0.6, 148, 80, 18),
  singapore: city(['Singapore', '新加坡'], 'asia', [103.8, 1.35], 512, 4.1, 171, 91, 8, true),
  sydney: city(['Sydney', '悉尼'], 'oceania', [151.2, -33.9], 468, 0.4, 104, 83, 13),
  cairo: city(['Cairo', '开罗'], 'africa', [31.2, 30], 286, 2.8, 84, 78, 19, true),
  nairobi: city(['Nairobi', '内罗毕'], 'africa', [36.8, -1.3], 196, 5.5, 47, 80, 16),
  lagos: city(['Lagos', '拉各斯'], 'africa', [3.4, 6.5], 172, 3.2, 39, 71, 26),
  capetown: city(['Cape Town', '开普敦'], 'africa', [18.4, -33.9], 168, 1.9, 42, 89, 9),
  tashkent: city(['Tashkent', '塔什干'], 'asia', [69.2, 41.3], 110, 7.3, 29, 90, 8),
  reykjavik: city(['Reykjavik', '雷克雅未克'], 'europe', [-21.9, 64.1], 94, -2.4, 38, 79, 18),
  dakar: city(['Dakar', '达喀尔'], 'africa', [-17.4, 14.7], 72, 2.2, 21, 82, 14),
}
function city(
  name: Both,
  region: City['in'],
  at: City['at'],
  departures: number,
  change: number,
  inbound: number,
  onTime: number,
  delay: number,
  night = false,
): City {
  return { name, in: region, at, departures, change, inbound, onTime, delay, night }
}

/** Flights a day, each way. */
const ROUTES: Record<string, Record<string, number>> = {
  paris: {
    london: 58,
    newyork: 46,
    dubai: 24,
    tokyo: 20,
    shanghai: 18,
    moscow: 18,
    beijing: 16,
    cairo: 16,
    delhi: 14,
    sanfrancisco: 14,
    singapore: 12,
    saopaulo: 12,
    dakar: 12,
    reykjavik: 12,
    lagos: 8,
    nairobi: 8,
    capetown: 6,
  },
  london: {
    newyork: 64,
    dubai: 36,
    delhi: 22,
    sanfrancisco: 20,
    reykjavik: 20,
    singapore: 16,
    tokyo: 14,
    shanghai: 14,
    cairo: 14,
    capetown: 10,
    lagos: 10,
    nairobi: 10,
  },
  newyork: { sanfrancisco: 72, saopaulo: 18, tokyo: 14, dubai: 12, reykjavik: 10 },
  tokyo: { shanghai: 64, beijing: 40, singapore: 28, sanfrancisco: 26, sydney: 12 },
  shanghai: { beijing: 96, singapore: 34, sanfrancisco: 16, sydney: 10 },
  beijing: { moscow: 12, tashkent: 6 },
  dubai: { delhi: 42, moscow: 20, cairo: 18, singapore: 16, sydney: 12, nairobi: 12 },
  singapore: { sydney: 30, delhi: 12 },
  sydney: { sanfrancisco: 8 },
  moscow: { tashkent: 16, cairo: 8 },
  saopaulo: { lagos: 4, dakar: 4 },
  capetown: { nairobi: 6 },
}

/** Hours until a few of the planes land. The others are anywhere on their way. */
const LEFT: Record<string, number> = {
  'shanghai paris': 3.2,
  'tokyo sanfrancisco': 7.4,
  'cairo paris': 1.3,
  'newyork paris': 6.2,
}
/** One route has several planes in the sample, to be looked at closely: how much of the way each of them has come. */
const SEVERAL: Record<string, number[]> = {
  'london newyork': [0.32, 0.07, 0.19, 0.48, 0.67, 0.88],
  'newyork london': [0.74, 0.12, 0.25, 0.41, 0.56, 0.93],
}

/** How the departures of a day are spread over its hours. */
const DAY = [5, 2, 1, 1, 3, 16, 46, 66, 64, 58, 52, 55, 60, 57, 52, 55, 61, 68, 64, 54, 44, 33, 21, 11]
const NIGHT = [40, 45, 47, 38, 28, 26, 30, 40, 46, 42, 33, 28, 27, 32, 38, 34, 28, 25, 26, 30, 35, 39, 41, 42]

interface Happening {
  at: string
  kind: keyof typeof KINDS
  title: Both
  effect: Both
  /** Minutes that planes wait longer because of it. */
  wait: number
  /** When it began, and when it is over, in seconds. What began before all this has the time it says. */
  from: number | string
  till: number
}
const happening = (
  at: string,
  kind: Happening['kind'],
  title: Both,
  effect: Both,
  wait: number,
  from: Happening['from'],
  till: number,
): Happening => ({ at, kind, title, effect, wait, from, till })

const landings = (minutes: number): Both => [`Landings wait ${minutes} minutes longer`, `降落平均多等 ${minutes} 分钟`]
const departures = (minutes: number): Both => [
  `Take-offs wait ${minutes} minutes longer`,
  `起飞平均多等 ${minutes} 分钟`,
]
/** How things stand at the beginning, latest first. Some of it is over after a while. */
const BEFORE: Happening[] = [
  happening(
    'delhi',
    'weather',
    ['Fog lifts slowly, departures move back', '雾散得慢，起飞整体顺延'],
    departures(27),
    27,
    '14:20',
    200,
  ),
  happening(
    'newyork',
    'weather',
    ['Thunderstorms nearby, some routes go around', '附近有雷雨，部分航线绕行'],
    landings(18),
    18,
    '14:05',
    640,
  ),
  happening(
    'london',
    'runway',
    ['Northern runway closed for repairs', '北侧跑道关闭检修'],
    landings(12),
    12,
    '13:40',
    900,
  ),
  happening(
    'sanfrancisco',
    'weather',
    ['Low clouds, landings on one runway only', '云层低，只用一条跑道降落'],
    landings(11),
    11,
    '13:15',
    400,
  ),
  happening('paris', 'traffic', ['More planes than usual', '航班比平时密'], landings(6), 6, '12:50', 760),
  happening(
    'shanghai',
    'traffic',
    ['Limits on traffic have been lifted', '流量限制已经解除'],
    ['Back to the usual pace', '恢复正常放行'],
    0,
    '12:10',
    -200,
  ),
  happening(
    'singapore',
    'weather',
    ['The storm has passed', '雷雨已经过去'],
    ['Both runways in use again', '两条跑道都已恢复'],
    0,
    '11:35',
    -300,
  ),
  happening(
    'sydney',
    'runway',
    ['New runway lights are in use', '新的跑道灯投入使用'],
    ['Two runways at night again', '夜间恢复双跑道运行'],
    0,
    '10:20',
    -450,
  ),
]
/** What happens after that, and again and again. */
const AFTER: Happening[] = [
  happening(
    'tokyo',
    'weather',
    ['Strong crosswind, planes land further apart', '侧风很大，降落间隔拉长'],
    landings(14),
    14,
    50,
    290,
  ),
  happening('dubai', 'runway', ['Sand on the southern runway', '南侧跑道有积沙'], landings(16), 16, 330, 540),
  happening(
    'beijing',
    'traffic',
    ['Too many planes at once, take-offs are held', '空域繁忙，放行变慢'],
    departures(19),
    19,
    500,
    740,
  ),
  happening(
    'singapore',
    'weather',
    ['Thunderstorm, landings are paused', '雷暴，暂停降落'],
    landings(25),
    25,
    730,
    940,
  ),
  happening(
    'saopaulo',
    'traffic',
    ['A computer failure slows down check-in', '值机系统故障，登机变慢'],
    departures(21),
    21,
    960,
    1170,
  ),
]
const ROUND = 1200
/** When it is over: planes go as usual. */
const OVER: Both = ['Back to the usual pace', '恢复正常放行']
/** For so many seconds, it is worth knowing that something is over. After that, nobody has to look out for it. */
const KNOWN = 500

/** One second here is that many there, or nobody would ever see a plane land. It begins at half past two. */
const PACE = 12
const clock = (at: number) => {
  const minutes = Math.floor(14.5 * 60 + (at * PACE) / 60) % (24 * 60)
  return [minutes / 60, minutes % 60].map((n) => String(Math.floor(n)).padStart(2, '0')).join(':')
}

type Happened = Omit<Happening, 'from'> & { from: number; time: string; id: string }
/** All that has happened by now and still matters, latest first. */
function happenedBy(at: number): Happened[] {
  const list = BEFORE.map((e, i): Happened => ({ ...e, from: -i - 1, time: String(e.from), id: `e${i + 1}` }))
  for (let round = Math.max(0, Math.floor(at / ROUND) - 1); round * ROUND <= at; round++)
    AFTER.forEach((e, i) => {
      const from = round * ROUND + Number(e.from)
      if (from > at) return
      const id = `r${round + 1}-${i + 1}`
      list.push({ ...e, from, till: round * ROUND + e.till, time: clock(from), id })
    })
  return list.sort((a, b) => b.from - a.from)
}

/** How much longer planes wait in a city than at the beginning, in minutes. It builds up, and goes back slowly. */
function waitIn(city: string, happened: readonly Happened[], at: number): number {
  const share = (since: number, takes: number) => Math.max(0, Math.min(1, since / takes))
  let wait = 0
  for (const e of happened) {
    if (e.at !== city) continue
    const over = share(at - e.till, 90)
    wait += e.from < 0 ? -e.wait * over : e.wait * share(at - e.from, 45) * (1 - over)
  }
  return wait
}

/** What goes up and down by itself, between -1 and 1. Everything begins at 0. */
const drift = (i: number, at: number) => {
  const wave = (t: number) =>
    0.62 * Math.sin(2 * Math.PI * (t / 210 + spread(i))) + 0.38 * Math.sin(2 * Math.PI * (t / 83 + spread(i + 31)))
  return (wave(at) - wave(0)) / 2
}

const KINDS = {
  weather: ['Weather', '天气'],
  runway: ['Runway', '跑道'],
  traffic: ['Traffic', '流量'],
} satisfies Record<string, Both>

/** The flights in one language, the way an ontology platform would describe them. */
export const sampleFlights = sampleOf((language, say) => {
  const hours = say(['h', '小时'])
  const minutes = say(['min', '分钟'])
  const flights = say(['flights', '班'])
  const planes = say(['planes', '架'])
  const state = { limited: say(['Limited', '受影响']), normal: say(['Back to normal', '已恢复']) }
  const place = (label: Both) => ({ type: 'string' as const, label: say(label) })
  const onTime = { type: 'number' as const, label: say(['On time', '准点率']), unit: '%' }
  const delay = { type: 'number' as const, label: say(['Average delay', '平均晚点']), unit: minutes }

  const ontology: Ontology = {
    name: say(['Flights around the world', '全球航班']),
    language,
    types: [
      {
        name: 'Airport',
        label: say(['Cities', '城市']),
        desc: say([
          'Twenty large cities, one row each, with the figures of all their airports together. The names in every other type are those in name',
          '二十座大城市，每座一行，是它所有机场合起来的数字。其他类型里写的城市都是这里的 name',
        ]),
        properties: {
          name: place(['City', '城市']),
          region: { ...place(['Continent', '大洲']), values: Object.values(REGIONS).map(say) },
          lng: { type: 'number', label: say(['Longitude', '经度']) },
          lat: { type: 'number', label: say(['Latitude', '纬度']) },
          departures: { type: 'number', label: say(['Departures today', '今天起飞']), unit: flights },
          change: { type: 'number', label: say(['Against last week', '比上周同日']), unit: '%' },
          inbound: { type: 'number', label: say(['On their way there now', '正飞往这里']), unit: planes },
          onTime,
          delay,
        },
      },
      {
        name: 'Route',
        label: say(['Routes', '航线']),
        desc: say(['The routes between these cities, one row for each direction', '这些城市之间的航线，每个方向一行']),
        properties: {
          source: place(['From', '出发']),
          target: place(['To', '到达']),
          flights: { type: 'number', label: say(['Flights a day', '每天航班']), unit: flights },
          inAir: { type: 'number', label: say(['In the air now', '正在天上']), unit: planes },
          hours: { type: 'number', label: say(['Flight time', '飞行时间']), unit: hours },
          distance: { type: 'number', label: say(['Distance', '距离']), unit: say(['km', '公里']) },
          onTime,
          delay,
        },
      },
      {
        name: 'Flight',
        label: say(['Planes in the air', '天上的飞机']),
        desc: say([
          'Single planes that are in the air now: one on every route, and several between London and New York',
          '此刻在天上的飞机，一架一行：每条航线一架，伦敦和纽约之间有好几架',
        ]),
        properties: {
          source: place(['From', '出发']),
          target: place(['To', '到达']),
          progress: { type: 'number', label: say(['Of the way', '已飞']), unit: '%' },
          left: { type: 'number', label: say(['Until landing', '还要飞']), unit: hours },
          delay: { type: 'number', label: say(['Late by', '晚点']), unit: minutes },
        },
      },
      {
        name: 'Hour',
        label: say(['Departures by the hour', '每小时起飞']),
        desc: say([
          'Departures of today by the hour, in the time of the city, from 00 to 23',
          '今天每小时的起飞班次，当地时间，从 00 到 23',
        ]),
        properties: {
          airport: place(['City', '城市']),
          hour: { type: 'string', label: say(['Hour', '时刻']) },
          departures: { type: 'number', label: say(['Departures', '起飞']), unit: flights },
        },
      },
      {
        name: 'Event',
        label: say(['Events', '动态']),
        desc: say([
          'What keeps planes waiting today, and what is back to normal, latest first',
          '今天哪里要多等、哪里已经恢复，最新的在前',
        ]),
        properties: {
          title: { type: 'string', label: say(['What happens', '事件']) },
          airport: place(['City', '城市']),
          kind: { type: 'string', label: say(['Kind', '类型']), values: Object.values(KINDS).map(say) },
          state: { type: 'string', label: say(['State', '状态']), values: Object.values(state) },
          effect: { type: 'string', label: say(['Effect', '影响']) },
          wait: { type: 'number', label: say(['Longer wait', '多等']), unit: minutes },
          time: { type: 'string', label: say(['Time', '时间']) },
        },
      },
    ],
  }

  const name = (key: string) => say(CITIES[key].name)
  const routes = Object.entries(ROUTES).flatMap(([a, to]) =>
    Object.entries(to).flatMap(([b, daily]) => [routeFrom(a, b, daily), routeFrom(b, a, daily)]),
  )
  const hoursOfAll = Object.entries(CITIES).flatMap(([key, c]) =>
    share(c.departures, c.night ? NIGHT : DAY).map((departures, h) => ({
      airport: name(key),
      hour: String(h).padStart(2, '0'),
      departures,
    })),
  )
  const rowsAt = (at: number) => {
    const happened = happenedBy(at)
    const waits = Object.fromEntries(Object.keys(CITIES).map((key) => [key, waitIn(key, happened, at)]))
    return {
      Airport: Object.entries(CITIES).map(([key, c], i) => ({
        id: key,
        name: say(c.name),
        region: say(REGIONS[c.in]),
        lng: c.at[0],
        lat: c.at[1],
        departures: c.departures,
        change: c.change,
        inbound: c.inbound + Math.round(c.inbound * (0.07 * drift(i, at) + 0.02 * drift(200, at))),
        ...punctual(c.onTime, c.delay, waits[key], drift(i + 50, at)),
      })),
      Route: routes.map(({ from, to, onTime, delay, inAir, ...route }, i) => ({
        id: `${from}-${to}`,
        source: name(from),
        target: name(to),
        ...route,
        inAir: Math.max(1, inAir + Math.round(inAir * 0.12 * drift(i + 7, at))),
        ...punctual(onTime, delay, (waits[from] + waits[to]) / 2, drift(i + 90, at)),
      })),
      Flight: routes.flatMap(({ from, to, hours, delay }, i) => {
        const known = LEFT[`${from} ${to}`]
        const gone = known === undefined ? 0.1 + 0.8 * spread(i) : 1 - known / hours
        return (SEVERAL[`${from} ${to}`] ?? [gone]).map((share, k) => {
          // When one has landed, the next one takes off.
          const way = share + (at * PACE) / 3600 / hours
          const lap = Math.floor(way)
          const left = Math.max(at ? 0.1 : 0.3, round(hours * (1 - (way - lap)), 1))
          return {
            id: `${from}-${to}-${k + 1}${lap ? `-${lap}` : ''}`,
            source: name(from),
            target: name(to),
            progress: Math.max(1, Math.round((1 - left / hours) * 100)),
            left,
            delay: Math.max(0, Math.round((spread(i * 7 + k * 3 + 1 + lap * 5) - 0.55) * 2.4 * delay)),
          }
        })
      }),
      Hour: hoursOfAll,
      Event: happened.flatMap((e) => {
        if (at >= e.till + KNOWN) return []
        const over = at >= e.till
        return {
          id: e.id,
          title: say(e.title),
          airport: name(e.at),
          kind: say(KINDS[e.kind]),
          state: over ? state.normal : state.limited,
          effect: say(over && e.wait ? OVER : e.effect),
          wait: over ? 0 : e.wait,
          time: e.time,
        }
      }),
    }
  }
  // Everybody asks for the same moment.
  let last: { at: number; rows: ReturnType<typeof rowsAt> } | undefined
  const rows = (at: number) => {
    const moment = Math.max(0, Math.floor(at))
    if (last?.at !== moment) last = { at: moment, rows: rowsAt(moment) }
    return last.rows
  }
  return { ontology, rows }
})

function routeFrom(from: string, to: string, flights: number) {
  const [a, b] = [CITIES[from], CITIES[to]]
  const distance = Math.round((angleBetween(unit(...a.at), unit(...b.at)) * 6371) / 10) * 10
  // In the north the wind blows from west to east, so the way there takes longer than the way back.
  const east = Math.sin(((b.at[0] - a.at[0]) * Math.PI) / 180)
  const hours = round((distance / 860) * (1 - 0.06 * east) + 0.6, 1)
  const luck = spread(from.length * 5 + to.length * 3 + flights) - 0.5
  return {
    from,
    to,
    flights,
    inAir: Math.max(1, Math.round((flights * hours) / 24)),
    hours,
    distance,
    onTime: Math.round((a.onTime + b.onTime) / 2 + luck * 8),
    delay: Math.max(3, Math.round((a.delay + b.delay) / 2 - luck * 8)),
  }
}

/** Whoever has to wait longer is less often on time. */
function punctual(onTime: number, delay: number, wait: number, drift: number) {
  return {
    onTime: Math.max(30, Math.min(99, Math.round(onTime - 0.5 * wait - 2.4 * drift))),
    delay: Math.max(2, Math.round(delay + 0.6 * wait + 2.4 * drift)),
  }
}

const round = (value: number, digits: number) => Number(value.toFixed(digits))
/** Numbers between 0 and 1 that look like chance and are the same every time. */
const spread = (i: number) => (0.37 + i * 0.6180339887) % 1

/** Splits a number by weights, so that the parts add up to it again. */
function share(total: number, weights: number[]): number[] {
  const all = weights.reduce((sum, w) => sum + w, 0)
  let [seen, given] = [0, 0]
  return weights.map((w) => {
    seen += w
    const upTo = Math.round((total * seen) / all)
    const part = upTo - given
    given = upTo
    return part
  })
}
