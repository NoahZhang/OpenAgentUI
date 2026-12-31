import { Fragment, type KeyboardEvent, type ReactNode, useEffect, useRef, useState } from 'react'
import type { OntologyType } from '../../../examples/city/shared/ontology.ts'
import { ICONS } from '../../../examples/city/src/common/icons.tsx'
import {
  type Choice,
  type Facts,
  firstChoice,
  type How,
  open,
  panelFor,
  type Row,
  settled,
  study,
} from '../shared/new-panel.ts'
import { SIDES, type Side } from '../shared/sizes.ts'
import type { Arranging } from './arranging.tsx'
import type { ArrangingWords } from './arranging-words.ts'

export interface ArrangeProps {
  arranging: Arranging
  words: ArrangingWords
  /** What there is data about. */
  types: readonly OntologyType[]
  read: (type: string) => Promise<unknown>
  /** Somebody would rather say what a new panel should show. */
  onSay: (text: string) => void
}

/** What lies on the screen while somebody arranges it: the edges between columns and scene, and places for new panels. */
export function Arrange({ arranging, words, types, read, onSay }: ArrangeProps) {
  const { hand, drop, adding, setAdding } = arranging
  const latest = useRef(arranging)
  latest.current = arranging
  useEffect(() => {
    const key = (e: globalThis.KeyboardEvent) => {
      const { adding, setAdding, undo, done } = latest.current
      if (e.key === 'Escape') adding ? setAdding(null) : done()
      const typing = e.target instanceof HTMLInputElement
      if (e.key === 'z' && (e.metaKey || e.ctrlKey) && !e.shiftKey && !typing) {
        e.preventDefault()
        undo()
      }
    }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [])
  const widen = (e: KeyboardEvent, side: Side) => {
    const edge = e.currentTarget as HTMLElement
    const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key]
    if (!by) return
    e.preventDefault()
    const { width } = edge.previousElementSibling!.getBoundingClientRect()
    const now = Math.round((width / edge.closest('.screen')!.clientWidth) * 100)
    arranging.width(side, now + (side === 'Left' ? by : -by))
  }
  return (
    <>
      {SIDES.map((side) => {
        const width = hand.live?.side === side ? hand.live.width : undefined
        return (
          <Fragment key={side}>
            <button
              type="button"
              className="hand-add"
              data-side={side}
              aria-label={words.addTo[side]}
              aria-expanded={adding === side}
              onClick={() => setAdding(adding === side ? null : side)}>
              {ICONS.new}
              {words.add}
            </button>
            <div
              className="hand-edge"
              data-side={side}
              role="separator"
              tabIndex={0}
              aria-orientation="vertical"
              aria-label={words.width[side]}
              aria-valuenow={width && Math.round(width)}
              data-on={width !== undefined || undefined}
              onPointerDown={(e) => arranging.widen(e, side)}
              onKeyDown={(e) => widen(e, side)}>
              {width !== undefined ? <span className="hand-tip">{Math.round(width)}%</span> : null}
            </div>
          </Fragment>
        )
      })}
      {drop ? <i className="hand-drop" style={drop} /> : null}
      {adding ? (
        <AddPanel
          key={adding}
          side={adding}
          words={words}
          types={types}
          read={read}
          onPanel={(panel) => arranging.add(adding, panel)}
          onSay={(text) => onSay(words.asked[adding](text))}
          onClose={() => setAdding(null)}
        />
      ) : null}
    </>
  )
}

/** Takes the place of the controls until it is done. `status` is what went wrong, what is going on, or what can be done. */
export function ArrangeBar({
  arranging,
  words,
  status,
}: Pick<ArrangeProps, 'arranging' | 'words'> & { status: ReactNode }) {
  const done = useRef<HTMLButtonElement>(null)
  useEffect(() => done.current?.focus({ preventScroll: true }), [])
  return (
    <div className="hand-bar" role="toolbar" aria-label={words.arrange}>
      <span role="status">{status}</span>
      <button type="button" onClick={arranging.automatic} disabled={!arranging.sized}>
        {words.automatic}
      </button>
      <button type="button" onClick={arranging.undo} disabled={!arranging.changed}>
        {words.undo}
      </button>
      <button ref={done} type="button" className="hand-done" onClick={arranging.done}>
        {words.done}
      </button>
    </div>
  )
}

