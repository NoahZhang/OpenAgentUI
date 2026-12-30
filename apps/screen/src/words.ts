import type { Language } from '../../../examples/city/src/common/language.tsx'

export interface ScreenWords {
  title: string
  sample: string
  connecting: string
  thinking(seconds: number): string
  /** While it writes and the picture is still the last one, with the data it reads as far as that is known. */
  preparing(data: readonly string[]): string
  writing: string
  stale(time: string): string
  updated(time: string): string
  undo: string
  making: string
  settings: string
  fullscreen: string
  empty: string
  needsModel: string
  speak: string
  stopSpeaking: string
  ask: string
  first: string
  more: string
  online: string
  onlineLabel: string
  onlineOn: string
  onlineOff: string
  stop: string
  go: string
  /** While it goes round, for when all of it is in view. */
  whole: string
}

export const SCREEN_WORDS: Record<Language, ScreenWords> = {
  en: {
    title: 'Big screen',
    sample: 'Sample data, all made up',
    connecting: 'Connecting …',
    thinking: (s) => (s >= 2 ? `Thinking, ${s} s` : 'Thinking …'),
    preparing: (data) => (data.length ? `Preparing data: ${data.join(', ')} …` : 'Writing …'),
    writing: 'Drawing while it writes …',
    stale: (time) => `Not updated since ${time}`,
    updated: (time) => `Updated ${time}`,
    undo: 'Undo',
    making: 'Behind the scenes',
    settings: 'Settings',
    fullscreen: 'Full screen',
    empty: 'Say something, and it appears here.',
    needsModel: 'To answer anything you ask, connect a model first.',
    speak: 'Speak',
    stopSpeaking: 'Stop listening',
    ask: 'What do you want to see on the screen?',
    first: 'Say what you want to see',
    more: 'Change it, or ask for something else',
    online: 'Web',
    onlineLabel: 'Web search',
    onlineOn: 'What is not in the data is looked up on the web',
    onlineOff: 'Only data from the platform is used',
    stop: 'Stop',
    go: 'Show',
    whole: 'All',
  },
  'zh-CN': {
    title: '大屏',
    sample: '示例数据，均为虚构',
    connecting: '正在连接…',
    thinking: (s) => (s >= 2 ? `正在想怎么画，${s} 秒` : '正在想怎么画…'),
    preparing: (data) => (data.length ? `正在准备数据：${data.join('、')}…` : '正在写…'),
    writing: '边写边画…',
    stale: (time) => `${time} 之后没能更新`,
    updated: (time) => `${time} 更新`,
    undo: '撤销',
    making: '过程',
    settings: '配置',
    fullscreen: '全屏',
    empty: '说一句话，这里就会出现对应的画面。',
    needsModel: '要回答随便说的话，先连上一个模型。',
    speak: '用说的',
    stopSpeaking: '停止听写',
    ask: '想在大屏上看到什么',
    first: '说出你想在大屏上看到什么',
    more: '接着改，或者说个新的',
    online: '联网',
    onlineLabel: '联网搜索',
    onlineOn: '数据里没有的，会上网搜索',
    onlineOff: '只用平台里的数据',
    stop: '停下',
    go: '生成',
    whole: '全貌',
  },
}
