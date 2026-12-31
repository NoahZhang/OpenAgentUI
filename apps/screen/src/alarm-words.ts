import type { Language } from '../../../examples/city/src/common/language.tsx'

export interface AlarmWords {
  /** How bad it is, for whoever cannot see the colour. */
  levels: Record<'warn' | 'bad', string>
  go: string
  close: string
  more(count: number): string
  /** A number beyond one of its limits. */
  out: Record<'below' | 'above', (value: string, limit: string) => string>
  /** Setting the limits of a number. */
  limits: {
    open(label: string): string
    now(label: string, value: string): string
    below: string
    above: string
    save: string
    none: string
    /** What the history calls it. A model gets to read the same where it cannot be done by hand. */
    done(label: string, below: string | undefined, above: string | undefined): string
  }
}

/** Between 80% and what comes after it in Chinese there is a space, and between 80 分钟 and that there is none. */
const apart = (value: string) => (/[!-~]$/.test(value) ? `${value} ` : value)

export const ALARM_WORDS: Record<Language, AlarmWords> = {
  en: {
    levels: { warn: 'Needs attention', bad: 'Something is wrong' },
    go: 'Show me',
    close: 'Got it',
    more: (n) => `and ${n} more`,
    out: {
      below: (value, limit) => `${value}, below ${limit}`,
      above: (value, limit) => `${value}, above ${limit}`,
    },
    limits: {
      open: (label) => `Set an alarm for ${label}`,
      now: (label, value) => `${label}, ${value} now`,
      below: 'Tell me below',
      above: 'Tell me above',
      save: 'Set',
      none: 'No alarm',
      done: (label, below, above) =>
        below || above
          ? `Tell me when ${label} is ${[below && `below ${below}`, above && `above ${above}`].filter(Boolean).join(' or ')}`
          : `No alarm for ${label} any more`,
    },
  },
  'zh-CN': {
    levels: { warn: '需要留意', bad: '出问题了' },
    go: '去看看',
    close: '知道了',
    more: (n) => `还有 ${n} 条`,
    out: {
      below: (value, limit) => `${value}，低于 ${limit}`,
      above: (value, limit) => `${value}，高于 ${limit}`,
    },
    limits: {
      open: (label) => `给“${label}”设提醒`,
      now: (label, value) => `${label}，现在 ${value}`,
      below: '低于',
      above: '高于',
      save: '到时提醒',
      none: '不提醒',
      done: (label, below, above) =>
        below || above
          ? `“${label}”${[below && `低于 ${apart(below)}`, above && `高于 ${apart(above)}`].filter(Boolean).join('或')}时提醒`
          : `“${label}”不再提醒`,
    },
  },
}
