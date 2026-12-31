import { isHandlerRef, type PropMeta, ROOT, type UiNode } from '@openagentui/core'
import {
  Component,
  memo,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
} from 'react'
import { type Parts, SurfaceContext, useWords } from './context.ts'
import { isShape, Label, LabelMark, Shape, useInDrawing } from './drawing.tsx'
import { InLanguage } from './language.tsx'
import { Fresh } from './news.tsx'
import { Formula } from './parts/formula.tsx'
import { standardParts } from './parts/index.ts'
import { pagesIn, WebMark } from './parts/origin.tsx'
import type { Surface } from './surface.ts'

export interface LiveSurfaceProps {
  surface: Surface
  /** Components of your own, by the name registered in the catalog. They win over the standard ones. */
  parts?: Parts
  /** Stretch to the height of the parent, for a fixed screen. */
  fill?: boolean
  empty?: ReactNode
}

/** Draws a Surface. Every element subscribes for itself, so an update redraws only what it is about. */
export function LiveSurface({ surface, parts, fill, empty }: LiveSurfaceProps) {
  const view = useMemo(() => ({ surface, parts: { ...standardParts, ...parts } }), [surface, parts])
  const root = useNode(surface, ROOT)
  const box = useRef<HTMLDivElement>(null)
  // What moves with time stands still while it is out of sight.
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return
    const watch = new IntersectionObserver(([e]) => surface.seen(e.isIntersecting))
    watch.observe(box.current!)
    return () => watch.disconnect()
  }, [surface])
  return (
    <SurfaceContext.Provider value={view}>
      <div ref={box} className={fill ? 'oaui oaui-fill' : 'oaui'} lang={surface.language}>
        <InLanguage language={surface.language}>
          {root?.kids.length ? root.kids.map((id) => <Element key={id} id={id} />) : empty}
        </InLanguage>
      </div>
    </SurfaceContext.Provider>
  )
}

export function useNode(surface: Surface, id: string): UiNode | undefined {
  return useSyncExternalStore(
    useCallback((cb) => surface.store.subscribe(id, cb), [surface, id]),
    () => surface.store.get(id),
    () => surface.store.get(id),
  )
}

export const Element = memo(function Element({ id }: { id: string }) {
  const { surface, parts } = useContext(SurfaceContext)!
  const node = useNode(surface, id)
  const props = useMemo(() => (node ? wire(surface, node.props) : {}), [surface, node])
  const drawing = useInDrawing()
  const words = useWords()
  if (!node) return null
  const kids = node.kids.length ? node.kids.map((k) => <Element key={k} id={k} />) : undefined

  if (drawing) {
    if (node.type === '#text')
      return <Label text={node.text ?? ''} meta={(node.props.$meta as Record<string, PropMeta> | undefined)?.text} />
    if (node.type === 'cite')
      return <LabelMark n={node.props.n as number} wrong={node.props.wrong as boolean | undefined} />
    if (!isShape(node.type)) return <>{kids}</>
  }
  if (isShape(node.type) && !parts[node.type]) return <Shape node={node}>{kids}</Shape>
  if (node.type === '#text')
    return (
      <Words text={node.text ?? ''} meta={node.props.$meta as Record<string, PropMeta> | undefined} news={node.news} />
    )
  if (node.type === '#hole')
    return node.props.kind === 'pending' ? (
      <span className="oaui-wait" role="status" aria-label={words.loading} />
    ) : (
      <span className="oaui-dash" title={String(node.props.message ?? '')}>
        —
      </span>
    )
  if (node.type === 'math') return <MathNode source={node.kids[0]} block={node.props.block === true} />
  if (node.type in PROSE) return PROSE[node.type](node.props, kids)

  const Part = parts[node.type]
  if (!Part) return <>{kids}</>
  return (
    <Fence name={node.type} sorry={words.broken}>
      <Part {...props} $id={id} $kids={node.kids} $news={node.news}>
        {kids}
      </Part>
    </Fence>
  )
})

/** Handler references become functions, everything else passes through. */
function wire(surface: Surface, props: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const [name, value] of Object.entries(props)) out[name] = isHandlerRef(value) ? surface.handler(value.$h) : value
  return out
}

