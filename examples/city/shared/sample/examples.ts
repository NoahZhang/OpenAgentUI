import { nearest } from '@openagentui/core'
import { chatExamples as chatEn } from './chat.en.ts'
import { chatExamples as chatZh } from './chat.zh-CN.ts'

/**
 * Finished answers. They do three jobs: worked examples in the prompt (`teach`), a demo that
 * runs without a model, and test cases that must compile and draw without a single problem.
 */
export interface Example {
  id: string
  ask: string
  answer: string
  /** This answer changes the document of another example. */
  base?: string
  teach?: boolean
}

const CHAT: Record<string, Example[]> = { en: chatEn, 'zh-CN': chatZh }

export const chatExamples = (language: string): Example[] => CHAT[nearest(Object.keys(CHAT), language)!]
