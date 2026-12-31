import { Badge as AxBadge } from '@astryxdesign/core/Badge'
import { ProgressBar } from '@astryxdesign/core/ProgressBar'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { type CSSProperties, lazy, type ReactNode, Suspense, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { beyond, difference, newsAmong } from '../changes.ts'
import type { Worn } from '../chart-colors.ts'
import { colorsBetween, type Grid, gridOf, nameIn } from '../chart-grid.ts'
import type { Off } from '../chart-legend.ts'
import { anythingIn, howIn, withRoom } from '../chart-parts.ts'
import { digitsIn, type How } from '../chart-together.ts'
import { type PartExtras, useFormat, useSurface, useWords } from '../context.ts'
import { areYears, aroundNumber, isYear } from '../format.ts'
import { Fresh, useBefore } from '../news.tsx'
import { isMeasured, nextOrder, type Order, sorted } from '../order.ts'
import { useTitleLine } from '../title-line.ts'
import type { ChartProps } from './chart.tsx'
import { withFormulas } from './formula.tsx'
import type { GraphProps } from './graph.tsx'
import { OriginMark, pagesIn, Sourced, useField, WebMark } from './origin.tsx'
import { BADGE } from './text.tsx'

export function Stat({
  label,
  value,
  unit,
  digits,
  delta,
  deltaLabel,
  note,
  size = 'md',
  warnBelow,
  warnAbove,
  $beside,
  $pending,
  $error,
  $meta,
  $news,
}: {
  label: string
  value: number | string
  unit?: string
  digits?: number
  delta?: number
  deltaLabel?: string
  note?: string
  size?: string
  warnBelow?: number
  warnAbove?: number
  /** What the page around it wants to put next to the number, such as a button. Nothing a document can say. */
  $beside?: ReactNode
} & PartExtras) {
  const words = useWords()
  const format = useFormat()
  const waiting = $pending?.includes('value')
  const last = useBefore(value, $news, 10)
  const changed =
    typeof last?.value === 'number' && typeof value === 'number' ? difference(last.value, value, digits) : 0
  const out = beyond(value, { digits, below: warnBelow, above: warnAbove })
  const there = value !== undefined && value !== null
  // An arrow next to "0%" would say two things at once.
  const places = Number.isInteger(delta) ? 0 : Math.abs(delta ?? 0) < 0.1 ? undefined : 1
  const { before, after } = aroundNumber(unit)
  const close = before || /^[%‰°]/.test(after)
  const year = !digits && isYear(value, label, unit)
  return (
    <div className="oaui-stat" data-size={size} data-out={out}>
      <div className="oaui-stat-label">
        {label}
        <OriginMark meta={$meta?.value} also={$meta} />
        {out ? (
          <span className="oaui-limit">{words[out](format.unit(out === 'below' ? warnBelow : warnAbove, unit))}</span>
        ) : null}
        {changed ? (
          <span key={last!.at} className="oaui-change">
            <span className="oaui-num">
              <span aria-hidden="true">{changed > 0 ? '▲' : '▼'}</span> {format.number(Math.abs(changed), digits)}
            </span>
          </span>
        ) : null}
      </div>
      {waiting ? (
        <Skeleton width="70%" height="1.9rem" />
      ) : (
        <div className="oaui-stat-value" title={$error}>
          {there && before ? <span className="oaui-unit">{before}</span> : null}
          <Sourced meta={$meta?.value}>
            <span className="oaui-num">
              <Fresh
                text={typeof value === 'number' && !year ? format.number(value, digits) : String(value ?? '—')}
                news={$news}
              />
            </span>
          </Sourced>
          {there && after ? (
            <>
              {close ? null : ' '}
              <span className="oaui-unit">{after}</span>
            </>
          ) : null}
          {$beside}
        </div>
      )}
      {delta !== undefined && delta !== null ? (
        <div className="oaui-delta" data-dir={delta > 0 ? 'up' : delta < 0 ? 'down' : 'flat'}>
          <span aria-hidden="true">{delta > 0 ? '▲' : delta < 0 ? '▼' : '–'}</span>
          <span className="oaui-num">{format.number(Math.abs(delta), places)}%</span>
          {deltaLabel ? <span className="oaui-dim">{deltaLabel}</span> : null}
        </div>
      ) : null}
      {note ? <div className="oaui-dim oaui-small">{note}</div> : null}
    </div>
  )
}

const ChartBody = lazy(() => import('./chart.tsx'))

/** What the colours of a heat map say. The style sheet makes them the way `colorsOf` does. */
function Shades({ cells, alone, how }: Grid) {
  const words = useWords()
  const format = useFormat()
  const [low, high] = colorsBetween(cells.map((c) => c.shade))
  const both = low < 0 && high > 0
  const most = Math.max(-low, high)
  const say = (value: number) => format.compact(value, digitsIn({ value, how }))
  return (
    <span className="oaui-shades oaui-num" aria-hidden="true">
      {alone ? words.low : say(both ? -most : low)}
      <i data-side={both ? 'both' : low < 0 ? 'below' : undefined} />
      {alone ? words.high : say(both ? most : high)}
    </span>
  )
}

/** What is said above a chart: its title, its unit, and where the numbers come from. */
function Caption({ children }: { children: ReactNode }) {
  const box = useRef<HTMLElement>(null)
  useTitleLine(box)
  return <figcaption ref={box}>{children}</figcaption>
}

/** What becomes of the rows. With `low`, `drawn` is not what was asked for, see `withRoom`. */
interface Shown {
  drawn: Pick<ChartProps, 'type' | 'group'> & { low?: boolean }
  grid?: Grid
  how?: How
  some?: boolean
}

export function Chart({ type = 'column', ...rest }: ChartProps & PartExtras) {
  const { title, height = 'md', data, x, y, names, group, size, unit: written, $pending, $error, $meta } = rest
  const words = useWords()
  const field = useField($meta?.data)
  const waiting = $pending?.includes('data')
  // Whether there is anything to draw, as what, and what the caption has to say about it. The rest is up to the chart, which
  // comes later.
  const { drawn, grid, how, some } = useMemo((): Shown => {
    const asked = { type, data, x, y, group, size, unit: written }
    if (!data?.length || waiting) return { drawn: asked }
    const [nameOf, unitOf] = [nameIn({ names }, field), (key: string) => field(key)?.unit]
    const drawn = withRoom(asked, nameOf, unitOf)
    if (type !== 'heatmap') return { drawn, how: howIn(drawn, nameOf, unitOf), some: anythingIn(drawn) }
    const grid = gridOf(asked, nameOf, unitOf)
    return { drawn, grid, how: grid.how, some: grid.cells.length > 0 }
  }, [type, data, x, y, names, group, size, written, field, waiting])
  // While new rows are on their way, the page below does not jump.
  const rows = useRef(0)
  if (grid) rows.current = grid.rows.length
  // Nor does the legend forget what is switched off, or a name its colour. The drawing is gone meanwhile, so it cannot
  // remember that itself.
  const [off] = useState<Off>(() => ({ names: new Set() }))
  const [worn] = useState<Worn>(() => new Map())
  // A scatter has two units, and says them on its axes.
  const measure = grid ? grid.value : typeof y === 'string' ? y : undefined
  const unit = type === 'scatter' ? undefined : (written ?? (measure && field(measure)?.unit))
  const attention =
    $meta?.data?.origin === 'literal' ||
    ($meta?.data?.origin === 'estimate' && $meta.data.from?.length) ||
    pagesIn($meta?.data).length > 0
  return (
    <figure
      className="oaui-chart"
      data-height={height}
      style={type === 'heatmap' && rows.current ? ({ '--oaui-rows': rows.current } as CSSProperties) : undefined}>
      {title || unit || how || attention || grid?.cells.length ? (
        <Caption>
          {title ? <span>{withFormulas(title)}</span> : null}
          {unit || how ? (
            <span className="oaui-dim">
              {[unit && words.in(unit), how && words.together(how)].filter(Boolean).join(' · ')}
            </span>
          ) : null}
          {grid?.cells.length ? <Shades {...grid} /> : null}
          <OriginMark meta={$meta?.data} also={$meta} />
        </Caption>
      ) : null}
      <div className="oaui-chart-body">
        {$error ? (
          <div className="oaui-problem">{$error}</div>
        ) : waiting ? (
          <Skeleton height="100%" />
        ) : drawn.low && type === 'sankey' ? (
          <div className="oaui-problem">{words.flowsBelow}</div>
        ) : !some ? (
          <div className="oaui-problem">{words.noData}</div>
        ) : (
          <Suspense fallback={<Skeleton height="100%" />}>
            <ChartBody {...rest} type={drawn.type} group={drawn.group} off={off} worn={worn} />
            {drawn.low ? <div className="oaui-below">{words.asColumns}</div> : null}
          </Suspense>
        )}
      </div>
    </figure>
  )
}

const GraphBody = lazy(() => import('./graph.tsx'))

export function Graph(props: GraphProps & PartExtras) {
  const { title, nodes, links, $pending, $error, $meta } = props
  const words = useWords()
  const waiting = $pending?.includes('nodes') || $pending?.includes('links')
  const meta = $meta?.nodes ?? $meta?.links
  const [worn] = useState<Worn>(() => new Map())
  return (
    <figure className="oaui-chart oaui-graph" data-height={props.height ?? 'md'}>
      {title || meta?.origin === 'literal' || pagesIn(meta).length ? (
        <Caption>
          {title ? <span>{withFormulas(title)}</span> : null}
          <OriginMark meta={meta?.origin === 'literal' ? undefined : meta} also={$meta} />
        </Caption>
      ) : null}
      {$error ? (
        <div className="oaui-problem">{$error}</div>
      ) : waiting ? (
        <Skeleton height="12rem" />
      ) : !nodes?.length && !links?.length ? (
        <div className="oaui-problem">{words.noData}</div>
      ) : (
        <Suspense fallback={<Skeleton height="12rem" />}>
          <GraphBody {...props} worn={worn} />
        </Suspense>
      )}
    </figure>
  )
}

/** That many more entries at once. Thousands of them would keep people waiting. */
const MORE = 200

/**
 * How many entries of a list are shown: `limit` at first, and more when somebody presses the line
 * that says how many are left. On a fixed screen a list can get even less room than that. Then only
 * whole entries are shown, and pressing that line lets the list scroll.
 */
function useRoom<T extends HTMLElement>(limit: number, total: number) {
  const box = useRef<T>(null)
  const [{ fits, foot }, setFits] = useState({ fits: Infinity, foot: 0 })
  const [open, setOpen] = useState(false)
  const [extra, setExtra] = useState(0)
  const entries = Math.min(total, limit + extra)
  // biome-ignore lint/correctness/useExhaustiveDependencies: with other entries there are other rows to watch
  useLayoutEffect(() => {
    const el = box.current
    if (!el || open) return
    const rows = [...el.querySelectorAll<HTMLElement>('[data-entry]')]
    const measure = () => {
      const top = el.getBoundingClientRect().top
      const room = el.clientHeight
      const line = 1.6 * parseFloat(getComputedStyle(el).fontSize)
      const bottoms = rows.map((r) => r.getBoundingClientRect().bottom - top).filter((b) => b <= room - line)
      setFits(
        el.scrollHeight <= room + 2 ? { fits: Infinity, foot: 0 } : { fits: bottoms.length, foot: bottoms.at(-1) ?? 0 },
      )
    }
    const watch = new ResizeObserver(measure)
    for (const r of [el, ...rows]) watch.observe(r)
    return () => watch.disconnect()
  }, [entries, open])
  const shown = Math.min(fits, entries)
  const tight = Number.isFinite(fits) && !open
  const show = (n: number) => {
    setOpen(true)
    setExtra(extra + n)
    box.current?.focus({ preventScroll: true }) // the line that was pressed may be gone
  }
  // The line at the end keeps its place while it is hidden. Otherwise there would seem to be room for it.
  const more = (say: (n: number) => string) => (
    <>
      {total > entries ? (
        <button
          type="button"
          className="oaui-rest"
          style={tight ? { visibility: 'hidden' } : undefined}
          onClick={() => show(MORE)}>
          {say(total - entries)}
        </button>
      ) : null}
      {tight && total > shown ? (
        <button type="button" className="oaui-rest" data-over style={{ top: foot }} onClick={() => show(0)}>
          {say(total - shown)}
        </button>
      ) : null}
    </>
  )
  return {
    box,
    entries,
    more,
    hide: (i: number) => (i >= shown && !open ? ({ visibility: 'hidden' } as const) : undefined),
    scrolls: open || undefined,
  }
}

interface Column {
  key: string
  label?: string
  unit?: string
  digits?: number
}

export function Table({
  rows,
  columns,
  limit = 50,
  onPick,
  $pending,
  $error,
  $meta,
}: {
  rows: Record<string, unknown>[]
  columns?: (string | Column)[]
  limit?: number
  onPick?: (row: unknown) => void
} & PartExtras) {
  const words = useWords()
  const format = useFormat()
  const { language } = useSurface()
  const field = useField($meta?.rows)
  const list = Array.isArray(rows) ? rows : []
  const room = useRoom<HTMLDivElement>(limit, list.length)
  const [order, setOrder] = useState<Order>()
  if ($error) return <div className="oaui-problem">{$error}</div>
  if ($pending?.includes('rows')) return <Lines n={4} />
  if (list.length === 0) return <div className="oaui-problem">{words.empty}</div>
  const cols: Column[] = (
    columns?.length
      ? columns
      : Object.keys(list[0])
          .filter((k) => typeof list[0][k] !== 'object' && !/^id$/i.test(k))
          .slice(0, 7)
  ).map((c) => (typeof c === 'string' ? { key: c } : c))
  // Looks at every row, so once for each column and not for each cell.
  const all = (c: Column) => list.map((r) => r[c.key])
  const numeric = new Set(cols.filter((c) => isMeasured(all(c))).map((c) => c.key))
  const unitOf = (c: Column) => c.unit ?? field(c.key)?.unit
  const years = new Set(cols.filter((c) => !c.digits && areYears(all(c), unitOf(c))).map((c) => c.key))
  // Longer text may take several lines, but not become a column of single words.
  const longest = (key: string) => Math.max(0, ...list.map((r) => (typeof r[key] === 'string' ? breadth(r[key]) : 0)))
  const long = new Map(cols.map((c) => [c.key, longest(c.key)] as const).filter(([, n]) => n > 14))
  const by = cols.some((c) => c.key === order?.key) ? order : undefined
  return (
    <div className="oaui-scroll" ref={room.box} data-open={room.scrolls} tabIndex={-1}>
      <table className="oaui-table">
        <thead>
          <tr>
            {cols.map((c, k) => {
              const unit = unitOf(c)
              const title = (
                <>
                  {c.label ?? field(c.key)?.label ?? c.key}
                  {unit ? <span className="oaui-dim"> {unit}</span> : null}
                </>
              )
              return (
                <th
                  key={c.key}
                  data-num={numeric.has(c.key) || undefined}
                  aria-sort={by?.key !== c.key ? undefined : by.down ? 'descending' : 'ascending'}>
                  {list.length > 1 ? (
                    <button type="button" className="oaui-sort" onClick={() => setOrder(nextOrder(by, c.key, all(c)))}>
                      {title}
                    </button>
                  ) : (
                    title
                  )}
                  {k === 0 ? <OriginMark meta={$meta?.rows} /> : null}
                </th>
              )
            })}
          </tr>
        </thead>
        <tbody>
          {(by ? sorted(list, by, language) : list).slice(0, room.entries).map((r, i) => (
            <tr
              key={String(r.id ?? i)}
              data-entry
              style={room.hide(i)}
              data-pick={onPick ? true : undefined}
              onClick={onPick ? () => onPick(r) : undefined}>
              {cols.map((c, k) => {
                const cell =
                  typeof r[c.key] === 'number' ? (
                    <span className="oaui-num">
                      {years.has(c.key) ? String(r[c.key]) : format.number(r[c.key], c.digits)}
                    </span>
                  ) : numeric.has(c.key) ? (
                    <span className="oaui-num">{cellText(r[c.key], words.list)}</span>
                  ) : (
                    withFormulas(cellText(r[c.key], words.list))
                  )
                const text = long.get(c.key)
                return (
                  <td
                    key={c.key}
                    data-num={numeric.has(c.key) || undefined}
                    data-long={text ? true : undefined}
                    style={text ? { minWidth: `${Math.min(12, text * 0.3)}em` } : undefined}>
                    {onPick && k === 0 ? (
                      <button type="button" className="oaui-link">
                        {cell}
                      </button>
                    ) : (
                      cell
                    )}
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
      {room.more(words.moreRows)}
    </div>
  )
}

/** How wide a text is, in Latin letters. Chinese characters count twice. */
const breadth = (text: string) => text.length + (text.match(/[\u2e80-\u9fff\uac00-\ud7af\uff00-\uff60]/g)?.length ?? 0)

function cellText(v: unknown, join: (items: string[]) => string): string {
  if (v === null || v === undefined || v === '') return '—'
  if (Array.isArray(v)) return join(v.map((x) => cellText(x, join)))
  return typeof v === 'object' ? '…' : String(v)
}

interface Item {
  title: string
  note?: string
  tag?: string
  tone?: keyof typeof BADGE
  time?: string
  /** Web pages its words refer to. */
  $pages?: number[]
}

export function List({
  items,
  limit = 8,
  onPick,
  $pending,
  $error,
  $meta,
  $news,
}: { items: Item[]; limit?: number; onPick?: (item: Item) => void } & PartExtras) {
  const words = useWords()
  const news = useEntryNews(items, $news)
  const list = Array.isArray(items) ? items : []
  const room = useRoom<HTMLDivElement>(limit, list.length)
  if ($error) return <div className="oaui-problem">{$error}</div>
  if ($pending?.includes('items')) return <Lines n={3} />
  if (list.length === 0) return <div className="oaui-problem">{words.empty}</div>
  return (
    <div className="oaui-scroll" ref={room.box} data-open={room.scrolls} tabIndex={-1}>
      <ul className="oaui-items">
        {list.slice(0, room.entries).map((it, i) => {
          const body = (
            <>
              {it.time ? <span className="oaui-item-time oaui-num">{it.time}</span> : null}
              <span className="oaui-item-main">
                <span className="oaui-item-title">
                  {withFormulas(it.title)}
                  <WebMark pages={it.$pages ?? []} plain={Boolean(onPick)} />
                  {$meta?.items?.origin === 'literal' && /\d/.test(it.title + (it.note ?? '')) ? (
                    <OriginMark meta={$meta.items} />
                  ) : null}
                </span>
                {it.note ? <span className="oaui-item-note">{withFormulas(it.note)}</span> : null}
              </span>
              {it.tag ? <AxBadge label={it.tag} variant={BADGE[it.tone ?? 'neutral']} /> : null}
            </>
          )
          return (
            <li key={news.key(i)} data-entry data-news={news.of(i)} data-tone={it.tone} style={room.hide(i)}>
              {onPick ? (
                <button type="button" className="oaui-item" onClick={() => onPick(it)}>
                  {body}
                </button>
              ) : (
                <div className="oaui-item">{body}</div>
              )}
            </li>
          )
        })}
      </ul>
      {room.more(words.moreItems)}
    </div>
  )
}

/** Which entries news has brought or changed, for a while. A new one is drawn anew, so that it comes in. */
function useEntryNews(items: Item[], news: number | undefined) {
  const before = useBefore(items, news, 10)
  const found = useMemo(
    () => (before && Array.isArray(before.value) && Array.isArray(items) ? newsAmong(before.value, items) : undefined),
    [before, items],
  )
  return {
    of: (i: number) => found?.get(i),
    key: (i: number) => (found?.has(i) ? `${before!.at} ${i}` : i),
  }
}

interface Event extends Item {
  status?: 'done' | 'now' | 'todo' | 'failed'
}

/** What happened when, along a line. */
export function Timeline({ items, $pending, $error, $meta, $news }: { items: Event[] } & PartExtras) {
  const words = useWords()
  const news = useEntryNews(items, $news)
  const list = Array.isArray(items) ? items : []
  if ($error) return <div className="oaui-problem">{$error}</div>
  if ($pending?.includes('items')) return <Lines n={3} />
  if (list.length === 0) return <div className="oaui-problem">{words.empty}</div>
  return (
    <ol className="oaui-line">
      {list.map((it, i) => (
        <li key={news.key(i)} data-tone={it.tone} data-news={news.of(i)}>
          {it.time ? <span className="oaui-item-time oaui-num">{it.time}</span> : null}
          <span className="oaui-item-title">
            {withFormulas(it.title)}
            <WebMark pages={it.$pages ?? []} />
            {i === 0 && $meta?.items?.origin === 'literal' && /\d/.test(it.title + (it.note ?? '')) ? (
              <OriginMark meta={$meta.items} />
            ) : null}
          </span>
          {it.note ? <span className="oaui-item-note">{withFormulas(it.note)}</span> : null}
        </li>
      ))}
    </ol>
  )
}

/** The way to get something done, and how far it is. */
export function Steps({ items, dir = 'col', $pending, $error }: { items: Event[]; dir?: 'col' | 'row' } & PartExtras) {
  const words = useWords()
  const list = Array.isArray(items) ? items : []
  if ($error) return <div className="oaui-problem">{$error}</div>
  if ($pending?.includes('items')) return <Lines n={3} />
  return (
    <ol className="oaui-steps" data-dir={dir}>
      {list.map((it, i) => (
        <li
          key={i}
          data-status={it.status}
          aria-current={it.status === 'now' ? 'step' : undefined}
          aria-label={words.step(i + 1, it.title, it.status && words[it.status])}>
          <span className="oaui-step-mark" aria-hidden="true">
            {it.status === 'done' ? '✓' : it.status === 'failed' ? '!' : i + 1}
          </span>
          <span className="oaui-item-main">
            <span className="oaui-item-title">
              {withFormulas(it.title)}
              <WebMark pages={it.$pages ?? []} />
            </span>
            {it.note ? <span className="oaui-item-note">{withFormulas(it.note)}</span> : null}
          </span>
        </li>
      ))}
    </ol>
  )
}

const BAR = { accent: 'accent', good: 'success', warn: 'warning', bad: 'error' } as const
export function Meter({
  label,
  value,
  max = 100,
  unit = '%',
  target,
  tone = 'accent',
  $pending,
  $error,
  $meta,
  $news,
}: {
  label: string
  value: number
  max?: number
  unit?: string
  target?: number
  tone?: keyof typeof BAR
} & PartExtras) {
  const words = useWords()
  const format = useFormat()
  if ($pending?.includes('value')) return <Lines n={1} />
  return (
    <div className="oaui-meter" title={$error}>
      <div className="oaui-meter-head">
        <span>{label}</span>
        <OriginMark meta={$meta?.value} />
        <span className="oaui-num">
          <Fresh text={format.unit(value, unit)} news={$news} />
        </span>
      </div>
      <ProgressBar
        label={label}
        isLabelHidden
        value={value ?? 0}
        max={max}
        variant={BAR[tone]}
        marks={target !== undefined ? [{ value: target, label: words.target(format.unit(target, unit)) }] : undefined}
      />
    </div>
  )
}

const Lines = ({ n }: { n: number }) => (
  <div className="oaui-col">
    {Array.from({ length: n }, (_, i) => (
      <Skeleton key={i} height="1.2rem" width={`${100 - i * 9}%`} index={i} />
    ))}
  </div>
)
