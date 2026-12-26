import { compile, type Diagnostic, defineCatalog, outline, StreamCompiler, toJavaScript } from '@openagentui/core'
import { LiveSurface, Surface } from '@openagentui/react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { SAMPLES } from './samples/index.ts'
import { WORDS } from './words.ts'

/** Values as someone would write them down: 5 - 3.2 is 1.8, not 1.7999999999999998. */
const show = (value: unknown) =>
  JSON.stringify(value, (_, v: unknown) => (typeof v === 'number' ? Number(v.toPrecision(12)) : v))

export interface PlaygroundProps {
  language: string
  onLanguage: (language: string) => void
  /** What to begin with. */
  first?: string
  keep?: (state: () => { source: string }) => void
}

/** Write a document on the left, use it on the right. No model involved. */
export function Playground({ language, onLanguage, first, keep }: PlaygroundProps) {
  const words = WORDS[language]
  const { catalog, query, samples } = SAMPLES[language]
  const compiled = useMemo(() => defineCatalog(catalog), [catalog])
  const [source, setSource] = useState(first ?? samples[0].source)
  const now = useRef(source)
  now.current = source
  useEffect(() => keep?.(() => ({ source: now.current })), [keep])
  const [written, setWritten] = useState<number | null>(null) // characters shown while replaying
  const [problems, setProblems] = useState<Diagnostic[]>([])
  const [said, setSaid] = useState('')
  const [state, setState] = useState('{}')
  const timer = useRef<ReturnType<typeof setInterval> | undefined>(undefined)

  const surface = useMemo(
    () =>
      new Surface({
        catalog,
        query,
        onAction: (name, params) => setSaid(words.asked(name, show(params))),
        onProblems: setProblems,
        onState: (s) => setState(show(s)),
        onCrash: () => setSaid(words.crashed),
      }),
    [catalog, query, words],
  )

  const result = useMemo(() => compile(source, compiled), [source, compiled])
  const about = useMemo(() => outline(result.program), [result])
  const run = useCallback(() => surface.program(result.ops, true), [surface, result])

  // Run what is written a moment after the last key.
  useEffect(() => {
    if (timer.current) return
    const wait = setTimeout(run, 150)
    return () => clearTimeout(wait)
  }, [run])

  const stop = () => {
    clearInterval(timer.current)
    timer.current = undefined
    setWritten(null)
  }
  /** The same text again, arriving a few characters at a time, the way a model sends it. */
  const replay = () => {
    stop()
    const c = new StreamCompiler({ catalog: compiled, onQuery: (s, p) => surface.prefetch(s, p) })
    let at = 0
    let fresh = true
    timer.current = setInterval(() => {
      const ops = c.push(source.slice(at, (at += 6)))
      if (at >= source.length) {
        surface.program([...ops, ...c.end()], fresh)
        return stop()
      }
      if (ops.length) {
        surface.program(ops, fresh)
        fresh = false
      }
      setWritten(at)
    }, 16)
  }

  const list = [...new Set([...result.diagnostics, ...problems].map((d) => d.message))]
  return (
    <div className="play">
      <header>
        <h1>
          OpenAgentUI<small>{words.title}</small>
        </h1>
        <div className="picks" role="group" aria-label={words.samples}>
          {samples.map((s) => (
            <button
              key={s.name}
              type="button"
              aria-pressed={source === s.source}
              onClick={() => {
                stop()
                setSaid('')
                setSource(s.source)
              }}>
              {s.name}
            </button>
          ))}
        </div>
        <select aria-label={words.language} value={language} onChange={(e) => onLanguage(e.target.value)}>
          <option value="en">English</option>
          <option value="zh-CN">中文</option>
        </select>
        <button type="button" className="main" onClick={written === null ? replay : stop}>
          {written === null ? words.play : words.stop}
        </button>
      </header>

      <section className="write">
        <label htmlFor="doc">{words.content}</label>
        <textarea
          id="doc"
          spellCheck={false}
          value={written === null ? source : source.slice(0, written)}
          readOnly={written !== null}
          onChange={(e) => {
            setSaid('')
            setSource(e.target.value)
          }}
        />
        <dl>
          <dt>{words.data}</dt>
          <dd>
            {about.data.length
              ? about.data.map((d) => `${d.source}${d.params ? ` ${show(d.params)}` : ''}`).join(', ')
              : words.noData}
          </dd>
          <dt>{words.state}</dt>
          <dd>{state === '{}' ? words.none : state}</dd>
          <dt>{words.problems}</dt>
          <dd data-bad={list.length > 0 || undefined}>{list.length ? list.join('; ') : words.none}</dd>
          {said ? (
            <>
              <dt>{words.action}</dt>
              <dd>{said}</dd>
            </>
          ) : null}
        </dl>
        <details>
          <summary>{words.javascript}</summary>
          <pre>{toJavaScript(result.ops) || words.noJavascript}</pre>
        </details>
      </section>

      <main className="show">
        <LiveSurface surface={surface} empty={<p className="hint">{words.empty}</p>} />
      </main>
    </div>
  )
}
