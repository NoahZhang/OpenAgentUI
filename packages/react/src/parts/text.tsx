import { Badge as AxBadge } from '@astryxdesign/core/Badge'
import { Banner } from '@astryxdesign/core/Banner'
import type { PartExtras } from '../context.ts'
import { withFormulas } from './formula.tsx'
import { pagesIn, WebMark } from './origin.tsx'

export const Text = ({
  size = 'md',
  tone = 'normal',
  strong,
  children,
}: { size?: string; tone?: string; strong?: boolean } & PartExtras) => (
  <span className="oaui-text" data-size={size} data-tone={tone} data-strong={strong || undefined}>
    {children}
  </span>
)

/** The runtime only lets addresses from the data through. Whatever is in there, a link leads to a page. */
export const Link = ({ to, children }: { to?: string } & PartExtras) =>
  to && /^(https?:\/)?\//i.test(to) ? (
    <a href={to} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  ) : (
    children
  )

/** Tones as the base component calls them. */
export const BADGE = { neutral: 'neutral', accent: 'info', good: 'success', warn: 'warning', bad: 'error' } as const
export const Badge = ({ tone = 'neutral', children }: { tone?: keyof typeof BADGE } & PartExtras) => (
  <AxBadge label={children} variant={BADGE[tone]} />
)

const BANNER = { info: 'info', good: 'success', warn: 'warning', bad: 'error' } as const
export function Callout({
  title,
  tone = 'info',
  children,
  $meta,
}: { title?: string; tone?: keyof typeof BANNER } & PartExtras) {
  const said = title && (
    <>
      {withFormulas(title)}
      <WebMark pages={pagesIn($meta?.title)} />
    </>
  )
  return <Banner status={BANNER[tone]} title={said || children} description={said ? children : undefined} />
}
