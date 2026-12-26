import { Button as AxButton } from '@astryxdesign/core/Button'
import type { ISODateString } from '@astryxdesign/core/Calendar'
import { CheckboxInput } from '@astryxdesign/core/CheckboxInput'
import { DateInput as AxDateInput } from '@astryxdesign/core/DateInput'
import { DateRangeInput } from '@astryxdesign/core/DateRangeInput'
import { MultiSelector } from '@astryxdesign/core/MultiSelector'
import { NumberInput as AxNumberInput } from '@astryxdesign/core/NumberInput'
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl'
import { Selector } from '@astryxdesign/core/Selector'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { Slider as AxSlider } from '@astryxdesign/core/Slider'
import { Switch } from '@astryxdesign/core/Switch'
import { TextInput as AxTextInput } from '@astryxdesign/core/TextInput'
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { type PartExtras, useFormat, useSurface, useWords } from '../context.ts'
import { areYears, dayOf, firstDayOfWeek } from '../format.ts'
import type { Handler } from '../surface.ts'

/** From the interface it is a Handler. Somebody else's component may hand over a function of its own. */
type Change<T> = ((v: T) => void) & Partial<Pick<Handler, 'latest' | 'behind'>>

/**
 * A change travels to the sandbox and back before `value` updates. Show the new value at
 * once and settle on whatever comes back, so a control never lags behind the finger. What comes
 * back while something newer is on its way would undo that, so it waits until there is nothing newer.
 */
function useEcho<T>(value: T, onChange?: Change<T>): [T, (v: T) => void] {
  const { onAnswer } = useSurface()
  const [local, setLocal] = useState(value)
  const settled = useRef(value)
  const behind = useSyncExternalStore(
    onAnswer,
    () => onChange?.behind?.() ?? false,
    () => false,
  )
  useEffect(() => {
    if (behind || settled.current === value) return
    settled.current = value
    setLocal(value)
  }, [value, behind])
  return [
    local,
    (v) => {
      setLocal(v)
      if (onChange) (onChange.latest ?? onChange)(v)
    },
  ]
}

interface Control<T> extends PartExtras {
  label: string
  value: T
  onChange?: Change<T>
}

export function Slider({
  label,
  value,
  min = 0,
  max = 100,
  step,
  unit,
  onChange,
}: Control<number> & { min?: number; max?: number; step?: number; unit?: string }) {
  const format = useFormat()
  const [v, set] = useEcho(typeof value === 'number' ? value : min, onChange)
  const years = areYears([min, max], unit)
  const say = (x: number) => (years ? [x, unit].filter(Boolean).join(' ') : format.unit(x, unit))
  return (
    <div className="oaui-control">
      <div className="oaui-control-head" aria-hidden="true">
        <span>{label}</span>
        <span className="oaui-num">{say(v)}</span>
      </div>
      <AxSlider
        label={label}
        isLabelHidden
        value={v}
        min={min}
        max={max}
        step={step ?? niceStep(max - min)}
        onChange={(x: number) => set(x)}
        valueDisplay="none"
        formatValue={say}
        width="100%"
      />
    </div>
  )
}

function niceStep(range: number): number {
  if (range <= 2) return 0.01
  if (range <= 20) return 0.1
  if (range <= 1000) return 1
  return 10 ** Math.floor(Math.log10(range / 100))
}

type Option = string | { value: string | number; label: string }
const optionsOf = (list: Option[] | undefined) =>
  (list ?? []).map((o) => (typeof o === 'string' ? { value: o, label: o } : o))
/** Controls work with strings. Hand back the option's own value, so numbers stay numbers. */
const pick = (list: Option[] | undefined, s: string | null, done: (v: string | number) => void) => {
  const hit = optionsOf(list).find((o) => String(o.value) === s)
  if (hit) done(hit.value)
}

export function Segmented({ label, value, options, onChange }: Control<string | number> & { options: Option[] }) {
  const words = useWords()
  const [v, set] = useEcho(value, onChange)
  return (
    <div className="oaui-control oaui-hug">
      {label ? <span className="oaui-control-head">{label}</span> : null}
      <SegmentedControl label={label ?? words.option} value={String(v)} onChange={(s: string) => pick(options, s, set)}>
        {optionsOf(options).map((o) => (
          <SegmentedControlItem key={String(o.value)} value={String(o.value)} label={o.label} />
        ))}
      </SegmentedControl>
    </div>
  )
}

export function Select({ label, value, options, onChange }: Control<string | number> & { options: Option[] }) {
  const [v, set] = useEcho(value, onChange)
  return (
    <Selector
      containerClassName="oaui-field"
      label={label}
      value={String(v)}
      options={optionsOf(options).map((o) => ({ value: String(o.value), label: o.label }))}
      onChange={(s: string | null) => pick(options, s, set)}
    />
  )
}

/** From this many on it is quicker to type a name than to look for it. */
const MANY = 9
/** Always the same one: a new list each time would be a new value to `useEcho`, and it would never come to an end. */
const NONE: (string | number)[] = []

