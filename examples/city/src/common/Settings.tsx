import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { Dialog, DialogHeader } from '@astryxdesign/core/Dialog'
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl'
import { TextInput } from '@astryxdesign/core/TextInput'
import { type FormEvent, useEffect, useState } from 'react'
import type { Language } from './language.tsx'
import { STANDALONE } from './port.ts'
import { SETTINGS_WORDS, type SettingsWords } from './settings-words.ts'
import './settings.css'

type Protocol = 'openai' | 'anthropic'

interface Service {
  baseURL: string
  /** A key is there. Only its last characters ever get here. */
  key: { end: string; from: 'saved' | 'env' } | null
  model: string
  effort: string
}
interface View {
  use: Protocol | null
  model: string | null
  search: 'ready' | 'needs-key' | 'off'
  file: string
  services: Record<Protocol, Service>
}
interface Draft {
  baseURL: string
  key: string
  model: string
  effort: string
}
type Result =
  | { ok: true; model: string; seconds: number /** 'ok', or what is wrong with it. */; search?: string }
  | { ok: false; message: string; reason?: string }

/** Any service that speaks one of these will do, so nothing here is about a certain one. */
const PROTOCOLS: Record<Protocol, { label: string; efforts: string[] }> = {
  openai: { label: 'OpenAI', efforts: ['default', 'none', 'low', 'medium', 'high'] },
  anthropic: { label: 'Anthropic', efforts: ['default', 'low', 'medium', 'high'] },
}

async function api<T>(language: Language, path: string, body?: unknown): Promise<T> {
  const words = SETTINGS_WORDS[language]
  const response = await fetch(
    `./api/settings${path}?lang=${language}`,
    body === undefined
      ? {}
      : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) },
  ).catch(() => {
    throw new Error(words.offline)
  })
  const answer = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(answer.error ?? words.failed(response.status))
  return answer
}

/** Which model writes the answers. Everything here is kept by the server; the page never sees a key again. */
export function Settings({
  language,
  open,
  why,
  now,
  onClose,
  onSaved,
}: {
  language: Language
  open: boolean
  why?: string
  now?: string | null
  onClose: () => void
  onSaved: (message: string) => void
}) {
  const words = SETTINGS_WORDS[language]
  return (
    <Dialog
      isOpen={open}
      onOpenChange={(o) => !o && onClose()}
      purpose="form"
      width="35rem"
      maxHeight="90dvh" // the button at the end is in sight on a laptop
      padding={0}>
      <div className="settings-head">
        <DialogHeader
          title={words.title}
          subtitle={why ?? (now ? words.using(now) : undefined)}
          onOpenChange={(o) => !o && onClose()}
        />
      </div>
      {STANDALONE ? (
        <div className="settings">
          {words.elsewhere.map((p) => (
            <p key={p}>{p}</p>
          ))}
        </div>
      ) : open ? (
        <Form language={language} words={words} onSaved={onSaved} />
      ) : null}
    </Dialog>
  )
}

