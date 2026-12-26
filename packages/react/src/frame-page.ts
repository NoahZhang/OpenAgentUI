/**
 * What a page the model wrote may do: run its own scripts and styles, and load libraries from one
 * place. No requests, no forms, no frames, no other addresses.
 */
const POLICY = [
  "default-src 'none'",
  "script-src 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval' blob: https://cdn.jsdelivr.net/npm/",
  "style-src 'unsafe-inline' https://cdn.jsdelivr.net/npm/",
  'font-src data: https://cdn.jsdelivr.net/npm/',
  'img-src data: blob:',
  'media-src data: blob:',
  'worker-src blob:',
  "connect-src 'none'",
  "frame-src 'none'",
  "form-action 'none'",
  "base-uri 'none'",
].join('; ')

/** A sandbox without allow-same-origin: the page has no origin, so it has no cookies and no storage, and reaches no other page. */
export const SANDBOX = 'allow-scripts allow-pointer-lock'
export const ALLOWED = 'fullscreen; autoplay; gamepad'

/** What the outer frame says when the page in it tried to go somewhere else. */
export const LEFT = 'openagentui: the page left'

const START = `<!DOCTYPE html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${POLICY}">`

/**
 * Runs before the page does. The policy knows nothing about WebRTC, so that way out is closed by
 * hand. Links within the page scroll, which not every browser does here, and others do nothing.
 */
const FIRST = `<script>
for (const name of ['RTCPeerConnection', 'webkitRTCPeerConnection', 'WebTransport'])
  try { Object.defineProperty(window, name, { value: undefined }) } catch {}
addEventListener('click', (e) => {
  const to = e.target.closest?.('a[href]')?.getAttribute('href')
  if (to === undefined || e.defaultPrevented) return
  e.preventDefault()
  if (to.startsWith('#')) (document.getElementById(to.slice(1)) ?? document.documentElement).scrollIntoView()
})
</script>`

/** Without a colour of its own the page would be white in a dark app. */
const withLook = (code: string) =>
  /<html|<body|<head/i.test(code) ? code : `<body style="margin:0;font:16px/1.5 system-ui,sans-serif">${code}</body>`

const escaped = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;')

/**
 * Makes such a page ready for a frame.
 *
 * It comes in a frame within a frame, because a page can always lead itself to another address,
 * and an address can take something along. Only a policy around the page prevents that. So the
 * outer frame holds nothing but the inner one and this policy, under which no frame goes anywhere.
 * The page inherits the policy, too, and cannot get rid of it.
 */
export function framePage(code: string, title: string): string {
  const page = `${START}${FIRST}${withLook(code)}`
  return `${START}<title>${escaped(title)}</title>
<style>html,body{margin:0;height:100%;overflow:hidden}iframe{display:block;width:100%;height:100%;border:0}</style>
<iframe title="${escaped(title)}" sandbox="${SANDBOX}" allow="${ALLOWED}" referrerpolicy="no-referrer" srcdoc="${escaped(page)}"></iframe>
<script>
let loaded = 0
document.querySelector('iframe').addEventListener('load', () => ++loaded > 1 && parent.postMessage('${LEFT}', '*'))
</script>`
}
