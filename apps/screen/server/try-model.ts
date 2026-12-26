/**
 * Asks the model what people ask of a big screen, and reports how it went, including whether
 * everything stands in one of the four places. What is measured is in examples/city/server/trials.ts.
 *
 *   npm run try-model -w screen                                      the list below
 *   npm run try-model -w screen -- --lang zh-CN                      in Chinese
 *   npm run try-model -w screen -- "Which industry shrinks most?"    your own; one conversation per sentence
 *   npm run try-model -w screen -- "How is the city doing?" "+Only the bad news"     a leading + continues the one before
 *
 * Every run calls the model, may search the web, and is billed to your key.
 */
import { tryModel } from '../../../examples/city/server/trials.ts'
import { SCREEN } from '../city/kind.ts'
import { checkPlaces } from '../shared/places.ts'
import { folder, screenConfig } from './options.ts'

const asks = {
  en: [
    'How is the whole city doing?',
    '+Only the bad news, please',
    '+Add the projects and mark the late ones',
    'Which industry is shrinking most?',
    'Which district has the fastest industrial growth, and how did it get there?',
    '+Put Westcliff next to it',
    'Are the suppliers of Eastpoint Offshore at risk?',
    'Do we meet our goals for quality of life?',
    'If Tidesong Shipyard stopped working, who would feel it?',
    'A page where I can filter companies by industry and district',
    'What does a loan of 500,000 over 10 years cost per month? Let me change the rate',
    'Draw who supplies Eastpoint Offshore. When I click one, show whom it would drag along', // these two are for drawings
    'Why does the sea come over the wall in a storm? A picture where I can set the water level',
    'How is the air today?', // there is no such data: it should search, or say so
  ],
  'zh-CN': [
    '看一下全市的整体情况',
    '+事件只看负向的',
    '+加上重点项目进度，落后的标出来',
    '各产业链哪个掉得最厉害',
    '哪个区的工业增速最快，最近几个季度怎么走的',
    '+把西岭区也放进来比',
    '东岬海工的供应商有没有风险',
    '民生指标完成得怎么样',
    '如果听涛船舶停产，会影响谁',
    '做一个能按产业链和区筛企业的页面',
    '算一下 500 万贷款分 10 年还，每月还多少，利率可以调',
    '画一张东岬海工的供应关系图，点一家能看到它牵连谁',
    '台风来的时候海堤为什么会漫水，画个能自己调水位的示意图',
    '今天空气质量怎么样',
  ],
}

await tryModel({ kind: SCREEN, asks, config: screenConfig, folder, check: checkPlaces })