function Form({
  language,
  words,
  onSaved,
}: {
  language: Language
  words: SettingsWords
  onSaved: (message: string) => void
}) {
  const [view, setView] = useState<View | null>(null)
  const [use, setUse] = useState<Protocol>('openai')
  const [drafts, setDrafts] = useState<Record<Protocol, Draft> | null>(null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<{ message: string; reason?: string; canKeep?: boolean } | null>(null)

  const show = (v: View) => {
    setView(v)
    const draft = (p: Protocol): Draft => {
      const { baseURL, model, effort } = v.services[p]
      return { baseURL, key: '', model, effort: effort || 'default' }
    }
    setDrafts({ openai: draft('openai'), anthropic: draft('anthropic') })
  }
  // biome-ignore lint/correctness/useExhaustiveDependencies: once, when the form opens
  useEffect(() => {
    api<View>(language, '').then(
      (v) => {
        show(v)
        if (v.use) setUse(v.use)
      },
      (err: Error) => setProblem({ message: err.message }),
    )
  }, [])

  if (!view || !drafts)
    return (
      <div className="settings">
        {problem ? <Banner status="error" title={problem.message} /> : <p>{words.reading}</p>}
      </div>
    )

  const now = view.services[use]
  const draft = drafts[use]
  const change = (part: Partial<Draft>) => {
    setDrafts({ ...drafts, [use]: { ...draft, ...part } })
    setProblem(null)
  }
  const { key, ...rest } = draft
  const form = { use, ...rest, ...(key ? { key } : {}) }
  // A key belongs to its address. Whoever changes the one has to enter the other again.
  const saved = draft.baseURL.trim() === now.baseURL ? now.key : null
  const complete = Boolean(draft.baseURL.trim() && draft.model.trim())
  // Somebody may have written another word into the environment.
  const efforts = [...new Set([...PROTOCOLS[use].efforts, now.effort || 'default'])]

  /** Tries it first. A mistake in the key is better found here than on the wall. */
  const save = async (anyway: boolean) => {
    setBusy(true)
    setProblem(null)
    try {
      const result: Result | null = anyway ? null : await api<Result>(language, '/test', form)
      if (result && !result.ok) return setProblem({ ...result, canKeep: true })
      show(await api<View>(language, '', form))
      onSaved(
        result?.ok
          ? words.connected(result.model, result.seconds) +
              (result.search === 'ok' ? words.canSearch : result.search ? words.cannotSearch(result.search) : '')
          : words.saved,
      )
    } catch (err) {
      setProblem({ message: (err as Error).message })
    } finally {
      setBusy(false)
    }
  }
  const forget = async () => {
    try {
      show(await api<View>(language, '', { use, forget: true }))
    } catch (err) {
      setProblem({ message: (err as Error).message })
    }
  }

  return (
    <form
      className="settings"
      onSubmit={(e: FormEvent) => {
        e.preventDefault()
        if (complete && !busy) void save(false)
      }}>
      <div>
        <p className="settings-label">{words.protocol}</p>
        <SegmentedControl
          label={words.protocol}
          layout="fill"
          value={use}
          onChange={(p) => {
            setUse(p as Protocol)
            setProblem(null)
          }}>
          {(Object.keys(PROTOCOLS) as Protocol[]).map((p) => (
            <SegmentedControlItem key={p} value={p} label={PROTOCOLS[p].label} />
          ))}
        </SegmentedControl>
        <p className="settings-note">{words.protocolHint}</p>
      </div>

      <TextInput
        label={words.address}
        description={words.addressHint[use]}
        value={draft.baseURL}
        onChange={(baseURL) => change({ baseURL })}
        autoComplete="off"
        hasSpellCheck={false}
      />

      <div>
        <TextInput
          label={words.key}
          type="password"
          autoComplete="off"
          placeholder={saved ? (saved.from === 'env' ? words.keyFromEnv : words.keySaved)(saved.end) : words.noKey}
          value={draft.key}
          onChange={(key) => change({ key })}
        />
        {saved?.from === 'saved' ? (
          <p className="settings-note">
            <button type="button" onClick={forget}>
              {words.dropKey}
            </button>
          </p>
        ) : null}
      </div>

      <TextInput
        label={words.model}
        placeholder={words.modelHint}
        value={draft.model}
        onChange={(model) => change({ model })}
        autoComplete="off"
        hasSpellCheck={false}
      />

      <div>
        <p className="settings-label">{words.thinking}</p>
        <SegmentedControl
          label={words.thinking}
          layout="fill"
          value={draft.effort}
          onChange={(effort) => change({ effort })}>
          {efforts.map((value) => (
            <SegmentedControlItem key={value} value={value} label={words.efforts[value] ?? value} />
          ))}
        </SegmentedControl>
        <p className="settings-note">{words.thinkingHint}</p>
      </div>

      {view.search !== 'off' ? (
        <p className="settings-note">{view.search === 'ready' ? words.search.ready : words.search.missing}</p>
      ) : null}

      {problem ? <Banner status="error" title={problem.message} description={problem.reason} /> : null}

      <div className="settings-end">
        <p className="settings-note">{words.keptHere}</p>
        {problem?.canKeep ? (
          <Button label={words.saveAnyway} variant="secondary" isDisabled={busy} onClick={() => save(true)} />
        ) : null}
        <Button
          label={busy ? words.connecting : words.save}
          type="submit"
          variant="primary"
          isLoading={busy}
          isDisabled={!complete}
        />
      </div>
    </form>
  )
}
