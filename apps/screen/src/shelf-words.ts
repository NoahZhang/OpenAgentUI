import type { Language } from '../../../examples/city/src/common/language.tsx'

export interface ShelfWords {
  /** The button that opens it, and the first of its two halves. */
  pictures: string
  screens: string
  close: string
  /** When nothing is kept yet. */
  nothing: string
  keep: string
  /** What a card does, for whoever cannot see that it is one. */
  show(title: string): string
  more(title: string): string
  name(title: string): string
  rename: string
  replace: string
  rest: string
  takePart: string
  earlier: string
  later: string
  drop: string
  sure: string
  yes: string
  no: string
  /** A picture that is left out while the others take turns. */
  rests: string
  turns: string
  each: string
  long(seconds: number): string
  /** When it begins by itself. Undefined where it never does. */
  begins(seconds: number): string
  play: string
  /** The screen that opens when an address names none. */
  usual: string
  here: string
  open: string
  add: string
  addName: string
  blank: string
  copy: string
  address: string
  /** After its address was copied. */
  copied: string
}

export const SHELF_WORDS: Record<Language, ShelfWords> = {
  en: {
    pictures: 'Pictures',
    screens: 'Screens',
    close: 'Close',
    nothing: 'Keep what is on the screen, and it is back with one click. Or let several of them take turns.',
    keep: 'Keep this one',
    show: (title) => `Show ${title}`,
    more: (title) => `More about ${title}`,
    name: (title) => `Another name for ${title}`,
    rename: 'Rename',
    replace: 'Replace with what is shown',
    rest: 'Leave out of the turns',
    takePart: 'Let it take turns again',
    earlier: 'Move left',
    later: 'Move right',
    drop: 'Delete',
    sure: 'This cannot be taken back.',
    yes: 'Delete',
    no: 'Cancel',
    rests: 'Left out',
    turns: 'Take turns while nobody is here',
    each: 'Each for',
    long: (s) => (s < 60 ? `${s} s` : `${s / 60} min`),
    begins: (s) =>
      `Begins after ${s < 60 ? `${s} seconds` : s === 60 ? 'a minute' : `${s / 60} minutes`} without anybody`,
    play: 'Play now',
    usual: 'Main screen',
    here: 'This one',
    open: 'In use',
    add: 'New screen',
    addName: 'What to call it',
    blank: 'Empty',
    copy: 'Copy this one',
    address: 'Copy its address',
    copied: 'Copied',
  },
  'zh-CN': {
    pictures: '画面',
    screens: '屏幕',
    close: '关闭',
    nothing: '把屏幕上的画面存下来，以后点一下就回来；存几张，还能轮着放。',
    keep: '存下现在这张',
    show: (title) => `显示“${title}”`,
    more: (title) => `“${title}”的更多操作`,
    name: (title) => `给“${title}”改名`,
    rename: '改名',
    replace: '换成现在这张',
    rest: '轮播时跳过',
    takePart: '重新参加轮播',
    earlier: '往前挪',
    later: '往后挪',
    drop: '删除',
    sure: '删掉就找不回来了。',
    yes: '删除',
    no: '留着',
    rests: '轮播时跳过',
    turns: '没人时轮播',
    each: '每张',
    long: (s) => (s < 60 ? `${s} 秒` : `${s / 60} 分钟`),
    begins: (s) => `没人操作 ${s < 60 ? `${s} 秒` : `${s / 60} 分钟`}后开始`,
    play: '现在播放',
    usual: '主屏幕',
    here: '就是这块',
    open: '正在使用',
    add: '新建一块屏',
    addName: '给它起个名字',
    blank: '空白',
    copy: '复制这块屏',
    address: '复制地址',
    copied: '已复制',
  },
}
