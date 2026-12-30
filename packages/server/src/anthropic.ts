import Anthropic from '@anthropic-ai/sdk'
import { runTool, type Writer, WriterError } from '@openagentui/core'
import { type ServiceWords, serviceWords } from './words.ts'

export interface AnthropicOptions {
  /** The address of the service: the part before /v1/messages. That of Anthropic by default. */
  baseURL?: string
  /** What the service calls it. */
  model: string
  /** Leave out for a service that asks for none, such as one on your own machine. */
  key?: string
  /**
   * How much the model thinks before and while it writes, such as 'low' or 'high'. Less gets the
   * first words on screen sooner. Not every service knows this, so nothing is sent if you leave it out.
   */
  effort?: string
  /** The most it may write. Thinking counts towards this as well. */
  maxTokens?: number
  /** Takes the place of address and key, for settings of the SDK that are not covered here. */
  client?: Anthropic
  /** Of the messages people get when something goes wrong. "en" by default. */
  language?: string
}

/** After this many rounds of looking things up, it has to write. */
const ROUNDS = 8

/**
 * Whether to ask for the text of the thinking, by address and model. Some models think and do not show it until they
 * are asked. Nobody is asked before that was seen: another one might only then begin to think, or not know the question.
 */
const asks = new Map<string, boolean>()

/** Writes with any service that speaks the Anthropic protocol. The instructions are the same every time, so they are cached. */
export function anthropicWriter(options: AnthropicOptions): Writer {
  const client =
    options.client ??
    new Anthropic({
      // People also copy the whole address.
      baseURL: (options.baseURL || 'https://api.anthropic.com').replace(/\/+$/, '').replace(/\/v1(\/messages)?$/, ''),
      // Left without a key, the SDK looks for one on this computer, and that belongs to some other address.
      apiKey: options.key || 'none',
      ...(options.key ? {} : { defaultHeaders: { Authorization: null } }),
    })
  const words = serviceWords(options.language)
  const service = `${client.baseURL} ${options.model}`
  return async function* ({ system, turns, signal, tools = [] }) {
    const messages: Anthropic.MessageParam[] = [...turns]
    const offer = tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.input }))
    try {
      for (let round = 0; ; round++) {
        const last = round >= ROUNDS
        const asking = asks.get(service) === true
        const stream = client.messages.stream(
          {
            model: options.model,
            max_tokens: options.maxTokens ?? 16_000,
            ...(options.effort ? { output_config: { effort: options.effort as Effort } } : {}),
            ...(asking ? { thinking: { type: 'adaptive' as const, display: 'summarized' as const } } : {}),
            system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
            messages,
            ...(offer.length ? { tools: offer, ...(last ? { tool_choice: { type: 'none' as const } } : {}) } : {}),
          },
          { signal },
        )
        let reason: string | null = null
        let thinks = false
        let shown: number | undefined // the last block of thinking with something to read in it
        try {
          for await (const event of stream) {
            if (event.type === 'message_delta') reason = event.delta.stop_reason ?? reason
            else if (event.type === 'content_block_start') thinks ||= event.content_block.type === 'thinking'
            else if (event.type !== 'content_block_delta') continue
            else if (event.delta.type === 'text_delta') yield event.delta.text
            else if (event.delta.type === 'thinking_delta' && event.delta.thinking) {
              const another = shown !== undefined && shown !== event.index
              shown = event.index
              yield { thought: (another ? '\n\n' : '') + event.delta.thinking }
            }
          }
        } catch (err) {
          if (!asking || !(err instanceof Anthropic.APIError && (err.status === 400 || err.status === 422))) throw err
          asks.set(service, false) // it does not know the question after all
          round--
          continue
        }
        if (thinks && shown === undefined && !asks.has(service)) asks.set(service, true)
        if (reason === 'refusal') throw new WriterError(words.refused)
        if (reason === 'max_tokens') return 'truncated'
        if (reason !== 'tool_use' || last) return

        // It wants to look something up first. Its thinking goes back with the calls, as it came.
        const { content } = await stream.finalMessage()
        const calls = content.filter((b) => b.type === 'tool_use')
        messages.push({ role: 'assistant', content })
        messages.push({
          role: 'user',
          content: await Promise.all(
            calls.map(async (c) => ({
              type: 'tool_result' as const,
              tool_use_id: c.id,
              content: await runTool(tools, c.name, c.input, signal),
            })),
          ),
        })
      }
    } catch (err) {
      if (signal.aborted || err instanceof WriterError) throw err
      const message = told(err, words, offer.length > 0)
      throw message ? new WriterError(message, { cause: err }) : err
    }
  }
}

type Effort = NonNullable<Anthropic.OutputConfig['effort']>

/** What to tell people, or nothing if the service has no part in it. */
function told(err: unknown, words: ServiceWords, tools: boolean): string | undefined {
  if (!(err instanceof Anthropic.AnthropicError)) return undefined
  if (err instanceof Anthropic.APIConnectionError) return words.offline
  if (!(err instanceof Anthropic.APIError)) return err.cause ? words.offline : undefined // the line went dead half-way
  const status = err.status ?? 500 // it began to answer, and then gave up
  if (status === 401 || status === 403) return words.key
  if (status === 402) return words.balance
  if (status === 429 || status >= 500) return words.busy
  return tools && /tool/i.test(err.message) ? words.tools : words.request
}
