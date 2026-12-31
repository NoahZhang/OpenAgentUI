import type { OntologyType } from '../../../examples/city/shared/ontology.ts'

/**
 * A panel that somebody puts together from a few choices, without a model. What can be chosen follows from
 * what the data says about itself and from a look at its rows, so this works for whatever a screen is about.
 * What comes out is a piece of a document like any other: a model can go on from it.
 */

export type Row = Record<string, unknown>

export const HOWS = ['number', 'ranking', 'curve', 'list', 'table'] as const
export type How = (typeof HOWS)[number]
export const SUMS = ['total', 'mean', 'most', 'least'] as const
export type Sum = (typeof SUMS)[number]

/** What rows can be told apart by: a field, or both ends of something that leads from one to the other. */
export interface By {
  key: string
  label: string
  fields: string[]
  /** How many different ones there are. */
  count: number
  /** Every row has one of its own, so there is nothing to add up. */
  alone: boolean
}

/** What is known about one sort of data. */
export interface Facts {
  type: OntologyType
  /** Names of the fields with something to measure. */
  numbers: string[]
  bys: By[]
  /** Those that say when something was. */
  times: By[]
  /** Few enough for a line each: a field that tells rows of the same time apart. */
  lines?: string
  hows: How[]
}

export interface Choice {
  how: How
  /** The number it is about, where there is one. */
  field?: string
  by?: string
  sum?: Sum
}

/** What stands in the panel besides names and numbers. */
export interface PanelWords {
  /** Average delay by city */
  by(by: string, field: string): string
  /** Routes, average delay */
  of(type: string, field: string): string
  /** What stands after either of them when only the first few are shown. */
  top(count: number): string
  /** What was added up, or averaged: Cities, total */
  sums: Record<'total' | 'mean', (type: string) => string>
}

/** Bars in a ranking. With three panels in a column, there is no room for more. */
const TOP = 5
/** If there are only this many, it shows all of them: one that is missing would be missed. */
const ALL = 7
/** Rows of a list or a table. They show as many as fit, and say how many more there are. */
const ROWS = 50
/** More lines than this in one chart cannot be told apart. */
const LINES = 6

/** Where something is on the map is a number as well, but none that anybody wants to compare. */
const POSITION = /^(lng|lon|long|lat|longitude|latitude)$/i
/** 07, 2026, 08:15, 12-30, 2026-12-30T08:15:00Z, 2024 Q4, 2026年12月, 3月 */
const TIME =
  /^(\d\d|(19|20)\d\d|\d{1,4}([-/.:]\d{1,2}){1,2}([ T]\d{1,2}:\d\d.*)?|(19|20)\d\d[ -]?[QHW]\d{1,2}|(\d{2,4}年)?(\d{1,2}月)?(\d{1,2}日)?)$/
/** Adding up percentages, times or distances says nothing. */
const MEASURED =
  /^(%|‰|°|°C|℃|(milli|micro)?s(ec(ond)?s?)?|min(ute)?s?|h(ours?)?|days?|km|m|km\/h|mph|分钟|小时|秒|天|公里|千米|米|度|岁)$/i

const different = (rows: readonly Row[], keyOf: (row: Row) => string) => new Set(rows.map(keyOf)).size

