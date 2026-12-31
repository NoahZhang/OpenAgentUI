import type { Language } from '../../../examples/city/src/common/language.tsx'

/** For the panel on the screen. What the phone says is in remote/words.ts. */
export interface PhonesWords {
  title: string
  how: string
  same: string
  good: string
  other: string
  copy: string
  copied: string
  joined(name: string): string
  more: string
  phones: string
  here: string
  away: string
  drop: string
  dropThis(name: string): string
  code: string
  close: string
}

export const PHONES_WORDS: Record<Language, PhonesWords> = {
  en: {
    title: 'Your phone as a remote',
    how: 'Read this with the camera of your phone. It gets the places, pictures and controls of this screen.',
    same: 'The phone has to be in the same network as this computer.',
    good: 'The code works once, for five minutes.',
    other: 'If it does not open, try another address',
    copy: 'Copy the link',
    copied: 'Copied',
    joined: (name) => `${name} is connected`,
    more: 'Another phone',
    phones: 'Phones of this screen',
    here: 'connected',
    away: 'not open',
    drop: 'Remove',
    dropThis: (name) => `Remove ${name}`,
    code: 'Code for a phone',
    close: 'Close',
  },
  'zh-CN': {
    title: '用手机遥控',
    how: '用手机相机扫一扫，这块屏的地点、画面和控件就会出现在手机上。',
    same: '手机要和这台电脑连着同一个网络。',
    good: '这个码五分钟内有效，只能用一次。',
    other: '打不开时换一个地址',
    copy: '复制链接',
    copied: '已复制',
    joined: (name) => `${name} 已连上`,
    more: '再连一部',
    phones: '能遥控这块屏的手机',
    here: '已连上',
    away: '没有打开',
    drop: '断开',
    dropThis: (name) => `断开 ${name}`,
    code: '给手机扫的码',
    close: '关闭',
  },
}
