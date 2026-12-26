import { useEffect, useRef, useState } from 'react'

interface Dictation {
  start(): Promise<void>
  stop(): Promise<void>
  onPartial(f: (e: { text: string }) => void): void
  onFinal(f: (e: { text: string }) => void): void
  onState(f: (e: { state: string }) => void): void
}

/** Speech to text: Claude's own where the page runs inside Claude, else the browser's. Null hides the microphone. */
export function useVoice(
  language: string,
  onText: (text: string, final: boolean) => void,
): { on: boolean; toggle: () => void } | null {
  const [ready, setReady] = useState(false)
  const [on, setOn] = useState(false)
  const start = useRef<() => void>(() => {})
  const stop = useRef<() => void>(() => {})
  const say = useRef(onText)
  say.current = onText

  useEffect(() => {
    let gone = false
    const claude = (globalThis as { claude?: { use(name: string): Promise<unknown> } }).claude
    if (claude) {
      claude.use('dictation').then(
        (d) => {
          if (gone || !d) return
          const dictation = d as Dictation
          let settled = ''
          dictation.onPartial(({ text }) => say.current(settled + text, false))
          dictation.onFinal(({ text }) => {
            settled += text
            say.current(settled, false)
          })
          dictation.onState(({ state }) => {
            setOn(state === 'listening')
            if (state === 'idle' && settled.trim()) {
              say.current(settled, true)
              settled = ''
            }
          })
          start.current = () => {
            settled = ''
            dictation.start().catch(() => setOn(false))
          }
          stop.current = () => void dictation.stop()
          setReady(true)
        },
        () => {},
      )
      return () => {
        gone = true
      }
    }
    const Recognition = (globalThis as any).SpeechRecognition ?? (globalThis as any).webkitSpeechRecognition
    if (!Recognition) return
    const r = new Recognition()
    r.lang = language === 'en' ? navigator.language.replace(/^(?!en)[\s\S]*/, 'en-US') : language
    r.interimResults = true
    r.onresult = (e: any) => {
      const list = [...e.results]
      say.current(
        list.map((x: any) => x[0].transcript).join(''),
        list.every((x: any) => x.isFinal),
      )
    }
    r.onend = () => setOn(false)
    r.onerror = () => setOn(false)
    start.current = () => {
      setOn(true)
      r.start()
    }
    stop.current = () => r.stop()
    setReady(true)
    return () => r.abort()
  }, [language])

  return ready ? { on, toggle: () => (on ? stop.current() : start.current()) } : null
}
