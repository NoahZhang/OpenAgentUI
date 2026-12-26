import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { Dialog, DialogHeader } from '@astryxdesign/core/Dialog'
import { Link } from '@astryxdesign/core/Link'
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl'
import { TextInput } from '@astryxdesign/core/TextInput'
import { type FormEvent, useEffect, useState } from 'react'
import type { Language } from './language.tsx'
import { STANDALONE } from './port.ts'
import { SETTINGS_WORDS, type SettingsWords } from './settings-words.ts'
import './settings.css'

type Provider = 'deepseek' | 'claude' | 'other'

interface One {
  /** A key is there. Only its last characters ever get here. */
  key: { end: string; from: 'saved' | 'env' } | null
  model: string
  effort: string
  baseURL: string
}
interface View {
  use: Provider | null
  model: string | null
  /** Web search goes with the DeepSeek key, whichever model writes. */
  search: 'ready' | 'needs-key' | 'off'
  file: string
  providers: Record<Provider, One>
}
interface Draft {
  key: string
  model: string
  effort: string
  baseURL: string
}
type Result =
  | { ok: true; model: string; seconds: number /** 'ok', or what is wrong with it. */; search?: string }
  | { ok: false; message: string; reason?: string }

/** The usual names. Anything else can be typed in, because these change more often than this page. */
const ABOUT: Record<Provider, { label?: string; keys?: string; looks?: string; models: string[]; efforts: string[] }> =
  {
    deepseek: {
      label: 'DeepSeek',
      keys: 'https://platform.deepseek.com/api_keys',
      looks: 'sk-…',
      models: ['deepseek-flash', 'deepseek-v4-pro'],
      efforts: ['none', 'low', 'high', 'max'],
    },
    claude: {
      label: 'Claude',
      keys: 'https://platform.claude.com',
      looks: 'sk-ant-…',
      models: ['claude-sonnet-5-6', 'claude-opus-5-6', 'claude-haiku-5-5'],
      efforts: ['low', 'medium', 'high'],
    },
    other: { models: [], efforts: [] },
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
    <Dialog isOpen={open} onOpenChange={(o) => !o && onClose()} purpose="form" width="35rem" padding={0}>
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
  const [use, setUse] = useState<Provider>('deepseek')
  const [drafts, setDrafts] = useState<Record<Provider, Draft> | null>(null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<{ message: string; reason?: string; canKeep?: boolean } | null>(null)

  const show = (v: View) => {
    setView(v)
    const draft = (p: Provider): Draft => ({
      key: '',
      model: v.providers[p].model || ABOUT[p].models[0] || '',
      effort: v.providers[p].effort || 'low',
      baseURL: v.providers[p].baseURL,
    })
    setDrafts({ deepseek: draft('deepseek'), claude: draft('claude'), other: draft('other') })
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

  const about = ABOUT[use]
  const saved = view.providers[use].key
  const draft = drafts[use]
  const change = (part: Partial<Draft>) => {
    setDrafts({ ...drafts, [use]: { ...draft, ...part } })
    setProblem(null)
  }
  const form = {
    use,
    model: draft.model,
    ...(draft.key ? { key: draft.key } : {}),
    ...(use === 'other' ? { baseURL: draft.baseURL } : { effort: draft.effort }),
  }
  const moved = use === 'other' && draft.baseURL.trim() !== view.providers.other.baseURL
  const keyThere = Boolean(saved && !moved)
  const complete = Boolean(
    draft.model.trim() && (use === 'other' ? draft.baseURL.trim() : draft.key.trim() || keyThere),
  )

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
      <SegmentedControl
        label={words.who}
        layout="fill"
        value={use}
        onChange={(v) => {
          setUse(v as Provider)
          setProblem(null)
        }}>
        {(Object.keys(ABOUT) as Provider[]).map((p) => (
          <SegmentedControlItem key={p} value={p} label={ABOUT[p].label ?? words.others} />
        ))}
      </SegmentedControl>

      {use === 'other' ? (
        <TextInput
          label={words.address}
          description={words.addressHint}
          placeholder="http://localhost:11434/v1"
          value={draft.baseURL}
          onChange={(baseURL) => change({ baseURL })}
          autoComplete="off"
          hasSpellCheck={false}
        />
      ) : null}

      <div>
        <TextInput
          label={words.key}
          type="password"
          isOptional={use === 'other'}
          autoComplete="off"
          placeholder={
            keyThere
              ? (saved!.from === 'env' ? words.keyFromEnv : words.keySaved)(saved!.end)
              : (about.looks ?? words.noKey)
          }
          value={draft.key}
          onChange={(key) => change({ key })}
        />
        <p className="settings-note">
          {about.keys ? (
            <Link href={about.keys} target="_blank" isExternalLink>
              {words.getKey(about.label!)}
            </Link>
          ) : null}
          {keyThere && saved!.from === 'saved' ? (
            <button type="button" onClick={forget}>
              {words.dropKey}
            </button>
          ) : null}
        </p>
      </div>

      <div>
        <TextInput
          label={words.model}
          value={draft.model}
          onChange={(model) => change({ model })}
          autoComplete="off"
          hasSpellCheck={false}
          placeholder={use === 'other' ? words.modelHint : ''}
        />
        {about.models.length ? (
          <div className="settings-picks" role="group" aria-label={words.usual}>
            {about.models.map((name) => (
              <button
                key={name}
                type="button"
                aria-pressed={draft.model === name}
                onClick={() => change({ model: name })}>
                {name} <span>{words.notes[name]}</span>
              </button>
            ))}
          </div>
        ) : null}
      </div>

      {about.efforts.length ? (
        <div>
          <p className="settings-label">{words.thinking}</p>
          <SegmentedControl
            label={words.thinking}
            layout="fill"
            value={draft.effort}
            onChange={(effort) => change({ effort })}>
            {about.efforts.map((value) => (
              <SegmentedControlItem key={value} value={value} label={words.efforts[value]} />
            ))}
          </SegmentedControl>
          <p className="settings-note">{words.thinkingHint}</p>
        </div>
      ) : null}

      {view.search !== 'off' ? (
        <p className="settings-note">
          {use === 'deepseek' ? words.search.here : view.search === 'ready' ? words.search.ready : words.search.missing}
        </p>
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
