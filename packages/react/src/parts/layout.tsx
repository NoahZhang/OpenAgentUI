import { Collapsible } from '@astryxdesign/core/Collapsible'
import { Divider as AxDivider } from '@astryxdesign/core/Divider'
import { Tab as AxTab, TabList } from '@astryxdesign/core/TabList'
import type { UiStore } from '@openagentui/core'
import {
  Children,
  type CSSProperties,
  type KeyboardEvent,
  useCallback,
  useId,
  useState,
  useSyncExternalStore,
} from 'react'
import { type PartExtras, useSurface } from '../context.ts'
import { withFormulas } from './formula.tsx'
import { pagesIn, WebMark } from './origin.tsx'

/** How much room a component would like in a row. Unlisted ones take what they need. */
const BASIS: Record<string, string> = {
  Stat: '9rem',
  Meter: '12rem',
  Slider: '13rem',
  Select: '8.5rem',
  MultiSelect: '8.5rem',
  DateInput: '9.75rem',
  NumberInput: '8.5rem',
  TextInput: '8.5rem',
  Box: '13rem',
  Image: '13rem',
  Col: '17rem',
  Panel: '18rem',
  Chart: '18rem',
  Table: '18rem',
  List: '18rem',
  Callout: '18rem',
  svg: '18rem',
  p: '16rem',
}
/** These are as wide as what is in them. */
const COMPACT = new Set(['Text', 'Badge', 'Button', 'Toggle', 'Checkbox', 'Segmented', 'Divider'])
/** These grow to one width, whatever is in them, so that they line up from row to row. */
const FIELDS = new Set(['Select', 'MultiSelect', 'DateInput', 'NumberInput', 'TextInput'])
/** About how wide a text is on one line, in em. With a field or a badge in it, it is as good as a long one. */
function widthOf(store: UiStore, id: string): number {
  const { type = '', text = '', kids = [] } = store.get(id) ?? {}
  if (/^[A-Z]/.test(type) && type !== 'Fragment') return 16
  const within = kids.reduce((n, kid) => n + widthOf(store, kid), 0)
  return [...text].reduce((n, c) => n + (c > '\u2e7f' ? 1.05 : 0.6), within)
}

export function Row({ cols, children, $kids = [] }: { cols?: string } & PartExtras) {
  const surface = useSurface()
  const weights =
    cols
      ?.split(/[:\s,]+/)
      .map(Number)
      .filter((n) => n > 0) ?? []
  // The space between two expressions is no column.
  const blank = (id: string) => surface.store.get(id)?.text?.trim() === ''
  const ids = $kids.filter((id) => !blank(id))
  const kinds = ids.map((id) => surface.store.get(id)?.type ?? '')
  const cells = Children.toArray(children).filter((_, i) => !$kids[i] || !blank($kids[i]))
  const isField = kinds.map((kind) => FIELDS.has(kind) && !weights.length)
  const read = () => ids.map((id, i) => (kinds[i] === 'p' ? Math.ceil(widthOf(surface.store, id)) : '')).join()
  const widths = useSyncExternalStore(
    useCallback((changed: () => void) => surface.store.watch(changed), [surface]),
    read,
    read,
  ).split(',')
  // A paragraph needs a column, a few words only their own width. Among buttons they get no more than that.
  // Beside anything else they share the rest, or a slider would move with every digit.
  const among = !weights.length && kinds.some((k) => COMPACT.has(k)) && kinds.every((k) => k === 'p' || COMPACT.has(k))
  const least = kinds.map((kind, i) => {
    if (kind === 'p' && Number(widths[i]) < 16) return among ? undefined : `${widths[i]}em`
    return BASIS[kind] ?? (/^[A-Z]/.test(kind) && !COMPACT.has(kind) ? '18rem' : undefined)
  })
  const n = cells.length
  const alike = weights.length === 0 && n > 3 && least[0] !== undefined && least.every((l) => l === least[0])
  // Four that do not fit beside each other look better as two and two than as three and one.
  const basis = alike
    ? `clamp(0px, (${n} * ${least[0]} + ${n - 1} * var(--oaui-gap) - 100%) * 999, 100% / ${Math.ceil(n / 2) + 0.5})`
    : '0px'
  return (
    <div className="oaui-row" data-many={n > 3 || undefined}>
      {cells.map((child, i) => (
        // Widths follow `cols` exactly; a column that would get narrower than it can bear moves to the next line.
        <div
          key={(child as { key?: string }).key ?? i}
          className={isField[i] ? 'oaui-cell oaui-cell-field' : 'oaui-cell'}
          style={
            {
              flex: isField[i] ? undefined : `${weights[i] ?? (least[i] ? 1 : 0)} 1 ${least[i] ? basis : 'auto'}`,
              '--oaui-least': least[i] ?? '0rem',
            } as CSSProperties
          }>
          {child}
        </div>
      ))}
    </div>
  )
}

