import { useEffect, useMemo, useRef, useState } from 'react'
import { ICONS } from '../../../examples/city/src/common/icons.tsx'
import { qrCode } from '../shared/qr.ts'
import type { Invitation } from '../shared/remote.ts'
import type { Phones } from './phones.ts'
import type { PhonesWords } from './phones-words.ts'
import './phones.css'

export const PHONE = (
  <svg viewBox="0 0 24 24" aria-hidden="true" className="icon">
    <path d="M8 3h8a1.5 1.5 0 0 1 1.5 1.5v15A1.5 1.5 0 0 1 16 21H8a1.5 1.5 0 0 1-1.5-1.5v-15A1.5 1.5 0 0 1 8 3zM11 18h2" />
  </svg>
)

/** A code for a phone to read, and the phones that have read one. */
export function PhonesPanel({ words, phones, onClose }: { words: PhonesWords; phones: Phones; onClose: () => void }) {
  const [asked, setAsked] = useState<Invitation | null>(null)
  const [wrong, setWrong] = useState<string | null>(null)
  const [which, setWhich] = useState(0)
  const [copied, setCopied] = useState(false)
  /** Those that were there before the code. Whoever is not among them has just read it. */
  const [known, setKnown] = useState(() => new Set(phones.list.map((phone) => phone.id)))
  const joined = phones.list.find((phone) => !known.has(phone.id))
  const latest = useRef({ phones, onClose })
  latest.current = { phones, onClose }
  const isOver = joined !== undefined

  // A code is good for a few minutes, and for as long as somebody looks at it.
  useEffect(() => {
    if (isOver) return
    const { invite, over } = latest.current.phones
    let code: string | undefined
    let gone = false
    let timer: ReturnType<typeof setTimeout>
    const ask = async () => {
      try {
        const next = await invite()
        if (gone) return over(next.code)
        if (code) over(code)
        code = next.code
        setAsked(next)
        timer = setTimeout(ask, (next.seconds - 20) * 1000)
      } catch (err) {
        if (!gone) setWrong(err instanceof Error ? err.message : String(err))
      }
    }
    void ask()
    return () => {
      gone = true
      clearTimeout(timer)
      if (code) over(code)
      setAsked(null)
    }
  }, [isOver])
  // Whoever has read it looks at the phone now, and then at what it does here.
  useEffect(() => {
    if (!isOver) return
    const timer = setTimeout(() => latest.current.onClose(), 3000)
    return () => clearTimeout(timer)
  }, [isOver])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) latest.current.onClose()
    }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [])

  const address = asked && new URL(asked.addresses[which] ?? asked.addresses[0], location.href)
  if (address) address.hash = asked.code
  return (
    <section className="phones" aria-label={words.title}>
      <button type="button" className="hand-close" onClick={onClose} aria-label={words.close}>
        {ICONS.close}
      </button>
      {joined ? (
        <div className="phones-code" data-done>
          <svg viewBox="0 0 24 24" aria-hidden="true" className="icon">
            <path d="M5 12.5 10 17.5 19.5 7" />
          </svg>
        </div>
      ) : (
        <div className="phones-code">{address ? <Code text={address.href} label={words.code} /> : null}</div>
      )}
      <div className="phones-text">
        <h2>{joined ? words.joined(joined.name) : words.title}</h2>
        {wrong ? (
          <p role="alert">{wrong}</p>
        ) : joined ? (
          <button
            type="button"
            className="phones-more"
            onClick={() => setKnown(new Set(phones.list.map((phone) => phone.id)))}>
            {words.more}
          </button>
        ) : (
          <>
            <p>{words.how}</p>
            <p>
              {words.same}
              <br />
              {words.good}
            </p>
            <div className="phones-address">
              {asked && asked.addresses.length > 1 ? (
                <select
                  aria-label={words.other}
                  title={words.other}
                  value={which}
                  onChange={(e) => setWhich(Number(e.target.value))}>
                  {asked.addresses.map((address, i) => (
                    <option key={address} value={i}>
                      {new URL(address, location.href).host}
                    </option>
                  ))}
                </select>
              ) : (
                <span>{address?.host}</span>
              )}
              {address ? (
                <button
                  type="button"
                  onClick={async () => {
                    await navigator.clipboard?.writeText(address.href).catch(() => {})
                    setCopied(true)
                    setTimeout(() => setCopied(false), 1500)
                  }}>
                  {copied ? words.copied : words.copy}
                </button>
              ) : null}
            </div>
          </>
        )}
        {phones.list.length ? (
          <ul aria-label={words.phones}>
            {phones.list.map(({ id, name, here }) => (
              <li key={id} data-here={here || undefined}>
                <strong>{name}</strong>
                <span>{here ? words.here : words.away}</span>
                <button type="button" aria-label={words.dropThis(name)} onClick={() => phones.drop(id)}>
                  {words.drop}
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </section>
  )
}

/** Always dark on light, as some phones read nothing else. */
function Code({ text, label }: { text: string; label: string }) {
  const { size, path } = useMemo(() => {
    const rows = qrCode(text)
    const dark = rows.flatMap((row, y) => row.flatMap((is, x) => (is ? [`M${x} ${y}h1v1h-1z`] : [])))
    return { size: rows.length, path: dark.join('') }
  }, [text])
  return (
    <svg viewBox={`-2 -2 ${size + 4} ${size + 4}`} role="img" aria-label={label} shapeRendering="crispEdges">
      <path d={path} />
    </svg>
  )
}
