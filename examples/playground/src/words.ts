/** What the playground itself says. */
export interface Words {
  title: string
  samples: string
  language: string
  play: string
  stop: string
  content: string
  data: string
  noData: string
  state: string
  none: string
  problems: string
  action: string
  asked(name: string, params: string): string
  crashed: string
  javascript: string
  noJavascript: string
  empty: string
}

export const WORDS: Record<string, Words> = {
  en: {
    title: 'Playground',
    samples: 'Samples',
    language: 'Language',
    play: 'Play it as it is written',
    stop: 'Stop',
    content: 'Document',
    data: 'Data',
    noData: 'none used',
    state: 'State',
    none: 'none',
    problems: 'Problems',
    action: 'Action',
    asked: (name, params) => `asked for ${name}: ${params}`,
    crashed: 'The program stopped responding and was closed.',
    javascript: 'The JavaScript it becomes',
    noJavascript: 'There is nothing to work out.',
    empty: 'Write something on the left, and it appears here.',
  },
  'zh-CN': {
    title: '界面试写台',
    samples: '例子',
    language: '语言',
    play: '逐字播放',
    stop: '停下',
    content: '内容',
    data: '数据',
    noData: '没有用到',
    state: '状态',
    none: '没有',
    problems: '问题',
    action: '动作',
    asked: (name, params) => `请求动作 ${name}：${params}`,
    crashed: '程序停止响应，已经关掉了。',
    javascript: '编译出来的 JavaScript',
    noJavascript: '没有要计算的内容。',
    empty: '左边写点什么，这里就会出现。',
  },
}
