/**
 * A stand-in for the ontology platform, so that everything can be tried and tested without one.
 *   node server/mock-mcp.ts                  http://127.0.0.1:8790/mcp
 *   node server/mock-mcp.ts --stdio          on standard input and output
 *   node server/mock-mcp.ts --language zh-CN with labels and names in Chinese
 */

import { createServer } from 'node:http'
import { localhostHostValidation, localhostOriginValidation, toNodeHandler } from '@modelcontextprotocol/node'
import { createMcpHandler, McpServer } from '@modelcontextprotocol/server'
import { serveStdio } from '@modelcontextprotocol/server/stdio'
import * as z from 'zod/v4'
import { sampleCity } from '../shared/sample/data.ts'

const asked = process.argv.indexOf('--language')
const city = sampleCity(asked > 0 ? process.argv[asked + 1] : 'en')

function platform(): McpServer {
  const server = new McpServer({ name: 'sample-ontology', version: '1.0.0' })
  const answer = (value: Record<string, unknown>) => ({
    structuredContent: value,
    content: [{ type: 'text' as const, text: JSON.stringify(value) }],
  })
  server.registerTool(
    'describe_ontology',
    {
      description: 'Lists the object types with their properties, units and possible values',
      inputSchema: z.object({}),
    },
    async () => answer(city.ontology as never),
  )
  server.registerTool(
    'query_objects',
    {
      description:
        'Reads objects of a type. where compares for equality only, with one value or several; sort is the name of a property, with a - in front for the largest first',
      inputSchema: z.object({
        type: z.string(),
        where: z.record(z.string(), z.unknown()).optional(),
        sort: z.string().optional(),
        limit: z.number().int().min(1).max(5000).optional(),
      }),
    },
    async ({ type, ...q }) => {
      try {
        return answer({ rows: city.query(type, q) })
      } catch (err) {
        return {
          isError: true,
          content: [{ type: 'text' as const, text: err instanceof Error ? err.message : String(err) }],
        }
      }
    },
  )
  return server
}

if (process.argv.includes('--stdio')) serveStdio(platform)
else {
  const handle = toNodeHandler(createMcpHandler(platform))
  const [host, origin] = [localhostHostValidation(), localhostOriginValidation()]
  const port = Number(process.env.MOCK_MCP_PORT || 8790)
  createServer((request, response) => {
    if (host(request, response) && origin(request, response)) void handle(request, response)
  }).listen(port, '127.0.0.1', () => console.log(`Sample ontology platform: http://127.0.0.1:${port}/mcp`))
}