export function study(type: OntologyType, rows: readonly Row[]): Facts {
  const fields = Object.entries(type.properties)
  const numbers = fields.filter(([name, f]) => f.type === 'number' && !POSITION.test(name)).map(([name]) => name)
  const texts = fields.filter(([name, f]) => f.type === 'string' && name !== 'id').map(([name]) => name)
  const values = (name: string) => rows.map((row) => row[name]).filter((v) => v !== null && v !== undefined && v !== '')
  const isTime = (name: string) => values(name).length > 0 && values(name).every((v) => TIME.test(String(v)))
  const by = (...names: string[]): By => {
    const count = different(rows, (row) => JSON.stringify(names.map((name) => row[name])))
    const label = names.map((name) => type.properties[name].label ?? name).join(' → ')
    return { key: names.join(' '), label, fields: names, count, alone: count === rows.length }
  }
  const [times, names] = [texts.filter(isTime), texts.filter((name) => !isTime(name))]
  // A way from one place to another is known by both.
  const ways = names.includes('source') && names.includes('target') ? [by('source', 'target')] : []
  // The first is what the rows are called. Of the others, only what several rows have in common says something about them.
  const others = names.map((name) => by(name)).filter((b, i) => (i === 0 && !ways.length) || !b.alone)
  const bys = [...ways, ...others]
  const when = times.map((name) => by(name))
  const [time] = when
  const lines =
    time && !time.alone ? names.find((name) => by(name).count <= LINES && by(time.key, name).alone) : undefined
  const some = rows.length > 0
  const can: Record<How, boolean> = {
    number: some && numbers.length > 0,
    ranking: some && numbers.length > 0 && bys.length > 0,
    curve: numbers.length > 0 && when.some((t) => t.count > 2),
    // Where rows only differ in when they were, a list of them says nothing.
    list: some && names.length > 0 && !(time && !time.alone),
    table: some && names.length > 0,
  }
  return { type, numbers, bys, times: when, ...(lines ? { lines } : {}), hows: HOWS.filter((how) => can[how]) }
}

/** What to begin with: whatever suits the data best, about the first number there is. */
export function firstChoice(facts: Facts): Choice | undefined {
  const { hows, times, bys, numbers } = facts
  const series = times.some((time) => !time.alone || !bys.length)
  const usual: How[] = series ? ['curve', 'ranking'] : times.length ? ['list'] : ['ranking']
  const how = [...usual, ...hows].find((h) => hows.includes(h))
  return how && settled(facts, { how, field: numbers[0] })
}

/** Which of the choices matter for what is chosen so far. A choice of one is none. */
export function open(facts: Facts, { how, by, field }: Choice): { fields: string[]; bys: By[]; sums: Sum[] } {
  const bys = how === 'ranking' ? facts.bys : how === 'curve' ? facts.times : []
  const chosen = bys.find((b) => b.key === by)
  const added = how === 'number' || (how === 'ranking' && !chosen?.alone) || (how === 'curve' && isAdded(facts, chosen))
  // On the right of a list stands when it was. Only where the data does not know that, there is room for a number.
  const fields = field === undefined || (how === 'list' && facts.times.length) ? [] : facts.numbers
  const several = <T>(list: readonly T[]) => (list.length > 1 ? [...list] : [])
  return { fields: several(fields), bys: several(bys), sums: added ? [...SUMS] : [] }
}

/** The same choice with everything filled in that it needs, and nothing that is not there. */
export function settled(facts: Facts, given: Choice): Choice {
  const { how } = given
  const field = facts.numbers.find((name) => name === given.field) ?? facts.numbers[0]
  const bys = how === 'ranking' ? facts.bys : how === 'curve' ? facts.times : []
  const by = (bys.find((b) => b.key === given.by) ?? bys[0])?.key
  const unit = field === undefined ? '' : (facts.type.properties[field].unit ?? '')
  const sum = given.sum ?? (MEASURED.test(unit) ? 'mean' : 'total')
  return { how, sum, ...(field === undefined ? {} : { field }), ...(by === undefined ? {} : { by }) }
}

/** Whether a curve has to make one number out of several rows of the same time. */
const isAdded = (facts: Facts, time: By | undefined) =>
  Boolean(time && !time.alone && !(facts.lines && time.key === facts.times[0].key))

/** The panel as it stands in a document. */
export function panelFor(facts: Facts, choice: Choice, words: PanelWords): string {
  const { how, field = '', sum = 'total', by: key } = settled(facts, choice)
  const { label = field, unit = '' } = facts.type.properties[field] ?? {}
  const by = [...facts.bys, ...facts.times].find((b) => b.key === key)
  return WRITERS[how]({ facts, field, label, unit, sum, by, words })
}

