import '@astryxdesign/core/reset.css'
import '@astryxdesign/core/astryx.css'
import '@fontsource/ibm-plex-mono/latin-400.css'
import '@fontsource/ibm-plex-mono/latin-600.css'
import '@fontsource/ibm-plex-sans/latin-400.css'
import '@fontsource/ibm-plex-sans/latin-600.css'
import '@openagentui/react/style.css'
import '../../../examples/city/src/common/common.css'
import './screen.css'
import { Theme } from '@astryxdesign/core/theme'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { type Kept, resume } from '../../../examples/city/src/common/keep.ts'
import { InLanguage } from '../../../examples/city/src/common/language.tsx'
import { SCREEN } from '../city/kind.ts'
import { PARTS } from '../city/scenes.tsx'
import { App } from './App.tsx'
import { screenTheme } from './theme.ts'

/** Everything about the city comes in here. */
const subject = { kind: SCREEN, parts: PARTS }

resume((kept) => {
  const nothing: Kept = {}
  createRoot(document.getElementById('app')!).render(
    <StrictMode>
      <Theme theme={screenTheme} mode="dark">
        <InLanguage first={kept.language}>
          {(language, change) => (
            // What was kept belongs to the language it was kept in.
            <App
              subject={subject}
              language={language}
              onLanguage={change}
              kept={language === kept.language ? kept : nothing}
            />
          )}
        </InLanguage>
      </Theme>
    </StrictMode>,
  )
})
