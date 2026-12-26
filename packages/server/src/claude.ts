import Anthropic from '@anthropic-ai/sdk'
import { runTool, type Writer, WriterError } from '@openagentui/core'
import { serviceWords } from './words.ts'

export interface ClaudeOptions {
  model?: string
  /** How much the model thinks before and while it writes. Low gets the first words on screen soonest. */
  effort?: 'low' | 'medium' | 'high'
  /** Thinking counts towards this as well. */
  maxTokens?: number
  /** Reads ANTHROPIC_API_KEY from the environment unless you pass your own. */
  key?: string
  /** Another address, such as a gateway of your company. */
  baseURL?: string
  /** For settings of the SDK that are not covered here. */
  client?: Anthropic
  /** Of the messages people get when something goes wrong. "en" by default. */
  language?: string
}

/** After this many rounds of looking things up, it has to write. */
const ROUNDS = 8

/** Writes with Claude. The instructions are the same every time, so they are cached. */
export function claudeWriter(options: ClaudeOptions = {}): Writer {
  const client =
    options.client ??
    new Anthropic({
      ...(options.key ? { apiKey: options.key, authToken: null } : {}),
      ...(options.baseURL ? { baseURL: options.baseURL } : {}),
    })
  const words = serviceWords(options.language)
  return async function* ({ system, turns, signal, tools = [] }) {
    const messages: Anthropic.MessageParam[] = [...turns]
    const offer = tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.input }))
    try {
      for (let round = 0; ; round++) {
        const last = round >= ROUNDS
        const stream = client.messages.stream(
          {
            model: options.model ?? 'claude-sonnet-5-6',
            max_tokens: options.maxTokens ?? 16_000,
            output_config: { effort: options.effort ?? 'low' },
            system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
            messages,
            ...(offer.length ? { tools: offer, ...(last ? { tool_choice: { type: 'none' as const } } : {}) } : {}),
          },
          { signal },
        )
        let reason: string | null = null
        for await (const event of stream) {
          if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') yield event.delta.text
          else if (event.type === 'message_delta') reason = event.delta.stop_reason ?? reason
        }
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
      if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError)
        throw new WriterError(words.key('Claude'), { cause: err })
      if (err instanceof Anthropic.RateLimitError || (err instanceof Anthropic.APIError && Number(err.status) >= 500))
        throw new WriterError(words.busy, { cause: err })
      if (err instanceof Anthropic.APIConnectionError) throw new WriterError(words.offline, { cause: err })
      throw err
    }
  }
}