/** What there is to write about, with a name for all of it. */
interface Subject {
  facts: Facts
  field: string
  label: string
  unit: string
  sum: Sum
  by?: By
  words: PanelWords
}

const WRITERS: Record<How, (about: Subject) => string> = {
  number({ facts, field, label, unit, sum, words }) {
    const stat = (value: string, more: string) =>
      panel(
        '',
        `<Stat ${attribute('label', label)} value={${value}}${unit && ` ${attribute('unit', unit)}`}${more} size="hero" />`,
      )
    if (sum === 'total' || sum === 'mean') {
      const each =
        sum === 'mean'
          ? `(sum, r, _, rows) => sum + ${of('r', field)} / rows.length`
          : `(sum, r) => sum + ${of('r', field)}`
      // Always one digit, or the number would get wider and narrower with every new row.
      const digits = sum === 'mean' ? ' digits={1}' : ''
      return stat(
        `${rowsOf(facts)}.reduce(${each}, 0)`,
        `${digits} ${attribute('note', words.sums[sum](facts.type.label))}`,
      )
    }
    const row = `${rowsOf(facts, { sort: field, down: sum === 'most', limit: 1 })}[0]`
    const whose = facts.bys[0] ?? facts.times[0]
    return stat(of(row, field), whose ? ` note={${nameOf(row, whose)}}` : '')
  },

  ranking({ field, by, facts, sum, ...about }) {
    const isWay = by!.fields.length > 1
    const x = !by!.alone ? 'name' : isWay ? 'way' : by!.key
    const cut = by!.count > ALL
    const limit = cut ? TOP : ALL
    const largest = rowsOf(facts, { sort: field, down: true, limit })
    const data = !by!.alone
      ? `${grouped(facts, by!, field, sum)}.toSorted((a, b) => ${of('b', field)} - ${of('a', field)}).slice(0, ${limit})`
      : isWay
        ? `${largest}.map(r => ({ ...r, way: ${nameOf('r', by!)} }))`
        : largest
    const title = titleOf({ field, by, facts, sum, ...about })
    return panel(cut ? title + about.words.top(TOP) : title, chart('bar', data, x, field))
  },

  curve({ field, by, facts, sum, ...about }) {
    const title = titleOf({ field, by, facts, sum, ...about })
    const inOrder = rowsOf(facts, { sort: by!.key })
    if (!isAdded(facts, by))
      return panel(
        title,
        by!.alone ? chart('area', inOrder, by!.key, field) : chart('line', inOrder, by!.key, field, facts.lines),
      )
    const data = `${grouped(facts, by!, field, sum)}.toSorted((a, b) => (a.name < b.name ? -1 : 1))`
    return panel(title, chart('area', data, 'name', field))
  },

  /** What it is, what state it is in, and on the right when it was, or how much. */
  list({ facts, field, unit }) {
    const { called, texts, when } = partsOf(facts)
    const few = (name: string) => facts.type.properties[name].values?.length ?? Number.POSITIVE_INFINITY
    const others = texts.filter((name) => !called.fields.includes(name) && name !== when)
    const state = others.filter((name) => few(name) < 10).toSorted((a, b) => few(a) - few(b))[0]
    const note = when ? others.findLast((name) => name !== state) : undefined
    const end = when ? of('r', when) : field && `\`\${${of('r', field)}}${spaced(unit)}\``
    const parts = [
      `title: ${nameOf('r', called)}`,
      ...(note ? [`note: ${of('r', note)}`] : []),
      ...(state ? [`tag: ${of('r', state)}`] : []),
      ...(end ? [`time: ${end}`] : []),
    ]
    // What happened comes in the order in which the data has it.
    const rows = rowsOf(facts, { ...(when || !field ? {} : { sort: field, down: true }), limit: ROWS })
    return panel(facts.type.label, `<List items={${rows}.map(r => ({ ${parts.join(', ')} }))} />`)
  },

  table({ facts, field }) {
    const { called, texts, when } = partsOf(facts)
    const other = facts.numbers.find((name) => name !== field) ?? when
    const second = texts.find((name) => !called.fields.includes(name) && name !== when)
    const columns = [...called.fields, field || second, other].filter((name) => name !== undefined)
    const rows = rowsOf(facts, { ...(field ? { sort: field, down: true } : {}), limit: ROWS })
    return panel(facts.type.label, `<Table rows={${rows}} columns={[${columns.map(quoted).join(', ')}]} />`)
  },
}

