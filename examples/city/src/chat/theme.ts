import { defineTheme } from '@astryxdesign/core/theme'
import { neutralTheme } from '@astryxdesign/theme-neutral'

/** System fonts for Chinese. A page should not wait for megabytes of them. */
const SANS =
  '"PingFang SC", "Microsoft YaHei UI", "Microsoft YaHei", "Noto Sans CJK SC", "Noto Sans SC", system-ui, sans-serif'

/** The same city as on the big screen, at a desk: light by day, dark where the system is. One blue for what can be pressed. */
export const chatTheme = defineTheme({
  name: 'city-chat',
  extends: neutralTheme,
  typography: {
    body: { family: 'PingFang SC', fallbacks: SANS },
    heading: { family: 'PingFang SC', fallbacks: SANS },
    code: { family: 'IBM Plex Mono', fallbacks: SANS },
  },
  radius: { base: 4, multiplier: 1 },
  tokens: {
    '--color-background-body': ['#FFFFFF', '#0C1015'],
    // What stands out from the page: fields, the knob of a switch, the chosen one of several.
    '--color-background-surface': ['#FFFFFF', '#1A212A'],
    '--color-background-card': ['#F7F9FB', '#131920'],
    '--color-background-popover': ['#FFFFFF', '#1A212A'],
    '--color-background-muted': ['#EDF1F5', '#1C232C'],
    '--color-text-primary': ['#14181E', '#EEF1F5'],
    '--color-text-secondary': ['#56616F', '#9AA5B4'],
    '--color-text-accent': ['#1660AE', '#7DB8F5'],
    '--color-icon-accent': ['#1660AE', '#7DB8F5'],
    '--color-accent': ['#1B6AC0', '#5AA5F0'],
    '--color-accent-muted': ['rgba(27,106,192,0.12)', 'rgba(90,165,240,0.18)'],
    '--color-on-accent': ['#FFFFFF', '#07121F'],
    '--color-border': ['#E2E7ED', '#1E252E'],
    '--color-border-emphasized': ['#CBD3DC', '#2F3945'],
    '--color-border-control': ['#CBD3DC', '#38434F'],
    '--color-track': ['#DDE3EA', '#28313C'],
    '--color-neutral': ['rgba(24,52,84,0.07)', 'rgba(160,190,225,0.13)'],
    '--color-skeleton': ['#E3E8EE', '#28313C'],
    // Behind notes and what is good or bad: enough to be seen, and not louder than the words on it.
    '--color-info-muted': ['#E4EEFA', 'rgba(90,165,240,0.16)'],
    '--color-success-muted': ['#E1F2E8', 'rgba(76,195,138,0.16)'],
    '--color-warning-muted': ['#FBF0D3', 'rgba(242,193,75,0.16)'],
    '--color-error-muted': ['#FBE7E2', 'rgba(255,138,107,0.16)'],
  },
  components: {
    // What is chosen stands out by being lighter than what is around it, by night as well.
    'segmented-control-item': { selected: { backgroundColor: 'light-dark(#FFFFFF, #3D4A59)' } },
    'switch-thumb': { base: { backgroundColor: '#FFFFFF' } },
  },
})
