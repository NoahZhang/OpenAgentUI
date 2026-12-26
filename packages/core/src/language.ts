/** A text, or the same text in several languages: { en: 'Revenue', 'zh-CN': '营收' }. */
export type Text = string | Record<string, string>

export const DEFAULT_LANGUAGE = 'en'

/** The text in this language, or in the nearest one there is. */
export function inLanguage(text: Text, language: string): string {
  if (typeof text === 'string') return text
  const key = nearest(Object.keys(text), language)
  return key === undefined ? '' : text[key]
}

/** "zh" and "zh-TW" can read zh-CN. Everyone else gets English. */
export function nearest(languages: string[], wanted: string): string | undefined {
  const base = (code: string) => code.toLowerCase().split('-')[0]
  return (
    languages.find((l) => l.toLowerCase() === wanted.toLowerCase()) ??
    languages.find((l) => base(l) === base(wanted)) ??
    languages.find((l) => base(l) === DEFAULT_LANGUAGE) ??
    languages[0]
  )
}
