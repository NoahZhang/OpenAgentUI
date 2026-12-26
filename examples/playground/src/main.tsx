import '@astryxdesign/core/reset.css'
import '@astryxdesign/core/astryx.css'
import '@astryxdesign/theme-neutral/theme.css'
import '@openagentui/react/style.css'
import './playground.css'
import { InternationalizationProvider } from '@astryxdesign/core/i18n'
import zhCN from '@astryxdesign/core/locales/zh-CN.generated.js'
import { Theme } from '@astryxdesign/core/theme'
import { neutralTheme } from '@astryxdesign/theme-neutral/built'
import { StrictMode, useLayoutEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Playground } from './Playground.tsx'

interface Kept {
  source?: string
  language?: string
}
/** A page opened inside Claude is replaced when a newer version is saved. What was written should survive that. */
const hot = (
  globalThis as {
    claude?: {
      hot?: { data?: Kept; ready?: (start: (kept?: Kept) => void) => void; snapshot?: (state: () => Kept) => void }
    }
  }
).claude?.hot

/** ?lang=zh-CN, or what the browser prefers. */
const preferred = () => {
  const asked = new URLSearchParams(location.search).get('lang') ?? navigator.language
  return /^zh/i.test(asked) ? 'zh-CN' : 'en'
}

function App({ kept }: { kept: Kept }) {
  const [language, setLanguage] = useState(kept.language ?? preferred())
  useLayoutEffect(() => {
    document.documentElement.lang = language
  }, [language])
  return (
    <InternationalizationProvider locale={language} messages={{ 'zh-CN': zhCN }}>
      <Playground
        key={language}
        language={language}
        onLanguage={(next) => {
          kept = {}
          setLanguage(next)
        }}
        first={kept.language === language || kept.language === undefined ? kept.source : undefined}
        keep={(state) => hot?.snapshot?.(() => ({ ...state(), language }))}
      />
    </InternationalizationProvider>
  )
}

const start = (kept: Kept = {}) =>
  createRoot(document.getElementById('app')!).render(
    <StrictMode>
      <Theme theme={neutralTheme}>
        <App kept={kept} />
      </Theme>
    </StrictMode>,
  )
if (hot?.ready) hot.ready(start)
else start(hot?.data)