export const Col = ({ children }: PartExtras) => <div className="oaui-col">{children}</div>

const LEAST = { sm: '9rem', md: '15rem', lg: '22rem' } as const
/** Cells of the same width, as many beside each other as there is room for. */
export const Grid = ({ cols, min = 'md', children }: { cols?: number; min?: keyof typeof LEAST } & PartExtras) => (
  <div className="oaui-grid" style={{ '--oaui-cols': cols || undefined, '--oaui-least': LEAST[min] } as CSSProperties}>
    {children}
  </div>
)

export function Panel({ title, note, children, $meta }: { title?: string; note?: string } & PartExtras) {
  const pages = pagesIn($meta?.title, $meta?.note)
  return (
    <section className="oaui-panel">
      {title || note ? (
        <header className="oaui-panel-head">
          {title ? (
            <h3>
              {withFormulas(title)}
              <WebMark pages={pages} />
            </h3>
          ) : null}
          {note ? <span>{note}</span> : null}
        </header>
      ) : null}
      <div className="oaui-panel-body">{children}</div>
    </section>
  )
}

export interface BoxProps extends PartExtras {
  tone?: 'neutral' | 'accent' | 'good' | 'warn' | 'bad' | 'none'
  dir?: 'col' | 'row'
  gap?: 'none' | 'sm' | 'md' | 'lg'
  pad?: 'none' | 'sm' | 'md' | 'lg'
  align?: 'start' | 'center' | 'end' | 'stretch'
  justify?: 'start' | 'center' | 'end' | 'between'
  border?: boolean
  grow?: number
  onClick?: () => void
}
const FLEX = { start: 'flex-start', center: 'center', end: 'flex-end', stretch: 'stretch', between: 'space-between' }

/** The basic building block: a plain area whose content is arranged one way or the other. */
export function Box({ tone = 'neutral', dir, gap, pad, align, justify, border, grow, onClick, children }: BoxProps) {
  const press = onClick && {
    role: 'button',
    tabIndex: 0,
    onClick: () => onClick(),
    onKeyDown: (e: KeyboardEvent) => {
      if (e.target !== e.currentTarget || (e.key !== 'Enter' && e.key !== ' ')) return
      e.preventDefault()
      onClick()
    },
  }
  return (
    <div
      className="oaui-box"
      data-tone={tone}
      data-dir={dir}
      data-gap={gap}
      data-pad={pad ?? (tone === 'none' && !border && !onClick ? 'none' : undefined)}
      data-border={border || undefined}
      style={{ alignItems: align && FLEX[align], justifyContent: justify && FLEX[justify], flexGrow: grow }}
      {...press}>
      {children}
    </div>
  )
}

/**
 * The titles of the tabs come from the <Tab> elements inside, as they arrive. Whatever else is in
 * there should not be, but people get to see it: it stands below.
 */
export function Tabs({ $kids = [], children }: PartExtras) {
  const { store } = useSurface()
  const id = useId()
  const [picked, pick] = useState(0)
  const read = () =>
    JSON.stringify(
      $kids.flatMap((k, i) => (store.get(k)?.type === 'Tab' ? [[i, store.get(k)!.props.title ?? '']] : [])),
    )
  const tabs: [at: number, title: string][] = JSON.parse(
    useSyncExternalStore(
      useCallback((changed: () => void) => store.watch(changed), [store]),
      read,
      read,
    ),
  )
  const now = Math.min(picked, tabs.length - 1)
  const all = Children.toArray(children)
  const others = all.filter((_, i) => !tabs.some(([at]) => at === i))
  return (
    <div className="oaui-tabs">
      {tabs.length ? (
        <>
          <TabList role="tablist" hasDivider value={String(now)} onChange={(v) => pick(Number(v))}>
            {tabs.map(([, title], i) => (
              <AxTab key={i} value={String(i)} label={String(title)} panelId={`${id}-${i}`} />
            ))}
          </TabList>
          <div role="tabpanel" id={`${id}-${now}`} className="oaui-col">
            {all[tabs[now][0]]}
          </div>
        </>
      ) : null}
      {others.length ? <div className="oaui-col">{others}</div> : null}
    </div>
  )
}
export const Tab = ({ children }: PartExtras) => <>{children}</>

/** What is not needed at first. It is only drawn while it is open, as a chart needs to know how much room it has. */
export function Details({ title, open = false, children }: { title: string; open?: boolean } & PartExtras) {
  const [opened, setOpened] = useState(open)
  return (
    <Collapsible
      className="oaui-details"
      trigger={withFormulas(title)}
      chevronPosition="start"
      isOpen={opened}
      onOpenChange={setOpened}>
      {opened ? <div className="oaui-col oaui-details-body">{children}</div> : null}
    </Collapsible>
  )
}

export const Divider = () => <AxDivider />