/** What rows are called, the other words in them, and when they were. */
function partsOf({ type, bys, times }: Facts) {
  const texts = Object.keys(type.properties).filter((name) => type.properties[name].type === 'string' && name !== 'id')
  const called = bys[0] ?? { key: texts[0], label: '', fields: texts.slice(0, 1), alone: true }
  return { called, texts, when: times[0]?.key }
}

// --- Writing it down ---------------------------------------------------------------

const titleOf = ({ facts, by, label, words }: Subject) =>
  by!.fields.length > 1 ? words.of(facts.type.label, label) : words.by(by!.label, label)

const panel = (title: string, inside: string) =>
  `  <Panel${title && ` ${attribute('title', title)}`}>\n    ${inside}\n  </Panel>\n`

const chart = (type: string, data: string, x: string, y: string, group?: string) =>
  `<Chart type="${type}" data={${data}} ${attribute('x', x)} ${attribute('y', y)}${group ? ` ${attribute('group', group)}` : ''} />`

function rowsOf({ type }: Facts, { sort, down, limit }: { sort?: string; down?: boolean; limit?: number } = {}) {
  const params = [
    ...(sort ? [`sort: ${quoted(`${down ? '-' : ''}${sort}`)}`] : []),
    ...(limit ? [`limit: ${limit}`] : []),
  ]
  return `useData(${quoted(type.name)}${params.length ? `, { ${params.join(', ')} }` : ''})`
}

/** One row for everything that has the same name, with one number. */
function grouped(facts: Facts, by: By, field: string, sum: Sum) {
  const total = `rows.reduce((sum, r) => sum + ${of('r', field)}, 0)`
  const all = `...rows.map(r => ${of('r', field)})`
  const one = { total, mean: `${total} / rows.length`, most: `Math.max(${all})`, least: `Math.min(${all})` }[sum]
  const groups = `Object.entries(Object.groupBy(${rowsOf(facts)}, r => ${nameOf('r', by)}))`
  return `${groups}.map(([name, rows]) => ({ name, ${isPlain(field) ? field : quoted(field)}: ${one} }))`
}

const isPlain = (name: string) => /^[A-Za-z_]\w*$/.test(name)
const quoted = (text: string) => `'${text.replace(/[\\']/g, '\\$&')}'`
/** r.name, or r['in percent'] */
const of = (row: string, name: string) => (isPlain(name) ? `${row}.${name}` : `${row}[${quoted(name)}]`)
/** What a row is called. A way is called by both of its ends. */
const nameOf = (row: string, { fields }: By) =>
  fields.length === 1 ? of(row, fields[0]) : `\`${fields.map((name) => `\${${of(row, name)}}`).join(' → ')}\``
const attribute = (name: string, value: string) =>
  /["&<>\\]/.test(value) ? `${name}={${JSON.stringify(value)}}` : `${name}="${value}"`
/** A percent sign stands right behind the number, and a word does not. */
const spaced = (unit: string) => (/^[%‰°℃]?$/.test(unit[0] ?? '') ? unit : ` ${unit}`).replace(/[`\\$]/g, '\\$&')
