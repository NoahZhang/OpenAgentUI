import { useEffect, useState } from 'react'

/** The screen that opens when an address names none. */
const USUAL = 'main'

const named = (address: string) => new URLSearchParams(address).get('screen') || USUAL

/**
 * Which screen this page shows, by its name in the address: /?screen=lobby. Another one is another address, but the
 * page stays, as loading it anew would end the full screen.
 */
export function useScreen(): { screen: string; empty: boolean; go: (name: string, empty?: boolean) => void } {
  const [now, setNow] = useState(() => ({ screen: named(location.search), empty: false }))
  useEffect(() => {
    const back = () => setNow({ screen: named(location.search), empty: false })
    addEventListener('popstate', back)
    return () => removeEventListener('popstate', back)
  }, [])
  return {
    ...now,
    go(name, empty = false) {
      history.pushState(null, '', addressOf(name))
      setNow({ screen: name, empty })
    },
  }
}

/** Everything else in the address stays: the language, and what it is about. */
export function addressOf(name: string): string {
  const at = new URL(location.href)
  if (name === USUAL) at.searchParams.delete('screen')
  else at.searchParams.set('screen', name)
  return at.href
}
