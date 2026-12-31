import type { Language } from '../../../examples/city/src/common/language.tsx'
import type { How, PanelWords, Sum } from '../shared/new-panel.ts'
import type { Side } from '../shared/sizes.ts'

export interface ArrangingWords {
  /** The button that begins it. */
  arrange: string
  how: string
  /** The same for a screen with nothing on it that could be moved. */
  begin: string
  /** What the history calls it. */
  byHand: string
  automatic: string
  undo: string
  done: string
  move(title: string): string
  remove(title: string): string
  larger(title: string): string
  smaller: string
  width: Record<Side, string>
  height(title: string): string
  /** What a panel without a title is called. */
  untitled: string
  add: string
  addTo: Record<Side, string>
  /** What the model gets to read when somebody says what a new panel should show. */
  asked: Record<Side, (what: string) => string>
  close: string
  data: string
  /** There are no rows of this. */
  nothing: string
  field: string
  as: string
  by: string
  sum: string
  hows: Record<How, string>
  sums: Record<Sum, string>
  say: string
  put: string
  panel: PanelWords
}

/** A label in the middle of a sentence. GDP stays as it is. */
const inside = (label: string) => (/^\p{Lu}\p{Ll}/u.test(label) ? label[0].toLowerCase() + label.slice(1) : label)

export const ARRANGING_WORDS: Record<Language, ArrangingWords> = {
  en: {
    arrange: 'Arrange',
    how: 'Drag an edge to resize, drag a panel to move it',
    begin: 'Add a panel on either side, and choose what it shows',
    byHand: 'Arranged by hand',
    automatic: 'Automatic sizes',
    undo: 'Undo',
    done: 'Done',
    move: (title) => `Move ${title}`,
    remove: (title) => `Remove ${title}`,
    larger: (title) => `Enlarge ${title}`,
    smaller: 'Put it back',
    width: { Left: 'Width of the left column', Right: 'Width of the right column' },
    height: (title) => `Height of ${title}`,
    untitled: 'this panel',
    add: 'Add a panel',
    addTo: { Left: 'Add a panel on the left', Right: 'Add a panel on the right' },
    asked: {
      Left: (what) => `Add a panel at the end of the left column: ${what}`,
      Right: (what) => `Add a panel at the end of the right column: ${what}`,
    },
    close: 'Close',
    data: 'Data',
    nothing: 'There is nothing in it right now.',
    field: 'What to show',
    as: 'How to show it',
    by: 'By',
    sum: 'Which number',
    hows: { number: 'Number', ranking: 'Ranking', curve: 'Curve', list: 'List', table: 'Table' },
    sums: { total: 'Total', mean: 'Average', most: 'Highest', least: 'Lowest' },
    say: 'Or say what you want to see',
    put: 'Add',
    panel: {
      by: (by, field) => `${field}, by ${inside(by)}`,
      of: (type, field) => `${type}: ${inside(field)}`,
      top: (count) => `, top ${count}`,
      sums: { total: (type) => `${type}, total`, mean: (type) => `${type}, average` },
    },
  },
  'zh-CN': {
    arrange: '调整布局',
    how: '拖边缘调大小，拖面板换位置',
    begin: '在两边加一块，再选它显示什么',
    byHand: '手动调整',
    automatic: '恢复自动大小',
    undo: '撤销',
    done: '完成',
    move: (title) => `移动“${title}”`,
    remove: (title) => `去掉“${title}”`,
    larger: (title) => `放大“${title}”`,
    smaller: '放回原处',
    width: { Left: '左栏的宽度', Right: '右栏的宽度' },
    height: (title) => `“${title}”的高度`,
    untitled: '这一块',
    add: '加一块',
    addTo: { Left: '在左边加一块', Right: '在右边加一块' },
    asked: {
      Left: (what) => `在左侧一列的最后加一块：${what}`,
      Right: (what) => `在右侧一列的最后加一块：${what}`,
    },
    close: '关闭',
    data: '用什么数据',
    nothing: '现在里面没有数据。',
    field: '看什么',
    as: '怎么显示',
    by: '按什么分',
    sum: '看哪个数',
    hows: { number: '数字', ranking: '排行', curve: '曲线', list: '列表', table: '表格' },
    sums: { total: '合计', mean: '平均', most: '最高', least: '最低' },
    say: '或者说一句想看什么',
    put: '放上去',
    panel: {
      by: (by, field) => `${field}，按${by}`,
      of: (type, field) => `${type}：${field}`,
      top: (count) => `，前 ${count}`,
      sums: { total: (type) => `${type}合计`, mean: (type) => `${type}平均` },
    },
  },
}
