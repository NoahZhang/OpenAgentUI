import {
  InternationalizationProvider,
  type InternationalizationProviderProps,
  useLocale,
} from '@astryxdesign/core/i18n'
import { DEFAULT_LANGUAGE, nearest } from '@openagentui/core'
import { type ReactNode, useEffect, useState } from 'react'

type Messages = NonNullable<InternationalizationProviderProps['messages']>

/** What controls say by themselves, such as the names of buttons for screen readers. English is always there. */
const SAYINGS: Record<string, () => Promise<{ default: Messages[string] }>> = {
  'zh-CN': () => import('@astryxdesign/core/locales/zh-CN.generated.js'),
}

/**
 * Calendars and other controls speak the language of the interface, also when the app has not said
 * which one that is. An app that has, with a provider of its own, may say things in its own words.
 */
export function InLanguage({ language, children }: { language: string; children: ReactNode }) {
  const around = useLocale()
  const settled = main(around) === main(language)
  const [messages, setMessages] = useState<Messages>()
  useEffect(() => {
    const known = nearest([DEFAULT_LANGUAGE, ...Object.keys(SAYINGS)], language)
    if (settled || !known || !SAYINGS[known]) return
    let gone = false
    SAYINGS[known]().then(
      (m) => gone || setMessages({ [language]: m.default }),
      () => {}, // then they stay English
    )
    return () => {
      gone = true
    }
  }, [settled, language])
  if (settled) return children
  return (
    <InternationalizationProvider locale={language} messages={messages}>
      {children}
    </InternationalizationProvider>
  )
}

const main = (language: string) => language.split('-')[0].toLowerCase()
