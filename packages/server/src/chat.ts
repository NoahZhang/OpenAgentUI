import { runTool, type Writer, WriterError } from '@openagentui/core'
import { post, type Trouble } from './http.ts'
import { serviceWords } from './words.ts'

export interface ChatOptions {
  /** Where the service is: the address before /chat/completions. */
  baseURL: string
  model: string
  /** Leave out for a service that asks for none, such as one on your own machine. */
  key?: string
  /** Sent along with every request, for whatever else this service knows: { temperature: 0.3 }. */
  extra?: Record<string, unknown>
  /** What people call the service, for messages. */
  service?: string
  /** Of the messages people get when something goes wrong. "en" by default. */
  language?: string
}

/** After this many rounds of looking things up, it has to write. */
const ROUNDS = 8

/**
 * Writes with any service that speaks the chat-completions format: DeepSeek, Qwen, GLM,
 * and models served by vLLM or Ollama.
 */
export function chatWriter(options: ChatOptions): Writer {
  const words = serviceWords(options.language)
  const service = options.service ?? options.model
  const trouble: Trouble = {
    key: words.key(service),
    balance: words.balance(service),
    request: words.request,
    busy: words.busy,
    offline: words.offline,
  }
  const url = `${options.baseURL.replace(/\/+$/, '')}/chat/completions`
  return async function* ({ system, turns, signal, tools = [] }) {
    const messages: object[] = [{ role: 'system', content: system }, ...turns]
    const offer = tools.map((t) => ({
      type: 'function',
      function: { name: t.name, description: t.description, parameters: t.input },
    }))
    for (let round = 0; ; round++) {
      const last = round >= ROUNDS
      const response = await post(url, {
        key: options.key,
        body: {
          ...options.extra,
          model: options.model,
          messages,
          stream: true,
          ...(offer.length ? { tools: offer, ...(last ? { tool_choice: 'none' } : {}) } : {}),
        },
        trouble,
        signal,
      }).catch((err) => {
        const unable = offer.length > 0 && err instanceof WriterError && /^Error: 4\d\d .*tool/i.test(String(err.cause))
        throw unable ? new WriterError(words.tools, { cause: err.cause }) : err
      })
      const spoken = withoutThinking()
      const said = { content: '', reasoning_content: '' }
      const calls: { id: string; type: 'function'; function: { name: string; arguments: string } }[] = []
      let end: string | null = null
      try {
        for await (const chunk of events(response.body!)) {
          const choice = chunk.choices?.[0]
          const delta = choice?.delta ?? {}
          said.content += delta.content ?? ''
          said.reasoning_content += delta.reasoning_content ?? '' // not for the screen
          const text = delta.content ? spoken(delta.content) : ''
          if (text) yield text
          for (const part of delta.tool_calls ?? []) {
            // The name comes first, then the arguments bit by bit. Not everyone numbers their calls.
            const at = part.index ?? (part.function?.name ? calls.length : Math.max(0, calls.length - 1))
            const call = (calls[at] ??= { id: '', type: 'function', function: { name: '', arguments: '' } })
            call.id ||= part.id ?? ''
            call.function.name ||= part.function?.name ?? ''
            call.function.arguments += part.function?.arguments ?? ''
          }
          end = choice?.finish_reason ?? end
          if (chunk.error) throw new WriterError(words.busy, { cause: chunk.error })
        }
      } catch (err) {
        if (signal.aborted || err instanceof WriterError) throw err
        throw new WriterError(words.offline, { cause: err }) // the line went dead half-way
      }
      if (end === 'length') return 'truncated'
      if (end === 'content_filter') throw new WriterError(words.refused)
      if (end === 'insufficient_system_resource' || end === 'aborted') throw new WriterError(words.busy)
      const asked = calls.filter((c) => c?.function.name)
      if (asked.length === 0 || last) return

      asked.forEach((c, i) => (c.id ||= `call_${round}_${i}`))
      // Whoever sends its thinking wants it back together with the calls.
      messages.push({
        role: 'assistant',
        content: said.content,
        ...(said.reasoning_content ? { reasoning_content: said.reasoning_content } : {}),
        tool_calls: asked,
      })
      messages.push(
        ...(await Promise.all(
          asked.map(async (c) => ({
            role: 'tool',
            tool_call_id: c.id,
            content: await runTool(tools, c.function.name, c.function.arguments, signal),
          })),
        )),
      )
    }
  }
}

export interface DeepSeekOptions {
  /** deepseek-flash by default. */
  model?: string
  /** How much it thinks before it writes. 'none' gets the first words on screen soonest. */
  effort?: 'none' | 'low' | 'high' | 'max'
  /** Reads DEEPSEEK_API_KEY from the environment unless you pass your own. */
  key?: string
  /** Another address, for a DeepSeek model you serve yourself. */
  baseURL?: string
  /** Of the messages people get when something goes wrong. "en" by default. */
  language?: string
}

/**
 * Writes with DeepSeek. The instructions are the same every time, and DeepSeek caches them by
 * itself. To let it search the web, give the conversation a `search`, see deepseekSearch().
 */
export function deepseekWriter(options: DeepSeekOptions = {}): Writer {
  return chatWriter({
    baseURL: options.baseURL ?? 'https://api.deepseek.com',
    model: options.model ?? 'deepseek-flash',
    key: options.key ?? process.env.DEEPSEEK_API_KEY,
    // Whoever serves the model themselves knows whether it takes this.
    extra: options.effort || !options.baseURL ? { reasoning_effort: options.effort ?? 'low' } : {},
    service: 'DeepSeek',
    language: options.language,
  })
}

/** Models served at home often put their thinking into the text, between <think> and </think>. */
function withoutThinking(): (part: string) => string {
  let state: 'start' | 'thinking' | 'text' = 'start'
  let held = ''
  return (part) => {
    if (state === 'text') return part
    held += part
    if (state === 'start') {
      const start = held.trimStart()
      if ('<think>'.startsWith(start)) return '' // too early to tell
      state = start.startsWith('<think>') ? 'thinking' : 'text'
      if (state === 'text') return held
    }
    const end = held.indexOf('</think>')
    if (end < 0) return ''
    state = 'text'
    return held.slice(end + '</think>'.length).trimStart()
  }
}

/** Server-sent events, one JSON object each. Blank lines and comments only keep the line open. */
async function* events(body: ReadableStream<Uint8Array>): AsyncGenerator<any> {
  for await (const line of lines(body)) {
    if (!line.startsWith('data:')) continue
    const data = line.slice(5).trim()
    if (data === '[DONE]') return
    if (data) yield JSON.parse(data)
  }
}

async function* lines(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const decoder = new TextDecoder()
  let rest = ''
  for await (const bytes of body as unknown as AsyncIterable<Uint8Array>) {
    const parts = (rest + decoder.decode(bytes, { stream: true })).split('\n')
    rest = parts.pop()!
    yield* parts
  }
  if (rest) yield rest // not everyone ends the last line
}
