/**
 * Calls back when the colours of the page may have changed: the system went dark, or somebody
 * pressed a switch. For components that draw on a canvas; everything else follows by itself.
 */
export function onThemeChange(changed: () => void): () => void {
  const dark = matchMedia('(prefers-color-scheme: dark)')
  dark.addEventListener('change', changed)
  const watch = new MutationObserver(changed)
  watch.observe(document.documentElement, { attributeFilter: ['class', 'data-theme', 'data-astryx-theme'] })
  return () => {
    dark.removeEventListener('change', changed)
    watch.disconnect()
  }
}
