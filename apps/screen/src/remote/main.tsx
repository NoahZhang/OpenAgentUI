import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './remote.css'
import type { SubjectName } from '../../subjects.ts'
import { Remote, type Smalls } from './Remote.tsx'

/** What a phone shows of the scene. The city has none so far: its map alone is larger than all the rest of this page. */
const SMALLS = { flights: () => import('../../flights/Small.tsx') } satisfies Partial<
  Record<SubjectName, Smalls[string]>
>

createRoot(document.getElementById('app')!).render(
  <StrictMode>
    <Remote smalls={SMALLS} />
  </StrictMode>,
)
