/**
 * Asks the model what people ask in the chat, and reports how it went. What is measured is in trials.ts.
 *
 *   npm run try-model                                      the list below
 *   npm run try-model -- --lang zh-CN                      in Chinese
 *   npm run try-model -- "Which industry shrinks most?"    your own; one conversation per sentence
 *   npm run try-model -- "How is the city doing?" "+Only the bad news"     a leading + continues the one before
 *
 * Every run calls the model, may search the web, and is billed to your key.
 */

import { join } from 'node:path'
import { CHAT } from '../shared/catalog.ts'
import { config } from './config.ts'
import { ONLINE, tryModel } from './trials.ts'

const asks = {
  en: [
    'What is the difference between GDP and GNP?', // no interface needed
    'Which of our companies grew fastest, and why might that be?',
    '+And which one worries you most?',
    'Explain how compound interest works, so that I can play with it',
    'What would happen to our GDP if Eastbay stopped growing?',
    'Make me a checklist for a visit to Whale Isle Foods',
    'Show me on the map where the projects are that are late',
  ],
  'zh-CN': [
    'GDP 和 GNP 有什么区别？',
    '我们哪家企业增长最快，可能是什么原因？',
    '+最让人担心的是哪家？',
    '复利是怎么回事，做个能自己调的让我试试',
    '如果东湾区不增长了，全市 GDP 会怎么样？',
    '帮我列一张去鲸屿海洋食品走访的清单',
    '在地图上看看，进度落后的项目都在哪里',
  ],
}

await tryModel({
  kinds: { chat: { kind: CHAT, asks, online: ONLINE } },
  config,
  folder: join(import.meta.dirname, '..'),
})
