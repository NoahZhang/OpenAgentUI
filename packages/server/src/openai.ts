import { type Piece, runTool, type Writer, WriterError } from '@openagentui/core'
import { post } from './http.ts'
import { serviceWords } from './words.ts'

export interface OpenAIOptions {
  /** The address of the service: the part before /chat/completions. That of OpenAI by default. */
  baseURL?: string
  /** What the service calls it. */
  model: string
  /** Leave out for a service that asks for none, such as one on your own machine. */
  key?: string
  /**
   * How much the model thinks before it writes, such as 'none', 'low' or 'high'. Less gets the
   * first words on screen sooner. Not every service knows this, so nothing is sent if you leave it out.
   */
  effort?: string
  /** Sent along with every request, for whatever else this service knows: { temperature: 0.3 }. */
  extra?: Record<string, unknown>
  /** Of the messages people get when something goes wrong. "en" by default. */
  language?: string
}

/** After this many rounds of looking things up, it has to write. */
const ROUNDS = 8

/** Writes with any service that speaks the OpenAI protocol, by which everybody means chat completions. */
export function openaiWriter(options: OpenAIOptions): Writer {
  const words = serviceWords(options.language)
  // People also copy the whole address.
  const base = (options.baseURL || 'https://api.openai.com/v1').replace(/\/+$/, '').replace(/\/chat\/completions$/, '')
  return async function* ({ system, turns, signal, tools = [] }) {
    const messages: object[] = [{ role: 'system', content: system }, ...turns]
    const offer = tools.map((t) => ({
      type: 'function',
      function: { name: t.name, description: t.description, parameters: t.input },
    }))
    for (let round = 0; ; round++) {
      const last = round >= ROUNDS
      const response = await post(`${base}/chat/completions`, {
        key: options.key,
        body: {
          ...options.extra,
          ...(options.effort ? { reasoning_effort: options.effort } : {}),
          model: options.model,
          messages,
          stream: true,
          ...(offer.length ? { tools: offer, ...(last ? { tool_choice: 'none' } : {}) } : {}),
        },
        trouble: words,
        signal,
      }).catch((err) => {
        const unable = offer.length > 0 && err instanceof WriterError && /^Error: 4\d\d .*tool/i.test(String(err.cause))
        throw unable ? new WriterError(words.tools, { cause: err.cause }) : err
      })
      const apart = thinkingApart()
      const said = { content: '', reasoning_content: '' }
      const calls: { id: string; type: 'function'; function: { name: string; arguments: string } }[] = []
      let end: string | null = null
      try {
        for await (const chunk of events(response.body!)) {
          const choice = chunk.choices?.[0]
          const delta = choice?.delta ?? {}
          said.content += delta.content ?? ''
          said.reasoning_content += delta.reasoning_content ?? ''
          // The protocol has no word for thinking. Services use one of these two, or both with the same in them.
          const thought = delta.reasoning_content || delta.reasoning
          if (thought && typeof thought === 'string') yield { thought }
          if (delta.content) yield* apart(delta.content)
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

/** Models served at home often put their thinking into the text, between <think> and </think>. */
function thinkingApart(): (part: string) => Piece[] {
  const [open, close] = ['<think>', '</think>']
  let state: 'start' | 'thinking' | 'text' = 'start'
  let held = ''
  return (part) => {
    if (state === 'text') return [part]
    held += part
    if (state === 'start') {
      const start = held.trimStart()
      if (open.startsWith(start)) return [] // too early to tell
      state = start.startsWith(open) ? 'thinking' : 'text'
      if (state === 'text') return [held]
      held = start.slice(open.length)
    }
    const end = held.indexOf(close)
    let cut = end < 0 ? Math.max(0, held.length - close.length + 1) : end
    if (end < 0) while (!close.startsWith(held.slice(cut))) cut++ // half of </think> waits for the rest of it
    const thought = held.slice(0, cut)
    held = held.slice(cut)
    const pieces: Piece[] = thought ? [{ thought }] : []
    if (end < 0) return pieces
    state = 'text'
    const text = held.slice(close.length).trimStart()
    return text ? [...pieces, text] : pieces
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
