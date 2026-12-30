import { createServer } from 'node:http'
import { Conversation, defineCatalog, systemPrompt } from '@openagentui/core'
import { checkInThread, openaiWriter, serveConversation } from '@openagentui/server'
import { createServer as createVite } from 'vite'
import { catalog } from './catalog.ts'

/** Stands in for a database. */
const BOOKS = [
  { title: 'The Salt Road', kind: 'novel', sold: 214, rating: 4.6 },
  { title: 'A Short History of Rain', kind: 'history', sold: 167, rating: 4.2 },
  { title: 'How Bridges Stand', kind: 'science', sold: 98, rating: 4.8 },
  { title: 'Letters to a Lighthouse', kind: 'novel', sold: 71, rating: 3.9 },
]

const { MODEL_NAME, MODEL_BASE_URL, MODEL_API_KEY } = process.env
const chat = new Conversation({
  mode: 'chat',
  catalog,
  system: systemPrompt({
    mode: 'chat',
    catalog: defineCatalog(catalog),
    purpose: 'The people who run a small bookshop ask here.',
  }),
  read: async (_source, params) => {
    const { kind } = params as { kind?: string }
    return kind ? BOOKS.filter((b) => b.kind === kind) : BOOKS
  },
  // Without a model, only the prepared question is answered.
  write: MODEL_NAME ? openaiWriter({ model: MODEL_NAME, baseURL: MODEL_BASE_URL, key: MODEL_API_KEY }) : undefined,
  // In a thread of its own, so that a program that never ends holds up nobody.
  check: checkInThread,
  prepared: [
    {
      id: 'best',
      ask: 'Which book sells best?',
      answer: `<script>
const books = useData('Books').sort((a, b) => b.sold - a.sold)
const best = books[0]
const [copies, setCopies] = useState(20)
</script>

**{best.title}**, with {best.sold} copies this year.

<Stars value={best.rating} />

<Chart type="bar" data={books} x="title" y="sold" height="sm" />

<Row>
  <Slider label="Copies" value={copies} min={5} max={100} step={5} onChange={setCopies} />
  <Button onClick={() => dispatch('order', { title: best.title, copies })}>Order {copies} more</Button>
</Row>
`,
    },
  ],
})

const server = createServer((request, response) => vite.middlewares(request, response))
const vite = await createVite({ root: import.meta.dirname, server: { middlewareMode: true, hmr: { server } } })
serveConversation(server, { conversation: chat })
const port = Number(process.env.PORT ?? 5180)
server.listen(port, '127.0.0.1', () => console.log(`http://localhost:${port}`))
