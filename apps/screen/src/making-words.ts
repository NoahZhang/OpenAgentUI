import type { Language } from '../../../examples/city/src/common/language.tsx'

interface MakingWords {
  title: string
  close: string
  show: string
  written: string
  compiled: string
  live: string
  by(model: string): string
  prepared: string
  byHand: string
  kept: string
  pages: string
  firstWord: string
  firstDrawn: string
  allWritten: string
  length: string
  characters(n: string): string
  elements: string
  updates: string
  seconds(n: string): string
  elementsOf(n: number): string
  updatesOf(n: number): string
  sandbox(ownThread: boolean): string
}

export const MAKING_WORDS: Record<Language, MakingWords> = {
  en: {
    title: 'How it was made',
    close: 'Close this panel',
    show: 'What to show',
    written: 'Written',
    compiled: 'Compiled',
    live: 'written just now',
    by: (model) => `by ${model}`,
    prepared: 'prepared demo',
    byHand: 'changed by hand since',
    kept: 'a picture kept earlier',
    pages: 'Web pages it refers to',
    firstWord: 'First word',
    firstDrawn: 'First part drawn',
    allWritten: 'All written',
    length: 'Length',
    characters: (n) => `${n} chars`,
    elements: 'On screen',
    updates: 'Updates',
    seconds: (n) => `${n} s`,
    elementsOf: (n) => String(n),
    updatesOf: (n) => String(n),
    sandbox: (own) =>
      `The compiled JavaScript runs in a QuickJS sandbox${own ? ' in a thread of its own' : ''}. It has no network and cannot touch the page.`,
  },
  'zh-CN': {
    title: '生成过程',
    close: '收起过程',
    show: '看什么',
    written: '模型写的',
    compiled: '编译后',
    live: '现场生成',
    by: (model) => `${model} 现场生成`,
    prepared: '准备好的演示',
    byHand: '之后手动调整过',
    kept: '之前存下的画面',
    pages: '引用的网页',
    firstWord: '写出第一个字',
    firstDrawn: '画出第一块',
    allWritten: '全部写完',
    length: '写了',
    characters: (n) => `${n} 字`,
    elements: '屏上元素',
    updates: '画面更新',
    seconds: (n) => `${n} 秒`,
    elementsOf: (n) => `${n} 个`,
    updatesOf: (n) => `${n} 处`,
    sandbox: (own) =>
      `编译后的 JavaScript 在${own ? '独立线程的' : ''} QuickJS 沙箱里运行，不能联网，也碰不到页面本身。`,
  },
}
