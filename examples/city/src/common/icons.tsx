import type { ReactNode } from 'react'

const icon = (children: ReactNode) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" className="icon">
    {children}
  </svg>
)

/** Lines only, in the colour of the text around them. */
export const ICONS = {
  close: icon(<path d="M6 6l12 12M18 6L6 18" />),
  copy: icon(
    <>
      <rect x="9" y="9" width="11" height="11" rx="2" />
      <path d="M5 15V6a2 2 0 0 1 2-2h8" />
    </>,
  ),
  done: icon(<path d="M5 12.5l4.5 4.5L19 7.5" />),
  down: icon(<path d="M12 5v14M6 13l6 6 6-6" />),
  full: icon(<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />),
  edit: icon(<path d="M4 20h4L19 9l-4-4L4 16zM13 7l4 4" />),
  code: icon(<path d="M8 7l-5 5 5 5M16 7l5 5-5 5" />),
  globe: icon(
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3c3 3 3.8 6 3.8 9s-.8 6-3.8 9c-3-3-3.8-6-3.8-9s.8-6 3.8-9" />
    </>,
  ),
  list: icon(<path d="M4 6h16M4 12h16M4 18h10" />),
  mic: icon(
    <>
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
    </>,
  ),
  new: icon(<path d="M12 5v14M5 12h14" />),
  retry: icon(<path d="M20 11a8 8 0 1 0-2.3 6.3M20 5v6h-6" />),
  send: icon(<path d="M12 19V5M6 11l6-6 6 6" />),
  settings: icon(<path d="M4 7h9M17 7h3M4 17h3M11 17h9M15 4.5v5M9 14.5v5" />),
  stop: icon(<rect x="7" y="7" width="10" height="10" rx="1.5" fill="currentColor" />),
  trash: icon(<path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13" />),
  unfold: icon(<path d="M6 9.5l6 6 6-6" />),
  undo: icon(<path d="M8.5 5L4 9.5 8.5 14M4 9.5h10.5a5.25 5.25 0 0 1 0 10.5H9" />),
}
