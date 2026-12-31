import type { CatalogInput, UiNode, UiStore } from '@openagentui/core'
import { formatIn, type PartExtras, type Screen, standardParts, useSurface } from '@openagentui/react'
import { createContext, type FormEvent, useContext, useEffect, useRef, useState } from 'react'
import type { Language } from '../../../examples/city/src/common/language.tsx'
import type { Limits } from '../shared/limits.ts'
import { ALARM_WORDS } from './alarm-words.ts'
import { Tour } from './tour.ts'

/** Sets the limits of a key number, by its element id. Null while that is not possible. */
export const Limiting = createContext<((id: string, limits: Limits) => void) | null>(null)

/** All key numbers of what is drawn, from the first to the last. */
const numbersIn = (store: UiStore, id = 'root'): UiNode[] => {
  const node = store.get(id)
  if (!node) return []
  return node.type === 'Stat' ? [node] : node.kids.flatMap((kid) => numbersIn(store, kid))
}

/**
 * Writes the limits of a number into the document, just as a model would do it. So they are there on every screen that
 * shows it, "undo" takes them back, and the next answer keeps them.
 */
export function useLimiting(
  talk: Screen,
  catalog: () => CatalogInput,
  /** Makes what is here the picture of the screen, before anything is done to it. */
  settle: () => Promise<void>,
  /** For where only a model can do it. */
  ask: (text: string) => void,
): (id: string, limits: Limits) => void {
  const latest = useRef({ talk, catalog, settle, ask })
  latest.current = { talk, catalog, settle, ask }
  const [set] = useState(() => async (id: string, limits: Limits) => {
    const { surface } = latest.current.talk
    const numbers = surface ? numbersIn(surface.store) : []
    const at = numbers.findIndex((number) => number.id === id)
    if (!surface || at < 0) return
    const { label, unit } = numbers[at].props as { label: string; unit?: string }
    const written = (limit: number | undefined) =>
      limit === undefined ? undefined : formatIn(surface.language).unit(limit, unit)
    const what = ALARM_WORDS[surface.language as Language].limits.done(
      label,
      written(limits.below),
      written(limits.above),
    )
    const [{ limited }] = await Promise.all([import('../shared/limits.ts'), latest.current.settle().catch(() => {})])
    const { talk, catalog, ask } = latest.current
    const source = talk.steps.at(-1)?.source ?? ''
    const next = limited(
      source,
      catalog(),
      numbers.map(({ props }) => String(props.label)),
      at,
      limits,
    )
    if (next === undefined) ask(what)
    else if (next !== source) talk.change(talk.steps.length + 1, next, what)
  })
  return set
}

const { Stat } = standardParts

interface KeyNumber {
  label: string
  value: number | string
  unit?: string
  digits?: number
  warnBelow?: number
  warnAbove?: number
}
/** A key number on the screen, with a bell to say from when on somebody has to know about it. */
export function ScreenStat(props: KeyNumber & PartExtras) {
  const set = useContext(Limiting)
  const { $id } = props
  const bell = set && $id && typeof props.value === 'number' ? <Bell {...props} onSet={(to) => set($id, to)} /> : null
  return <Stat {...props} $beside={bell} />
}

function Bell({
  label,
  value,
  unit,
  digits,
  warnBelow,
  warnAbove,
  onSet,
}: KeyNumber & { onSet: (limits: Limits) => void }) {
  const { language } = useSurface()
  const words = ALARM_WORDS[language as Language].limits
  const { away } = useContext(Tour)
  const button = useRef<HTMLButtonElement>(null)
  const card = useRef<HTMLFormElement>(null)
  const close = () => card.current!.hidePopover()
  const open = () => {
    const form = card.current!
    form.reset()
    form.showPopover()
    const from = button.current!.getBoundingClientRect()
    const { width, height } = form.getBoundingClientRect()
    const under = from.bottom + 8 + height < innerHeight
    form.style.left = `${Math.max(8, Math.min(from.left + from.width / 2 - width / 2, innerWidth - width - 8))}px`
    form.style.top = `${under ? from.bottom + 8 : from.top - 8 - height}px`
    form.querySelector('input')!.select()
  }
  // Whoever has begun with it has left.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `close` only needs what stays the same
  useEffect(() => {
    if (away) close()
  }, [away])
  const isSet = warnBelow !== undefined || warnAbove !== undefined
  const save = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const given = new FormData(e.currentTarget)
    const limit = (name: keyof Limits) => (given.get(name) ? { [name]: Number(given.get(name)) } : {})
    close()
    onSet({ ...limit('below'), ...limit('above') })
  }
  const field = (name: keyof Limits, now: number | undefined) => (
    <label>
      <span>{words[name]}</span>
      <input name={name} type="number" step="any" key={now} defaultValue={now} autoComplete="off" />
      <span>{unit}</span>
    </label>
  )
  return (
    <span className="limit" data-set={isSet || undefined}>
      <button
        ref={button}
        type="button"
        aria-haspopup="dialog"
        aria-label={words.open(label)}
        title={words.open(label)}
        onClick={open}>
        <svg viewBox="0 0 24 24" aria-hidden="true" className="icon">
          <path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15z" fill={isSet ? 'currentColor' : 'none'} />
          <path d="M10.2 21.3h3.6" />
        </svg>
      </button>
      <form ref={card} popover="auto" className="limit-card" aria-label={words.open(label)} onSubmit={save}>
        <p>{words.now(label, formatIn(language).unit(value, unit, digits))}</p>
        {field('below', warnBelow)}
        {field('above', warnAbove)}
        <footer>
          {isSet ? (
            <button
              type="button"
              onClick={() => {
                close()
                onSet({})
              }}>
              {words.none}
            </button>
          ) : null}
          <button type="submit">{words.save}</button>
        </footer>
      </form>
    </span>
  )
}