/** A formula is an element with its source as the only text in it. */
function MathNode({ source, block }: { source: string; block: boolean }) {
  const { surface } = useContext(SurfaceContext)!
  const { text = '', props } = useNode(surface, source) ?? {}
  return (
    <Words text={text} meta={props?.$meta as Record<string, PropMeta> | undefined}>
      <Formula tex={text} block={block} />
    </Words>
  )
}

/** `children` is what to show in place of the text itself. */
function Words({
  text,
  meta,
  news,
  children,
}: {
  text: string
  meta?: Record<string, PropMeta>
  news?: number
  children?: ReactNode
}) {
  const words = useWords()
  const m = meta?.text
  const pages = pagesIn(m)
  const shown = children ?? <Fresh text={text} news={news} />
  const short = !children && text.length <= 14
  // A short value becomes the link itself. After anything longer comes the name of the site.
  if (pages.length && m!.origin !== 'estimate')
    return short ? (
      <WebMark pages={pages}>{shown}</WebMark>
    ) : (
      <>
        {shown}
        <WebMark pages={pages} />
      </>
    )
  if (m?.origin !== 'estimate' || !m.from?.length) return <>{shown}</>
  // A number gets a line under it. A whole sentence would drown in dots, so it gets a mark after it.
  if (short)
    return (
      <span className="oaui-estimate" title={words.estimateHow}>
        {shown}
      </span>
    )
  return (
    <>
      {shown}{' '}
      <span className="oaui-mark oaui-mark-inline" title={words.estimateHow}>
        {words.estimate}
      </span>
    </>
  )
}

const PROSE: Record<string, (props: Record<string, any>, kids: ReactNode) => ReactNode> = {
  h1: (_, kids) => <h1 className="oaui-h1">{kids}</h1>,
  h2: (_, kids) => <h2 className="oaui-h2">{kids}</h2>,
  h3: (_, kids) => <h3 className="oaui-h3">{kids}</h3>,
  h4: (_, kids) => <h4 className="oaui-h4">{kids}</h4>,
  p: (_, kids) => <p className="oaui-p">{kids}</p>,
  strong: (_, kids) => <strong>{kids}</strong>,
  em: (_, kids) => <em>{kids}</em>,
  del: (_, kids) => <del>{kids}</del>,
  code: (_, kids) => <code className="oaui-code">{kids}</code>,
  pre: (_, kids) => <pre className="oaui-pre">{kids}</pre>,
  ul: (_, kids) => <ul className="oaui-list">{kids}</ul>,
  ol: (p, kids) => (
    <ol className="oaui-list" start={p.start}>
      {kids}
    </ol>
  ),
  li: (_, kids) => <li>{kids}</li>,
  br: () => <br />,
  hr: () => <hr className="oaui-hr" />,
  blockquote: (_, kids) => <blockquote className="oaui-quote">{kids}</blockquote>,
  table: (_, kids) => (
    <div className="oaui-scroll">
      <table className="oaui-table">
        <tbody>{kids}</tbody>
      </table>
    </div>
  ),
  tr: (_, kids) => <tr>{kids}</tr>,
  th: (p, kids) => <th style={{ textAlign: p.align }}>{kids}</th>,
  td: (p, kids) => <td style={{ textAlign: p.align }}>{kids}</td>,
  a: (p, kids) => (
    <a href={p.href} target="_blank" rel="noopener noreferrer">
      {kids}
    </a>
  ),
  cite: (p) => <WebMark pages={[p.n]} wrong={p.wrong} />,
  Fragment: (_, kids) => <>{kids}</>,
}

/** One component failing to draw stays one component failing to draw. */
class Fence extends Component<{ name: string; sorry: string; children: ReactNode }, { failed: string | null }> {
  state = { failed: null as string | null }
  static getDerivedStateFromError(err: unknown) {
    return { failed: err instanceof Error ? err.message : String(err) }
  }
  componentDidCatch(err: unknown) {
    console.error(`[openagentui] <${this.props.name}>`, err)
  }
  componentDidUpdate(before: { children: ReactNode }) {
    // New props may be fine again.
    if (this.state.failed !== null && before.children !== this.props.children) this.setState({ failed: null })
  }
  render() {
    return this.state.failed === null ? this.props.children : <div className="oaui-problem">{this.props.sorry}</div>
  }
}
