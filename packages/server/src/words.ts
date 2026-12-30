import { nearest } from '@openagentui/core'

/** What people get to read when a service does not answer. */
export interface ServiceWords {
  refused: string
  key: string
  balance: string
  request: string
  busy: string
  offline: string
  tools: string
  search: { key: string; balance: string; request: string; busy: string; offline: string; closed: string }
  pictures: { busy: string; offline: string }
}

const WORDS: Record<string, ServiceWords> = {
  en: {
    refused: 'This request was not answered. Try it in other words.',
    key: 'The model service does not accept the key. Please check the settings.',
    balance: 'The account at the model service has no credit left.',
    request: 'The model service does not accept this request. Please check its address and the model name.',
    busy: 'The model is very busy right now. Try again in a moment.',
    offline: 'The model service cannot be reached. Please check its address and the network of the server.',
    tools: 'This model cannot use tools, so it cannot search the web. Turn searching off, or choose another model.',
    search: {
      key: 'The search service does not accept the key.',
      balance: 'The account at the search service has no credit left.',
      request: 'The search service does not accept this request.',
      busy: 'The search service is very busy right now. Try again in a moment.',
      offline: 'The search service cannot be reached. Please check the network of the server.',
      closed: 'This page cannot be opened.',
    },
    pictures: {
      busy: 'The picture search is very busy right now.',
      offline: 'The picture search cannot be reached.',
    },
  },
  'zh-CN': {
    refused: '这个要求没有得到回答，换一种说法试试。',
    key: '模型服务不接受这个密钥，请检查配置。',
    balance: '模型服务的账户余额不够，充值后再试。',
    request: '模型服务不接受这个请求，请检查地址和模型名称。',
    busy: '模型现在很忙，过一会儿再试。',
    offline: '连不上模型服务，请检查地址和服务器的网络。',
    tools: '这个模型不会用工具，所以不能上网搜索。关掉搜索再试，或者换一个模型。',
    search: {
      key: '搜索服务不接受这个密钥。',
      balance: '搜索服务的账户余额不够，充值后再试。',
      request: '搜索服务不接受这个请求。',
      busy: '搜索服务现在很忙，过一会儿再试。',
      offline: '连不上搜索服务，请检查服务器的网络。',
      closed: '这个网页打不开。',
    },
    pictures: {
      busy: '图片搜索现在很忙。',
      offline: '连不上图片搜索服务。',
    },
  },
}

export const serviceWords = (language = 'en'): ServiceWords => WORDS[nearest(Object.keys(WORDS), language)!]

/** Add a language, or say some things differently in one that is there. */
export function addServiceWords(language: string, words: Partial<ServiceWords>) {
  WORDS[language] = { ...serviceWords(language), ...words }
}
