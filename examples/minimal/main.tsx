import '@astryxdesign/core/reset.css'
import '@astryxdesign/core/astryx.css'
import '@astryxdesign/theme-neutral/theme.css'
import '@openagentui/react/style.css'
import { Button } from '@astryxdesign/core/Button'
import { TextInput } from '@astryxdesign/core/TextInput'
import { Theme } from '@astryxdesign/core/theme'
import { neutralTheme } from '@astryxdesign/theme-neutral/built'
import { RemoteConversation } from '@openagentui/core'
import { LiveSurface, useChat } from '@openagentui/react'
import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import { catalog } from './catalog.ts'

const connection = new RemoteConversation(new URL('/ws', location.href.replace(/^http/, 'ws')))

/** How our own component looks. */
const parts = {
  Stars: ({ value }: { value: number }) => (
    <span role="img" aria-label={`${value} of 5`}>
      {'★'.repeat(Math.round(value)).padEnd(5, '☆')}
    </span>
  ),
}

function App() {
  const [text, setText] = useState('')
  const [ordered, setOrdered] = useState('')
  const chat = useChat(connection, {
    catalog,
    // The interface can only ask. What happens is decided here.
    onAction: (name, params) => {
      const { title, copies } = params as { title: string; copies: number }
      if (name === 'order' && confirm(`Order ${copies} copies of ${title}?`)) setOrdered(`${copies} × ${title}`)
    },
  })
  const ask = (question: string) => {
    chat.ask(question)
    setText('')
  }
  return (
    <main>
      {chat.messages.map((m) => (
        <article key={`${m.number} ${m.ask}`}>
          <h2>{m.ask}</h2>
          <LiveSurface surface={m.surface} parts={parts} />
          {m.failed}
        </article>
      ))}
      <p role="status">{chat.doing ?? chat.notice ?? (ordered && `Ordered: ${ordered}`)}</p>
      {chat.hints.map((h) => (
        <Button key={h.ask} label={h.ask} onClick={() => ask(h.ask)} />
      ))}
      <form
        onSubmit={(e) => {
          e.preventDefault()
          ask(text)
        }}>
        <TextInput label="Your question" value={text} onChange={setText} width="100%" />
        <Button label="Ask" type="submit" variant="primary" />
      </form>
    </main>
  )
}

createRoot(document.getElementById('app')!).render(
  <Theme theme={neutralTheme}>
    <App />
  </Theme>,
)
