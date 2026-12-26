import { InternationalizationProvider } from '@astryxdesign/core/i18n'
import zhCN from '@astryxdesign/core/locales/zh-CN.generated.js'
import { type ReactNode, useLayoutEffect, useState } from 'react'
import { habit } from './keep.ts'

/** Every language there is, by the name its speakers give it. */
export const LANGUAGES = { en: 'English', 'zh-CN': '中文' } as const
export type Language = keyof typeof LANGUAGES

/** From the address (?lang=zh-CN), as chosen before, or what the browser prefers. */
export function preferred(): Language {
  const asked = new URLSearchParams(location.search).get('lang') ?? habit('language') ?? navigator.language
  return /^zh/i.test(asked) ? 'zh-CN' : 'en'
}

/** Holds the language. When it changes, everything inside starts anew. */
export function InLanguage({
  first,
  children,
}: {
  first?: Language
  children: (language: Language, change: (language: Language) => void) => ReactNode
}) {
  const [language, setLanguage] = useState<Language>(first ?? preferred())
  useLayoutEffect(() => {
    document.documentElement.lang = language
  }, [language])
  const change = (next: Language) => {
    habit('language', next)
    // An address that names a language would win over the choice the next time.
    const here = new URL(location.href)
    if (here.searchParams.has('lang')) {
      here.searchParams.set('lang', next)
      history.replaceState(null, '', here)
    }
    setLanguage(next)
  }
  return (
    <InternationalizationProvider key={language} locale={language} messages={{ 'zh-CN': zhCN }}>
      {children(language, change)}
    </InternationalizationProvider>
  )
}
