import type { Language } from '../../../../examples/city/src/common/language.tsx'

export interface RemoteWords {
  /** Where things stand with the screen. */
  states: Record<'new' | 'connecting' | 'here' | 'away' | 'lost' | 'unknown', string>
  /** What to do about it. */
  scan: string
  whole: string
  undo: string
  pictures: string
  play: string
  pause: string
  controls: string
  panels: string
  enlarge(title: string): string
  reduce(title: string): string
  less: string
  more: string
  ask: string
  first: string
  send: string
  speak: string
  stopSpeaking: string
  busy: string
  stop: string
  levels: Record<'warn' | 'bad', string>
  go: string
  close: string
  others(count: number): string
}

export const REMOTE_WORDS: Record<Language, RemoteWords> = {
  en: {
    states: {
      new: 'Not connected yet',
      connecting: 'Connecting …',
      here: 'Connected',
      away: 'The big screen is not open right now',
      lost: 'No connection. Trying again …',
      unknown: 'This phone does not belong to the screen any more',
    },
    scan: 'Press the phone at the bottom of the big screen, and read the code there with the camera of this phone.',
    whole: 'All of it',
    undo: 'Undo',
    pictures: 'Pictures',
    play: 'Play',
    pause: 'Pause',
    controls: 'In this picture',
    panels: 'Enlarge',
    enlarge: (title) => `Enlarge ${title}`,
    reduce: (title) => `Put ${title} back`,
    less: 'Less',
    more: 'More',
    ask: 'What do you want to see?',
    first: 'Try one of these',
    send: 'Show',
    speak: 'Speak',
    stopSpeaking: 'Stop listening',
    busy: 'The screen is working on it …',
    stop: 'Stop',
    levels: { warn: 'Needs attention', bad: 'Something is wrong' },
    go: 'Show me',
    close: 'Got it',
    others: (n) => `and ${n} more`,
  },
  'zh-CN': {
    states: {
      new: '还没有连上大屏',
      connecting: '正在连接…',
      here: '已连上',
      away: '大屏现在没有打开',
      lost: '连不上，正在重试…',
      unknown: '这部手机已经断开',
    },
    scan: '在大屏底部点手机图标，再用这部手机的相机扫那里的码。',
    whole: '全貌',
    undo: '撤销',
    pictures: '画面',
    play: '轮播',
    pause: '停下',
    controls: '这张画面里的',
    panels: '放大',
    enlarge: (title) => `放大“${title}”`,
    reduce: (title) => `把“${title}”放回去`,
    less: '减少',
    more: '增加',
    ask: '想在大屏上看什么',
    first: '试试这些',
    send: '发送',
    speak: '用说的',
    stopSpeaking: '不听了',
    busy: '大屏正在准备…',
    stop: '停下',
    levels: { warn: '需要留意', bad: '出问题了' },
    go: '去看看',
    close: '知道了',
    others: (n) => `还有 ${n} 条`,
  },
}