/** A new panel out of a few choices. It stands in its column from the first one on, so everybody sees what comes of the next. */
function AddPanel({
  side,
  words,
  types,
  read,
  onPanel,
  onSay,
  onClose,
}: Omit<ArrangeProps, 'arranging'> & { side: Side; onPanel: (panel: string) => void; onClose: () => void }) {
  const [type, setType] = useState<string | null>(null)
  const [known, setKnown] = useState<{ facts: Facts; choice?: Choice } | null>(null)
  const [failed, setFailed] = useState<string | null>(null)
  const [said, setSaid] = useState('')
  const wanted = useRef<string | null>(null)

  const choose = (facts: Facts, given: Choice) => {
    const choice = settled(facts, given)
    setKnown({ facts, choice })
    onPanel(panelFor(facts, choice, words.panel))
  }
  const look = (about: OntologyType) => {
    wanted.current = about.name
    setType(about.name)
    setFailed(null)
    read(about.name).then(
      (rows) => {
        if (wanted.current !== about.name) return // another one was chosen in the meantime
        const facts = study(about, Array.isArray(rows) ? (rows as Row[]) : [])
        const first = firstChoice(facts)
        if (first) choose(facts, first)
        else setKnown({ facts })
      },
      (err) => wanted.current === about.name && setFailed(err instanceof Error ? err.message : String(err)),
    )
  }
  const { facts, choice } = known ?? {}
  const more = facts && choice ? open(facts, choice) : undefined
  const pick = (change: Partial<Choice>) => facts && choice && choose(facts, { ...choice, ...change })
  return (
    <section className="hand-menu" data-side={side} aria-label={words.addTo[side]}>
      <header>
        <h2>{words.add}</h2>
        <button type="button" className="hand-close" onClick={onClose} aria-label={words.close}>
          {ICONS.close}
        </button>
      </header>
      <Options
        name={words.data}
        first
        list={types.map((t) => ({ key: t.name, label: t.label }))}
        now={type}
        onPick={(name) => look(types.find((t) => t.name === name)!)}
      />
      {failed ? <p role="alert">{failed}</p> : null}
      {facts && !choice ? <p role="status">{words.nothing}</p> : null}
      {facts && more && choice ? (
        <>
          <Options
            name={words.as}
            large
            list={facts.hows.map((how) => ({ key: how, label: words.hows[how], icon: HOW_ICONS[how] }))}
            now={choice.how}
            onPick={(how) => pick({ how: how as How })}
          />
          <Options
            name={words.field}
            list={more.fields.map((name) => ({ key: name, label: facts.type.properties[name].label ?? name }))}
            now={choice.field}
            // What was added up so far may be nothing that can be added up now.
            onPick={(field) => pick({ field, sum: undefined })}
          />
          <Options
            name={words.by}
            list={more.bys.map((by) => ({ key: by.key, label: by.label }))}
            now={choice.by}
            onPick={(by) => pick({ by })}
          />
          <Options
            name={words.sum}
            list={more.sums.map((sum) => ({ key: sum, label: words.sums[sum] }))}
            now={choice.sum}
            onPick={(sum) => pick({ sum: sum as Choice['sum'] })}
          />
        </>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (said.trim()) onSay(said.trim())
          }}>
          <input
            value={said}
            onChange={(e) => setSaid(e.target.value)}
            placeholder={words.say}
            aria-label={words.say}
            autoComplete="off"
          />
          <button type="submit" disabled={!said.trim()}>
            {words.put}
          </button>
        </form>
      )}
    </section>
  )
}

interface Option {
  key: string
  label: string
  icon?: ReactNode
}

/** A line of the menu. Where there is nothing to choose, there is no line. */
function Options({
  name,
  list,
  now,
  onPick,
  large,
  first,
}: {
  name: string
  list: readonly Option[]
  now: string | null | undefined
  onPick: (key: string) => void
  large?: boolean
  first?: boolean
}) {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (first) box.current?.querySelector('button')?.focus({ preventScroll: true })
  }, [first])
  if (!list.length) return null
  return (
    <>
      <h3>{name}</h3>
      <div ref={box} className={large ? 'hand-tiles' : 'hand-options'} role="group" aria-label={name}>
        {list.map(({ key, label, icon }) => (
          <button key={key} type="button" aria-pressed={key === now} onClick={() => onPick(key)}>
            {icon}
            {label}
          </button>
        ))}
      </div>
    </>
  )
}

const icon = (d: string) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" className="icon">
    <path d={d} />
  </svg>
)
const HOW_ICONS: Record<How, ReactNode> = {
  number: icon('M6 5v14M3.5 7.5L6 5M12 8a3.5 3.5 0 0 1 7 0c0 4-7 6-7 11h7.5'),
  ranking: icon('M4 6h16M4 12h11M4 18h6'),
  curve: icon('M3 18l6-8 4.5 4L21 5'),
  list: icon('M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01'),
  table: icon('M4 5h16v14H4zM4 10h16M10 5v14'),
}
