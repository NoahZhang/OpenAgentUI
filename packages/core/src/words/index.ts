import { nearest } from '../language.ts'
import { en } from './en.ts'
import { zhCN } from './zh-CN.ts'

/**
 * Everything this package says, in one language. To add a language, translate en.ts and add it
 * to WORDS below, or call addWords() in your own app.
 */
export interface Words {
  /** Said to the people who use the app. */
  talk: TalkWords
  /** Said to the model. */
  prompt: PromptWords
}

export interface TalkWords {
  closed: string
  failed: string
  truncated: string
  lost: string
  repairing(problems: number): string
  noLookup(reason: string): string
  tooMany(label: string, all: number, kept: number): string
  searching(query: string): string
  opening(title: string): string
}

export interface PromptWords {
  opening: { screen: string; chat: string }
  format: string
  drawing: string
  frames: string
  /** How to write a change to what is there. */
  changes: string
  rules: { screen: string[]; chat: string[] }
  /** A heading with a sentence below it. */
  sections: { rules: string; components: string; sources: string; actions: string; examples: string }
  row: string
  params: string
  unit: string
  example: string
  ask: string
  /** What goes between the tags: text, anything, or only the components in {names}. */
  inline: string
  flow: string
  only: string
  /** Where a component has to stand: in one of the components in {names}, at the top level, or either. */
  within: string
  top: string
  topOrWithin: string
  searching: string
  citing: string
  today: string
  state: string
  cited: string
  current: string
  request: string
  /** When a request about the interface on screen may also be about something else. */
  orNew: string
  problems: string
  pages: string
  fix: string
  drop: string
  tools: {
    search: string
    query: string
    open: string
    page: string
    notice: string
    nothing: string
    enough: string
    failed: string
    noPage: string
  }
}

export const WORDS: Record<string, Words> = { en, 'zh-CN': zhCN }

export const wordsIn = (language: string): Words => WORDS[nearest(Object.keys(WORDS), language)!]

/** Add a language, or say some things differently in one that is there. */
export function addWords(language: string, words: { talk?: Partial<TalkWords>; prompt?: Partial<PromptWords> }) {
  const base = wordsIn(language)
  WORDS[language] = { talk: { ...base.talk, ...words.talk }, prompt: { ...base.prompt, ...words.prompt } }
}
