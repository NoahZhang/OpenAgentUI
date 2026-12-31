import type { Json } from '@openagentui/core'
import { formatIn } from '@openagentui/react'
import { useEffect, useRef, useState } from 'react'
import type { Control } from '../../shared/remote.ts'
import type { RemoteWords } from './words.ts'

/** From this many on, a list that opens is easier than a row to push along. */
const MANY = 7

/**
 * What a finger has set is there at once, and the screen says the same a moment later. What it says about something
 * older until then would make it jump, so it is not heard for that long.
 */
function useOwn<T>(value: T, set: (value: T) => void): [T, (value: T) => void] {
  const [own, setOwn] = useState<{ value: T } | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  return [
    own ? own.value : value,
    (next) => {
      setOwn({ value: next })
      clearTimeout(timer.current)
      timer.current = setTimeout(() => setOwn(null), 700)
      set(next)
    },
  ]
}

/** One thing that can be set in the picture on the screen. */
export function ControlRow({
  control,
  language,
  words,
  onSet,
}: {
  control: Control
  language: string
  words: RemoteWords
  onSet: (value: Json) => void
}) {
  const { label } = control
  const [value, set] = useOwn<Json>('value' in control ? control.value : null, onSet)
  switch (control.kind) {
    case 'number': {
      const { min, max, step = 1, unit } = control
      const now = Number(value)
      const said = formatIn(language).unit(now, unit)
      if (min !== undefined && max !== undefined)
        return (
          <label className="row-slider">
            <span>{label}</span>
            <output>{said}</output>
            <input
              type="range"
              {...{ min, max, step }}
              value={now}
              style={{ '--at': `${((now - min) / (max - min || 1)) * 100}%` } as React.CSSProperties}
              onChange={(e) => set(Number(e.target.value))}
            />
          </label>
        )
      const to = (next: number) => set(Number(Math.min(max ?? next, Math.max(min ?? next, next)).toFixed(6)))
      return (
        <div className="row">
          <span>{label}</span>
          <div className="row-steps">
            <button type="button" aria-label={`${label}: ${words.less}`} onClick={() => to(now - step)}>
              −
            </button>
            <output>{said}</output>
            <button type="button" aria-label={`${label}: ${words.more}`} onClick={() => to(now + step)}>
              +
            </button>
          </div>
        </div>
      )
    }
    case 'one':
      return control.options.length >= MANY ? (
        <label className="row">
          <span>{label}</span>
          <select value={String(value)} onChange={(e) => set(e.target.value)}>
            {control.options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <div className="row-choice" role="radiogroup" aria-label={label}>
          {label ? <span>{label}</span> : null}
          <div>
            {control.options.map((o) => (
              <button
                key={o.value}
                type="button"
                role="radio"
                aria-checked={o.value === value}
                onClick={() => set(o.value)}>
                {o.label}
              </button>
            ))}
          </div>
        </div>
      )
    case 'some': {
      const chosen = value as string[]
      return (
        <div className="row-choice" role="group" aria-label={label} data-some>
          <span>{label}</span>
          <div>
            {control.options.map((o) => {
              const on = chosen.includes(o.value)
              return (
                <button
                  key={o.value}
                  type="button"
                  aria-pressed={on}
                  onClick={() => set(on ? chosen.filter((v) => v !== o.value) : [...chosen, o.value])}>
                  {o.label}
                </button>
              )
            })}
          </div>
        </div>
      )
    }
    case 'switch':
      return (
        <label className="row">
          <span>{label}</span>
          <input
            type="checkbox"
            role="switch"
            aria-checked={Boolean(value)}
            checked={Boolean(value)}
            onChange={(e) => set(e.target.checked)}
          />
        </label>
      )
    case 'text':
      return (
        <label className="row">
          <span>{label}</span>
          <input type="text" value={String(value)} autoComplete="off" onChange={(e) => set(e.target.value)} />
        </label>
      )
    case 'button':
      return (
        <button type="button" className="row-button" onClick={() => onSet(null)}>
          {label}
        </button>
      )
  }
}
