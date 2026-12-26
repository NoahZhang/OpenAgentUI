import { defineTheme } from '@astryxdesign/core/theme'
import { neutralTheme } from '@astryxdesign/theme-neutral'

/** System fonts only: a screen in a machine room may have no way to reach a font server. */
const SANS = '"Microsoft YaHei UI", "Microsoft YaHei", "Noto Sans CJK SC", "Noto Sans SC", system-ui, sans-serif'

/**
 * Two rooms, and what a screen is about says which one it wants (`look` in its kind.ts). By day it
 * is white paper on a light ground, with purple for data and for what can be pressed. In the dark,
 * blue is for data, and amber for the operator: what can be pressed, and what is being said. The
 * series colours of both are checked for colour-blind separation, and for contrast on their panels.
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
  // [by day, in the dark]
  tokens: {
    '--color-background-body': ['#F4F6F8', '#080A0D'],
    '--color-background-surface': ['#FFFFFF', '#161D25'], // fields
    '--color-background-card': ['#FFFFFF', '#0F1318'],
    '--color-background-popover': ['#FFFFFF', '#1A212A'],
    '--color-background-muted': ['#F2F2F8', '#161C23'],
    '--color-text-primary': ['#14181E', '#EEF1F5'],
    '--color-text-secondary': ['#5C6070', '#9AA5B4'],
    '--color-text-accent': ['#5B3FD6', '#FFB020'],
    '--color-text-success': ['#0B7A4E', '#4CC38A'],
    '--color-text-warning': ['#8A5A00', '#F2C14B'],
    '--color-text-error': ['#C0341D', '#FF8A6B'],
    '--color-icon-accent': ['#5B3FD6', '#FFB020'],
    '--color-accent': ['#5B3FD6', '#FFB020'],
    '--color-accent-muted': ['rgba(91,63,214,0.1)', 'rgba(255,176,32,0.16)'],
    '--color-on-accent': ['#FFFFFF', '#080A0D'],
    '--color-success': ['#DDF3E8', '#1D5B42'],
    '--color-on-success': ['#0A6843', '#D6F5E6'],
    '--color-warning': ['#FFEFD9', '#6B5312'],
    '--color-on-warning': ['#8A4B08', '#FFF0C2'],
    '--color-error': ['#FCE4DE', '#7A3121'],
    '--color-on-error': ['#A52C17', '#FFE2D9'],
    '--color-info': ['#E6E9FB', '#1F4F80'],
    '--color-on-info': ['#36449E', '#DCEBFB'],
    '--color-border': ['#EBECF2', '#1E252E'],
    '--color-border-emphasized': ['#D6D8E2', '#2F3945'],
    '--color-border-control': ['#878CA0', '#3F4B59'],
    '--color-neutral': ['rgba(43,26,120,0.06)', 'rgba(160,190,225,0.13)'],
    '--color-track': ['#E6E3F1', '#28313C'],
    '--color-skeleton': ['#E9E8F1', '#28313C'],
    '--color-overlay': ['rgba(38,30,84,0.24)', 'rgba(0,0,0,0.8)'], // behind a dialog
    // The first one is for everything that has no series. By day that is purple, and blue comes later.
    '--color-data-categorical-blue': ['#5B3FD6', '#338CED'],
    '--color-data-categorical-orange': ['#E76624', '#E76624'],
    '--color-data-categorical-teal': ['#0E9384', '#00A888'],
    '--color-data-categorical-brown': ['#A87500', '#D28E05'],
    '--color-data-categorical-pink': ['#D6409F', '#E24D8B'],
    '--color-data-categorical-green': ['#2F8F3A', '#0AAC23'],
    '--color-data-categorical-purple': ['#2F7FD8', '#9887EF'],
    '--color-data-categorical-red': ['#C93F3F', '#EB6263'],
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
    'segmented-control-item': { selected: { backgroundColor: 'light-dark(#FFFFFF, #3D4A59)' } },
    'switch-thumb': {
      base: { backgroundColor: 'light-dark(#FFFFFF, #C3CCD7)' },
      checked: { backgroundColor: 'var(--color-on-accent)' },
    },
  },
})
