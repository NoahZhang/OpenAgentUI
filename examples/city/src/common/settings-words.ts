import type { Language } from './language.tsx'

export interface SettingsWords {
  title: string
  using(model: string): string
  elsewhere: string[]
  offline: string
  failed(status: number): string
  reading: string
  who: string
  others: string
  address: string
  addressHint: string
  key: string
  keyFromEnv(end: string): string
  keySaved(end: string): string
  noKey: string
  getKey(service: string): string
  dropKey: string
  model: string
  modelHint: string
  usual: string
  notes: Record<string, string>
  thinking: string
  efforts: Record<string, string>
  thinkingHint: string
  search: { here: string; ready: string; missing: string }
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
      'To use DeepSeek or a model of your own, run the version for your computer and enter the key there.',
    ],
    offline: 'The server cannot be reached. Is it still running?',
    failed: (status) => `That did not work (${status})`,
    reading: 'One moment …',
    who: 'Whose model',
    others: 'Others',
    address: 'Address of the service',
    addressHint:
      'Any service that speaks the OpenAI format, such as Ollama and vLLM on your own computer. The part before /chat/completions.',
    key: 'Key',
    keyFromEnv: (end) => `Using the one from the environment${end && ` that ends in ${end}`}. Leave empty to keep it`,
    keySaved: (end) => `Saved${end && `, ends in ${end}`}. Leave empty to keep it`,
    noKey: 'Leave empty if the service needs none',
    getKey: (service) => `Get a key from ${service}`,
    dropKey: 'Delete the saved key',
    model: 'Model',
    modelHint: 'What the service calls it',
    usual: 'Common models',
    notes: {
      'deepseek-flash': 'fast',
      'deepseek-v4-pro': 'stronger, slower',
      'claude-sonnet-5-6': 'balanced',
      'claude-opus-5-6': 'stronger',
      'claude-haiku-5-5': 'fastest',
    },
    thinking: 'How much it thinks before it writes',
    efforts: { none: 'Not at all', low: 'Little', medium: 'Some', high: 'Much', max: 'Most' },
    thinkingHint: 'Less gets the first words on screen sooner. More makes fewer mistakes in difficult requests.',
    search: {
      here: 'Web search uses this key, too. DeepSeek charges for it separately, $0.75 per 1,000 searches.',
      ready: 'Web search uses the DeepSeek key that is already there.',
      missing: 'To search the web, save a DeepSeek key first, and then come back here.',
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
      '要用 DeepSeek 或自己部署的模型，在你的电脑上运行下载的版本，再从这个入口填密钥。',
    ],
    offline: '连不上服务，看看它是不是还在运行',
    failed: (status) => `没有成功（${status}）`,
    reading: '正在读取…',
    who: '用哪家的模型',
    others: '其他服务',
    address: '服务地址',
    addressHint: '兼容 OpenAI 格式的服务都可以，包括本机的 Ollama 和 vLLM。填 /chat/completions 前面的部分。',
    key: '密钥',
    keyFromEnv: (end) => `正在用环境变量里的${end && `，末四位 ${end}`}。不改就留空`,
    keySaved: (end) => `已保存${end && `，末四位 ${end}`}。不改就留空`,
    noKey: '服务不要密钥就留空',
    getKey: (service) => `去 ${service} 创建密钥`,
    dropKey: '删除保存的密钥',
    model: '模型',
    modelHint: '服务里的模型名称',
    usual: '常用的模型',
    notes: {
      'deepseek-flash': '快',
      'deepseek-v4-pro': '更强，慢一些',
      'claude-sonnet-5-6': '均衡',
      'claude-opus-5-6': '更强',
      'claude-haiku-5-5': '最快',
    },
    thinking: '动笔前思考多少',
    efforts: { none: '不思考', low: '少', medium: '中', high: '多', max: '最多' },
    thinkingHint: '想得越少，画面出来越快；想得越多，复杂的要求越不容易出错。',
    search: {
      here: '联网搜索也用这个密钥，由 DeepSeek 按次另外计费，每 1000 次 0.75 美元。',
      ready: '联网搜索用的是已经填好的 DeepSeek 密钥。',
      missing: '要联网搜索，先在 DeepSeek 一栏填好密钥并保存，再换回来。',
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
