import '@astryxdesign/core/reset.css'
import '@astryxdesign/core/astryx.css'
import '@fontsource/ibm-plex-mono/latin-400.css'
import '@fontsource/ibm-plex-mono/latin-600.css'
import '@fontsource/ibm-plex-sans/latin-400.css'
import '@fontsource/ibm-plex-sans/latin-600.css'
import '@openagentui/react/style.css'
import '../../../examples/city/src/common/common.css'
import './screen.css'
import './day.css'
import { Theme } from '@astryxdesign/core/theme'
import type { Parts } from '@openagentui/react'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { type Kept, resume } from '../../../examples/city/src/common/keep.ts'
import { InLanguage } from '../../../examples/city/src/common/language.tsx'
import { SUBJECTS, type SubjectName, subjectIn } from '../subjects.ts'
import { App, type ScreenProps } from './App.tsx'
import { useScreen } from './address.ts'
import { screenTheme } from './theme.ts'

/** What draws each of them. Only the one that is shown gets loaded, as a map alone is larger than all the rest. */
const PARTS: Record<SubjectName, () => Promise<{ PARTS: Parts }>> = {
  flights: () => import('../flights/scenes.tsx'),
  city: () => import('../city/scenes.tsx'),
}

const about = subjectIn(location.search)
const kind = SUBJECTS[about]
// The theme says the same as soon as something is drawn. Until then, a dark screen should not be a bright one.
document.documentElement.dataset.theme = kind.look

/** Another screen starts anew, in the same page. */
function Screens(props: Omit<ScreenProps, 'screen' | 'empty' | 'onScreen'>) {
  const { screen, empty, go } = useScreen()
  return <App key={screen} {...props} screen={screen} empty={empty} onScreen={go} />
}

void PARTS[about]().then(({ PARTS: parts }) =>
  resume((kept) => {
    const nothing: Kept = {}
    createRoot(document.getElementById('app')!).render(
      <StrictMode>
        <Theme theme={screenTheme} mode={kind.look}>
          <InLanguage first={kept.language}>
            {(language, change) => (
              // What was kept belongs to the language it was kept in, and to what it was about.
              <Screens
                about={about}
                kind={kind}
                parts={parts}
                language={language}
                onLanguage={change}
                kept={language === kept.language && about === kept.about ? kept : nothing}
              />
            )}
          </InLanguage>
        </Theme>
      </StrictMode>,
    )
  }),
)
