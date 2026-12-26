import { Client, SSEClientTransport, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio'
import * as z from 'zod/v4'
import type { ObjectQuery, Ontology } from '../shared/ontology.ts'

/** What this app needs from an ontology platform. Everything about MCP stays behind this. */
export interface OntologySource {
  describe(): Promise<Ontology>
  query(type: string, q: ObjectQuery): Promise<Record<string, unknown>[]>
  close(): Promise<void>
}

export interface OntologyOptions {
  /** Either an address … */
  url?: string
  token?: string
  /** … or a program that speaks MCP on its standard input and output. */
  command?: { command: string; args: string[] }
  describeTool: string
  queryTool: string
  timeout?: number
}

const FIELD = z.object({
  type: z.enum(['string', 'number', 'boolean', 'string[]', 'number[]']),
  label: z.string().optional(),
  unit: z.string().optional(),
  values: z.array(z.string()).optional(),
})
const ONTOLOGY = z.object({
  name: z.string().default('Ontology'),
  language: z.string().optional(),
  types: z
    .array(
      z.object({
        name: z.string().regex(/^[\p{L}_][\p{L}\p{N}_]*$/u),
        label: z.string(),
        desc: z.string().default(''),
        properties: z.record(z.string(), FIELD),
      }),
    )
    .min(1),
})

/**
 * Two tools are expected, by whatever names:
 *   describe()                        -> { name, types: [{ name, label, desc, properties }] }
 *   query({ type, where, sort, limit }) -> { rows: [...] }
 * A platform with another shape is adapted here, in `toOntology` and `toRows`, and nowhere else.
 */
export async function connectOntology(o: OntologyOptions): Promise<OntologySource> {
  let client = await connect(o)
  let again: Promise<Client> | null = null

  const call = async (name: string, args: Record<string, unknown>) => {
    const run = (c: Client) => c.callTool({ name, arguments: args }, { timeout: o.timeout ?? 20_000 })
    try {
      return payload(await run(client))
    } catch (err) {
      if (err instanceof ToolError) throw err
      // A platform that restarted has forgotten us. Say hello again, once.
      again ??= connect(o).finally(() => (again = null))
      const old = client
      client = await again
      if (old !== client) void old.close().catch(() => {})
      return payload(await run(client))
    }
  }

  return {
    describe: async () => toOntology(await call(o.describeTool, {})),
    query: async (type, q) => toRows(await call(o.queryTool, { type, ...q })),
    close: () => client.close(),
  }
}

async function connect(o: OntologyOptions): Promise<Client> {
  const over = async (transport: Parameters<Client['connect']>[0]) => {
    const client = new Client({ name: 'openagentui-city', version: '0.1.0' })
    try {
      await client.connect(transport)
      return client
    } catch (err) {
      // A transport that failed to connect would otherwise keep trying in the background for ever.
      await transport.close().catch(() => {})
      throw err
    }
  }
  if (!o.url) return over(new StdioClientTransport({ ...o.command!, stderr: 'inherit' }))
  const url = new URL(o.url)
  const requestInit = o.token ? { headers: { Authorization: `Bearer ${o.token}` } } : undefined
  try {
    return await over(new StreamableHTTPClientTransport(url, { requestInit }))
  } catch (first) {
    // Older servers only offer the event-stream transport.
    try {
      return await over(new SSEClientTransport(url, { requestInit }))
    } catch {
      throw new Error(
        `The ontology platform at ${url.origin}${url.pathname} cannot be reached: ${first instanceof Error ? first.message : first}`,
        { cause: first },
      )
    }
  }
}

/** The tool ran and said no. Trying again would not help. */
class ToolError extends Error {}

type ToolResult = Awaited<ReturnType<Client['callTool']>>
function payload(r: ToolResult): unknown {
  const text = (r.content ?? []).map((c) => (c.type === 'text' ? c.text : '')).join('')
  if (r.isError) throw new ToolError(text.slice(0, 300) || 'The ontology platform gave no reason')
  if (r.structuredContent !== undefined) return r.structuredContent
  try {
    return JSON.parse(text)
  } catch {
    throw new ToolError('The ontology platform did not answer with JSON')
  }
}

function toOntology(value: unknown): Ontology {
  const r = ONTOLOGY.safeParse(value)
  if (r.success) return r.data
  throw new Error(`The description of the ontology has the wrong shape: ${z.prettifyError(r.error)}`)
}

function toRows(value: unknown): Record<string, unknown>[] {
  const rows = Array.isArray(value)
    ? value
    : ['rows', 'objects', 'items', 'data']
        .map((k) => (value as Record<string, unknown> | null)?.[k])
        .find(Array.isArray)
  if (!rows) throw new ToolError('The ontology platform did not answer with a list of objects')
  return rows.filter((r): r is Record<string, unknown> => typeof r === 'object' && r !== null)
}
