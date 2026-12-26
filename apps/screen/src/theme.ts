import { defineTheme } from '@astryxdesign/core/theme'
import { neutralTheme } from '@astryxdesign/theme-neutral'

/** System fonts only: a screen in a machine room may have no way to reach a font server. */
const SANS = '"Microsoft YaHei UI", "Microsoft YaHei", "Noto Sans CJK SC", "Noto Sans SC", system-ui, sans-serif'

const same = (hex: string): [string, string] => [hex, hex]

/**
 * The screen is dark in every setting. Amber is for the operator (what you can press, what is
 * being said), blue is for data. The series colours are checked for colour-blind separation
 * and contrast on this surface.
 */
export const screenTheme = defineTheme({
  name: 'screen',
  extends: neutralTheme,
  typography: {
    body: { family: 'PingFang SC', fallbacks: SANS },
    heading: { family: 'PingFang SC', fallbacks: SANS },
    code: { family: 'IBM Plex Mono', fallbacks: `"PingFang SC", ${SANS}` },
  },
  radius: { base: 3, multiplier: 1 },
  tokens: {
    '--color-background-body': same('#080A0D'),
    '--color-background-surface': same('#161D25'), // fields
    '--color-background-card': same('#0F1318'),
    '--color-background-popover': same('#1A212A'),
    '--color-background-muted': same('#161C23'),
    '--color-text-primary': same('#EEF1F5'),
    '--color-text-secondary': same('#9AA5B4'),
    '--color-text-accent': same('#FFB020'),
    '--color-text-success': same('#4CC38A'),
    '--color-text-warning': same('#F2C14B'),
    '--color-text-error': same('#FF8A6B'),
    '--color-icon-accent': same('#FFB020'),
    '--color-accent': same('#FFB020'),
    '--color-accent-muted': same('rgba(255,176,32,0.16)'),
    '--color-on-accent': same('#080A0D'),
    '--color-success': same('#1D5B42'),
    '--color-on-success': same('#D6F5E6'),
    '--color-warning': same('#6B5312'),
    '--color-on-warning': same('#FFF0C2'),
    '--color-error': same('#7A3121'),
    '--color-on-error': same('#FFE2D9'),
    '--color-info': same('#1F4F80'),
    '--color-on-info': same('#DCEBFB'),
    '--color-border': same('#1E252E'),
    '--color-border-emphasized': same('#2F3945'),
    '--color-border-control': same('#3F4B59'),
    '--color-neutral': same('rgba(160,190,225,0.13)'),
    '--color-track': same('#28313C'),
    '--color-skeleton': same('#28313C'),
    '--color-data-categorical-blue': same('#338CED'),
    '--color-data-categorical-orange': same('#E76624'),
    '--color-data-categorical-teal': same('#00A888'),
    '--color-data-categorical-brown': same('#D28E05'),
    '--color-data-categorical-pink': same('#E24D8B'),
    '--color-data-categorical-green': same('#0AAC23'),
    '--color-data-categorical-purple': same('#9887EF'),
    '--color-data-categorical-red': same('#EB6263'),
    // Controls grow with the text on large screens. By default their height and padding are fixed pixels.
    '--size-element-sm': '1.75rem',
    '--size-element-md': '2rem',
    '--size-element-lg': '2.25rem',
    '--spacing-0-5': '0.125rem',
    '--spacing-1': '0.25rem',
    '--spacing-1-5': '0.375rem',
    '--spacing-2': '0.5rem',
    '--spacing-3': '0.75rem',
    '--spacing-4': '1rem',
    '--spacing-5': '1.25rem',
    '--spacing-6': '1.5rem',
  },
  components: {
    // For the same reason. The mark stands out above and below, to be seen on a full bar as well.
    'progress-bar-track': { base: { height: '0.45rem' } },
    'progress-bar-mark': { base: { width: '0.14rem', height: '0.85rem' } },
    // What is chosen stands out by being lighter than what is around it.
    'segmented-control-item': { selected: { backgroundColor: '#3D4A59' } },
    'switch-thumb': { base: { backgroundColor: '#C3CCD7' }, checked: { backgroundColor: 'var(--color-on-accent)' } },
  },
})
