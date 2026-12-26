import '@astryxdesign/core/reset.css'
import '@astryxdesign/core/astryx.css'
import '@fontsource/ibm-plex-mono/latin-400.css'
import '@fontsource/ibm-plex-sans/latin-400.css'
import '@fontsource/ibm-plex-sans/latin-600.css'
import '@openagentui/react/style.css'
import '../common/common.css'
import './chat.css'
import { Theme } from '@astryxdesign/core/theme'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { type Kept, resume } from '../common/keep.ts'
import { InLanguage } from '../common/language.tsx'
import { App } from './App.tsx'
import { chatTheme } from './theme.ts'

resume((kept) => {
  const nothing: Kept = {}
  createRoot(document.getElementById('app')!).render(
    <StrictMode>
      <Theme theme={chatTheme}>
        <InLanguage first={kept.language}>
          {(language, change) => (
            // What was kept belongs to the language it was kept in.
            <App language={language} onLanguage={change} kept={language === kept.language ? kept : nothing} />
          )}
        </InLanguage>
      </Theme>
    </StrictMode>,
  )
})
