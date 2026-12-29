import { type RefObject, useLayoutEffect } from 'react'

export type Area = Pick<DOMRect, 'left' | 'right' | 'top' | 'bottom'>

/** Whether a text reaches into an area beside its last line. The lines before that one may be as long as they like. */
export const reaches = (letters: Area[], area: Area) =>
  letters.some((l) => (l.top + l.bottom) / 2 > area.top && l.right > area.left && l.left < area.right)

const ALL = { childList: true, characterData: true, subtree: true }

/**
 * The words above a chart that opens a panel stand on the line of the panel's title, see `figcaption` in the style sheet. That
 * does not know how long the title is. Where there is no room beside it, the words get a line of their own.
 */
export function useTitleLine(words: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const el = words.current!
    const body = el.closest('.oaui-panel-body > .oaui-chart')?.parentElement
    const panel = body?.parentElement
    if (!panel) return
    const look = () => {
      // Only where they would like to stand, they are as wide as they need to be.
      el.removeAttribute('data-own-line')
      if (!getComputedStyle(el).getPropertyValue('--oaui-title-line')) return
      const letters = document.createRange()
      letters.selectNodeContents(panel.querySelector('.oaui-panel-head > h3')!)
      if (reaches([...letters.getClientRects()], el.getBoundingClientRect())) el.setAttribute('data-own-line', '')
    }
    // Not the size of the words themselves, which changes with the line they stand on.
    const sizes = new ResizeObserver(look)
    const watch = () => {
      sizes.disconnect()
      const head = panel.querySelector(':scope > .oaui-panel-head')
      if (head) {
        changes.observe(head, ALL)
        for (const part of [head, ...head.children]) sizes.observe(part)
      }
      look()
    }
    // In the last of several lines, a title gets longer without getting larger. And something may come before the chart.
    const changes = new MutationObserver(watch)
    changes.observe(el, ALL)
    for (const box of [panel, body]) changes.observe(box, { childList: true })
    // So does one whose font comes late.
    document.fonts.addEventListener('loadingdone', look)
    watch()
    return () => {
      sizes.disconnect()
      changes.disconnect()
      document.fonts.removeEventListener('loadingdone', look)
    }
  }, [words])
}
