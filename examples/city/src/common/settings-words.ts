import type { Language } from './language.tsx'

export interface SettingsWords {
  title: string
  using(model: string): string
  elsewhere: string[]
  offline: string
  failed(status: number): string
  reading: string
  protocol: string
  protocolHint: string
  address: string
  addressHint: { openai: string; anthropic: string }
  key: string
  keyFromEnv(end: string): string
  keySaved(end: string): string
  noKey: string
  dropKey: string
  model: string
  modelHint: string
  thinking: string
  efforts: Record<string, string>
  thinkingHint: string
  search: { ready: string; missing: string }
  keptHere: string
  saveAnyway: string
  connecting: string
  save: string
  saved: string
  connected(model: string, seconds: number): string
  canSearch: string
  cannotSearch(reason: string): string
}

export const SETTINGS_WORDS: Record<Language, SettingsWords> = {
  en: {
    title: 'Choose a model',
    using: (model) => `Now using ${model}`,
    elsewhere: [
      'This is an online demo. Whatever you ask is answered by your own Claude account, and by no other model.',
      'To use any other model, run the version for your computer and fill in its address and key there.',
    ],
    offline: 'The server cannot be reached. Is it still running?',
    failed: (status) => `That did not work (${status})`,
    reading: 'One moment …',
    protocol: 'Protocol of the service',
    protocolHint: 'Nearly every service speaks the OpenAI protocol. If you are not sure, choose that one.',
    address: 'Address of the service',
    addressHint: { openai: 'The part before /chat/completions', anthropic: 'The part before /v1/messages' },
    key: 'Key',
    keyFromEnv: (end) => `Using the one from the environment${end && ` that ends in ${end}`}. Leave empty to keep it`,
    keySaved: (end) => `Saved${end && `, ends in ${end}`}. Leave empty to keep it`,
    noKey: 'Leave empty if the service needs none',
    dropKey: 'Delete the saved key',
    model: 'Model',
    modelHint: 'What the service calls it',
    thinking: 'How much it thinks before it writes',
    efforts: { default: 'Auto', none: 'None', low: 'Little', medium: 'Some', high: 'Much' },
    thinkingHint: 'Less is faster, more makes fewer mistakes. If the test fails, go back to Auto.',
    search: {
      ready: 'It can search the web. Searches are billed separately.',
      missing: 'To search the web as well, it needs the key of a search service. See SEARCH_API_KEY in .env.example.',
    },
    keptHere: 'The key stays on the computer this runs on. It is never sent back to a page.',
    saveAnyway: 'Save it anyway',
    connecting: 'Connecting …',
    save: 'Test and save',
    saved: 'Saved',
    connected: (model, seconds) => `Connected to ${model}, first word after ${seconds} s`,
    canSearch: '. It can search the web',
    cannotSearch: (reason) => `. Web search does not work yet: ${reason}`,
  },
  'zh-CN': {
    title: '配置大模型',
    using: (model) => `正在使用 ${model}`,
    elsewhere: [
      '这是在线演示页，随便说的话由你的 Claude 账号回答，不能换成别的模型。',
      '要用别的模型，在你的电脑上运行下载的版本，再从这个入口填地址和密钥。',
    ],
    offline: '连不上服务，看看它是不是还在运行',
    failed: (status) => `没有成功（${status}）`,
    reading: '正在读取…',
    protocol: '服务使用的协议',
    protocolHint: '大多数服务都支持 OpenAI 协议，不确定就选它。',
    address: '服务地址',
    addressHint: { openai: '填 /chat/completions 前面的部分', anthropic: '填 /v1/messages 前面的部分' },
    key: '密钥',
    keyFromEnv: (end) => `正在用环境变量里的${end && `，末四位 ${end}`}。不改就留空`,
    keySaved: (end) => `已保存${end && `，末四位 ${end}`}。不改就留空`,
    noKey: '服务不要密钥就留空',
    dropKey: '删除保存的密钥',
    model: '模型',
    modelHint: '服务里的模型名称',
    thinking: '动笔前思考多少',
    efforts: { default: '默认', none: '不思考', low: '少', medium: '中', high: '多' },
    thinkingHint: '想得少，画面出来快；想得多，不容易出错。测试不通过，就改回默认。',
    search: {
      ready: '可以联网搜索，按次另外计费。',
      missing: '要联网搜索，还需要搜索服务的密钥，见 .env.example 里的 SEARCH_API_KEY。',
    },
    keptHere: '密钥存在运行它的这台电脑上，不会再传回页面。',
    saveAnyway: '仍然保存',
    connecting: '正在连接…',
    save: '测试并保存',
    saved: '已保存',
    connected: (model, seconds) => `已连上 ${model}，${seconds} 秒出第一个字`,
    canSearch: '，可以联网搜索',
    cannotSearch: (reason) => `。联网搜索还不能用：${reason}`,
  },
}
