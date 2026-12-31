import { DEFAULT_LANGUAGE, nearest } from '@openagentui/core'
import { en } from './en.ts'
import { zhCN } from './zh-CN.ts'

/**
 * Everything the components say by themselves. To add a language, translate en.ts and add it
 * to WORDS below, or call addComponentWords() in your own app.
 */
export interface Words {
  loading: string
  empty: string
  noData: string
  /** Below the columns that stand in for a chart without room for numbers below zero. */
  asColumns: string
  flowsBelow: string
  broken: string
  option: string
  button: string
  close: string
  estimate: string
  estimateHow: string
  unsourced: string
  unsourcedHow: string
  notThere: string
  notThereHow(pages: string): string
  andOthers(all: number): string
  page(title: string, site?: string, date?: string): string
  list(items: string[]): string
  read(label: string, rows: number | undefined, time: string): string
  from(source: string): string
  computed(source: string): string
  estimated(source: string): string
  data: string
  in(unit: string): string
  target(value: string): string
  /** Next to a number that is outside of its limits. */
  below(limit: string): string
  above(limit: string): string
  low: string
  high: string
  /** Of the parts that a column is made of. */
  total: string
  /** What a number in a chart is that stands for several rows. */
  together(how: 'sum' | 'mean', rows?: number): string
  moreRows(n: number): string
  moreItems(n: number): string
  moreNodes(n: number): string
  titled(name: string, unit?: string): string
  chart(title: string | undefined, items: string[], all: number): string
  /** Beside one point of a chart, or a line across it. */
  note(what: 'mean' | 'max' | 'min' | 'last', value: string): string
  graph(title: string | undefined, nodes: number, links: number): string
  zoomIn: string
  zoomOut: string
  zoomFit: string
  step(n: number, title: string, status?: string): string
  done: string
  now: string
  todo: string
  failed: string
  searching: string
  noPicture: string
  writing(lines: number): string
  run: string
  frame: string
  stopped: string
  missed: string
}

const WORDS: Record<string, Words> = { en, 'zh-CN': zhCN }

export const componentWords = (language: string = DEFAULT_LANGUAGE): Words =>
  WORDS[nearest(Object.keys(WORDS), language)!]

/** Add a language, or say some things differently in one that is there. */
export function addComponentWords(language: string, words: Partial<Words>) {
  WORDS[language] = { ...componentWords(language), ...words }
}