export function MultiSelect({
  label,
  value,
  options,
  placeholder,
  onChange,
}: Control<(string | number)[] | undefined> & { options: Option[]; placeholder?: string }) {
  const [v, set] = useEcho(value ?? NONE, onChange)
  const list = optionsOf(options)
  // With other options than before, some of what was chosen may be gone.
  const chosen = v.map(String).filter((s) => list.some((o) => String(o.value) === s))
  return (
    <MultiSelector
      containerClassName="oaui-field"
      label={label}
      value={chosen}
      options={list.map((o) => ({ value: String(o.value), label: o.label }))}
      onChange={(all: string[]) => set(all.map((s) => list.find((o) => String(o.value) === s)!.value))}
      placeholder={placeholder}
      triggerDisplay="labels"
      hasClear
      hasSelectAll={list.length > 2}
      hasSearch={list.length >= MANY}
    />
  )
}

interface Span {
  from?: string
  to?: string
}
type DateProps = Control<string | Span | undefined> & { range?: boolean; min?: string; max?: string }

export function DateInput(props: DateProps) {
  // It may begin with a day out of the data. Until that is there, nobody knows how it began.
  if (props.$pending?.includes('value'))
    return (
      <div className="oaui-field oaui-hug">
        <span className="oaui-control-head">{props.label}</span>
        <Skeleton width="100%" height="var(--size-element-md)" />
      </div>
    )
  return <Dates {...props} />
}

function Dates({ label, value, range, min, max, onChange }: DateProps) {
  const { language } = useSurface()
  const [v, set] = useEcho(value, onChange)
  // Emptied, it is again what it was in the beginning, since that is what the program can cope with.
  // One that began with a day always has one.
  const [first] = useState(value)
  const span = typeof v === 'object' ? v : undefined
  const day = (text: unknown) => dayOf(text) as ISODateString | undefined
  const [from, to] = [day(span?.from), day(span?.to)]
  const both = {
    containerClassName: 'oaui-field',
    label,
    min: day(min),
    max: day(max),
    weekStartsOn: firstDayOfWeek(language),
    hasClear: !day(typeof first === 'object' ? first.from : first),
  }
  if (range || span) {
    // The years are only written when they are not this one.
    const year = `${new Date().getFullYear()}-`
    const long = [from, to].some((d) => d && !d.startsWith(year))
    return (
      <DateRangeInput
        {...both}
        containerClassName={`oaui-field oaui-span${long ? ' oaui-long' : ''}`}
        value={from && to ? { start: from, end: to } : null}
        onChange={(r) => set(r ? { from: r.start, to: r.end } : first)}
      />
    )
  }
  return <AxDateInput {...both} format="date" value={day(v)} onChange={(d) => set(d ?? first)} />
}

export function Toggle({ label, value, onChange }: Control<boolean>) {
  const [v, set] = useEcho(Boolean(value), onChange)
  return <Switch className="oaui-check" size="sm" label={label} value={v} onChange={(x: boolean) => set(x)} />
}

export function Checkbox({ label, value, onChange }: Control<boolean>) {
  const [v, set] = useEcho(Boolean(value), onChange)
  return <CheckboxInput className="oaui-check" size="sm" label={label} value={v} onChange={(x: boolean) => set(x)} />
}

export function NumberInput({
  label,
  value,
  min,
  max,
  step,
  unit,
  onChange,
}: Control<number> & { min?: number; max?: number; step?: number; unit?: string }) {
  const [v, set] = useEcho(value, onChange)
  return (
    <AxNumberInput
      containerClassName="oaui-field"
      label={label}
      value={v}
      min={min}
      max={max}
      step={step ?? 1}
      units={unit}
      hasNumberSteppers
      onChange={(x: number) => set(x)}
    />
  )
}

export function TextInput({ label, value, placeholder, onChange }: Control<string> & { placeholder?: string }) {
  const [v, set] = useEcho(value ?? '', onChange)
  return (
    <AxTextInput
      containerClassName="oaui-field"
      label={label}
      value={v}
      placeholder={placeholder}
      onChange={(x: string) => set(x)}
    />
  )
}

/** The text inside an element. It changes without the element itself being drawn again. */
function useInnerText(ids: string[]): string {
  const { store } = useSurface()
  const read = () => ids.map((id) => store.text(id)).join('')
  return useSyncExternalStore(
    useCallback((changed: () => void) => store.watch(changed), [store]),
    read,
    read,
  )
}

const BUTTON = { main: 'primary', normal: 'secondary', quiet: 'ghost' } as const
export function Button({
  onClick,
  tone = 'normal',
  disabled,
  children,
  $kids = [],
}: { onClick?: () => void; tone?: keyof typeof BUTTON; disabled?: boolean } & PartExtras) {
  const words = useWords()
  return (
    <AxButton
      label={useInnerText($kids) || words.button}
      variant={BUTTON[tone]}
      isDisabled={disabled}
      onClick={() => onClick?.()}>
      {children}
    </AxButton>
  )
}
