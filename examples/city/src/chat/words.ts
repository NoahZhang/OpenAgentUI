import type { Language } from '../common/language.tsx'

export interface ChatWords {
  title: string
  sample: string
  connecting: string
  // The list on the left
  show: string
  hide: string
  chats: string
  start: string
  nothing: string
  remove(title: string): string
  sure: string
  yes: string
  no: string
  settings: string
  // An empty chat
  welcome(place: string): string
  about: string
  // Messages
  you: string
  answer: string
  edit: string
  editing: string
  replaces: string
  cancel: string
  thinking(seconds: number): string
  /** Above an answer: opens what the model thought before it. */
  thought(seconds: number): string
  /** The same where nobody knows for how long. */
  thoughts: string
  /** While it writes and there is nothing to see yet, with the data it reads as far as that is known. */
  preparing(data: readonly string[]): string
  copy: string
  copied: string
  retry: string
  code: string
  written: string
  compiled: string
  noCode: string
  pages: string
  latest: string
  // Where to type
  ask: string
  first: string
  more: string
  send: string
  stop: string
  speak: string
  stopSpeaking: string
  online: string
  onlineLabel: string
  onlineOn: string
  onlineOff: string
  needsModel: string
}

export const CHAT_WORDS: Record<Language, ChatWords> = {
  en: {
    title: 'Chat',
    sample: 'Sample data. The city and its companies are made up.',
    connecting: 'Connecting …',
    show: 'Show chats',
    hide: 'Hide chats',
    chats: 'Chats',
    start: 'New chat',
    nothing: 'What you ask is kept here.',
    remove: (title) => `Delete “${title}”`,
    sure: 'Delete this chat?',
    yes: 'Delete',
    no: 'Keep',
    settings: 'Settings',
    welcome: (place) => `What do you want to know about ${place}?`,
    about:
      'Answers are written with charts, tables and controls where those say it better. Numbers come from the data platform.',
    you: 'You asked',
    answer: 'Answer',
    edit: 'Edit',
    editing: 'Change your question',
    replaces: 'This replaces the answer and everything after it.',
    cancel: 'Cancel',
    thinking: (s) => (s >= 2 ? `Thinking, ${s} s` : 'Thinking …'),
    thought: (s) => `Thought for ${s} s`,
    thoughts: 'What it thought',
    preparing: (data) => (data.length ? `Preparing data: ${data.join(', ')} …` : 'Writing …'),
    copy: 'Copy',
    copied: 'Copied',
    retry: 'Try again',
    code: 'Code',
    written: 'Written by the model',
    compiled: 'Compiled to JavaScript',
    noCode: 'Plain text. There is nothing to run.',
    pages: 'Web pages',
    latest: 'Go to the latest',
    ask: 'Your question',
    first: 'Ask anything',
    more: 'Ask something else, or go into detail',
    send: 'Send',
    stop: 'Stop',
    speak: 'Speak',
    stopSpeaking: 'Stop listening',
    online: 'Web',
    onlineLabel: 'Web search',
    onlineOn: 'What is not in the data is looked up on the web',
    onlineOff: 'Only data from the platform is used',
    needsModel: 'To answer anything you ask, connect a model first.',
  },
  'zh-CN': {
    title: '聊天',
    sample: '示例数据，城市和企业为虚构。',
    connecting: '正在连接…',
    show: '显示聊天列表',
    hide: '收起聊天列表',
    chats: '聊天',
    start: '新聊天',
    nothing: '问过的会留在这里。',
    remove: (title) => `删除「${title}」`,
    sure: '删除这个聊天？',
    yes: '删除',
    no: '保留',
    settings: '配置',
    welcome: (place) => `想了解${place}的什么？`,
    about: '用图表、表格和控件更容易说清的地方，回答里会直接放上。数字来自数据平台。',
    you: '你问',
    answer: '回答',
    edit: '修改',
    editing: '修改问题',
    replaces: '发出后，这个回答和后面的内容都会被替换。',
    cancel: '取消',
    thinking: (s) => (s >= 2 ? `正在想，${s} 秒` : '正在想…'),
    thought: (s) => `想了 ${s} 秒`,
    thoughts: '思考过程',
    preparing: (data) => (data.length ? `正在准备数据：${data.join('、')}…` : '正在写…'),
    copy: '复制',
    copied: '已复制',
    retry: '重新回答',
    code: '代码',
    written: '模型写的',
    compiled: '编译成的 JavaScript',
    noCode: '这是纯文字，没有要运行的内容。',
    pages: '引用的网页',
    latest: '到最新的回答',
    ask: '问题',
    first: '问什么都可以',
    more: '接着问，或者问点别的',
    send: '发送',
    stop: '停下',
    speak: '用说的',
    stopSpeaking: '停止听写',
    online: '联网',
    onlineLabel: '联网搜索',
    onlineOn: '数据里没有的，会上网搜索',
    onlineOff: '只用平台里的数据',
    needsModel: '要回答随便问的问题，先连上一个模型。',
  },
}
