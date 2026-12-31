import type { Json, UiNode, UiStore } from '@openagentui/core'
import type { Board, Control, Option } from '../shared/remote.ts'
import { SIDES, type Side } from '../shared/sizes.ts'

/** What a phone gets to know about the document that is drawn. */
export type Drawn = Pick<Board, 'heading' | 'controls' | 'panels'>

/** What it states, what can be set in it, and the panels at its sides, in the order in which they are drawn. */
export function drawnIn(store: UiStore): Drawn {
  const controls: Control[] = []
  const panels: Board['panels'] = []
  let heading: string | undefined
  const look = (id: string, within?: string) => {
    const node = store.get(id)
    if (!node) return
    if (/^h[12]$/.test(node.type)) heading ??= store.text(id).trim() || undefined
    if (SIDES.includes(node.type as Side))
      for (const kid of node.kids) {
        const title = store.get(kid)?.props.title
        if (typeof title === 'string' && title.trim()) panels.push({ id: kid, title: title.trim() })
      }
    const { title } = node.props
    const inside = node.type === 'Panel' && typeof title === 'string' ? title : within
    const control = controlOf(node, store)
    if (control) controls.push({ ...control, ...(inside ? { in: inside } : {}) })
    for (const kid of node.kids) look(kid, inside)
  }
  look('root')
  return { ...(heading ? { heading } : {}), controls, panels }
}

const isRef = (v: unknown): v is { $h: string } => typeof v === 'object' && v !== null && '$h' in v
const optionsOf = (list: unknown): { value: string | number; label: string }[] =>
  (Array.isArray(list) ? list : []).map((o) =>
    typeof o === 'object' && o !== null ? o : { value: o, label: String(o) },
  )
/** The value of an option may be a number. In between, it is a text. */
const asTexts = (list: unknown): Option[] =>
  optionsOf(list).map(({ value, label }) => ({ value: String(value), label: String(label) }))
/** Fine enough for a finger. */
const stepFor = (min: number, max: number) => 10 ** Math.floor(Math.log10(Math.max(max - min, 1e-6) / 20))

function controlOf({ id, type, props }: UiNode, store: UiStore): Control | undefined {
  if (!isRef(type === 'Button' ? props.onClick : props.onChange) || props.disabled) return undefined
  const { value, options, unit, step } = props as Record<string, any>
  const label = typeof props.label === 'string' ? props.label : ''
  switch (type) {
    case 'Slider':
    case 'NumberInput': {
      const { min = type === 'Slider' ? 0 : undefined, max = type === 'Slider' ? 100 : undefined } = props as {
        min?: number
        max?: number
      }
      const steps = step ?? (min === undefined || max === undefined ? undefined : stepFor(min, max))
      const limits = { min, max, step: steps, unit }
      const said = Object.fromEntries(Object.entries(limits).filter(([, v]) => v !== undefined))
      return { id, label, kind: 'number', value: Number(value) || 0, ...said }
    }
    case 'Segmented':
    case 'Select':
      return { id, label, kind: 'one', value: String(value), options: asTexts(options) }
    case 'MultiSelect':
      return {
        id,
        label,
        kind: 'some',
        value: Array.isArray(value) ? value.map(String) : [],
        options: asTexts(options),
      }
    case 'Toggle':
    case 'Checkbox':
      return { id, label, kind: 'switch', value: Boolean(value) }
    case 'TextInput':
      return { id, label, kind: 'text', value: String(value ?? '') }
    case 'Button': {
      const said = store.text(id).trim()
      return said ? { id, label: said, kind: 'button' } : undefined
    }
  }
}

/**
 * What to tell the document when a phone sets this: its handler, and what goes into it. Undefined where nobody at the
 * screen could do that either.
 */
export function settingOf(store: UiStore, id: string, value: Json): { handler: string; args: unknown[] } | undefined {
  const node = store.get(id)
  const control = node && controlOf(node, store)
  if (!control) return undefined
  const { $h: handler } = (control.kind === 'button' ? node.props.onClick : node.props.onChange) as { $h: string }
  const own = (text: string) => optionsOf(node.props.options).find((o) => String(o.value) === text)?.value
  switch (control.kind) {
    case 'number': {
      if (typeof value !== 'number' || !Number.isFinite(value)) return undefined
      const { min = -Infinity, max = Infinity } = control
      return { handler, args: [Math.min(max, Math.max(min, value))] }
    }
    case 'one': {
      const chosen = typeof value === 'string' ? own(value) : undefined
      return chosen === undefined ? undefined : { handler, args: [chosen] }
    }
    case 'some': {
      if (!Array.isArray(value)) return undefined
      const chosen = value.map((text) => own(String(text)))
      return chosen.includes(undefined) ? undefined : { handler, args: [chosen] }
    }
    case 'switch':
      return typeof value === 'boolean' ? { handler, args: [value] } : undefined
    case 'text':
      return typeof value === 'string' ? { handler, args: [value] } : undefined
    case 'button':
      return { handler, args: [] }
  }
}
