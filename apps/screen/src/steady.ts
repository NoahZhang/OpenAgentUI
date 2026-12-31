import type { ConversationEvent, ConversationPort, Mode, ProgramOp, Step } from '@openagentui/core'
import { checkPlaces, hasScene } from '../shared/places.ts'

/**
 * The same conversation, for a screen that hangs there for weeks.
 *
 * A new picture only shows once there is something in its scene. Until then the last one stays.
 * Otherwise the map would be gone with the first words of every answer, only to be made anew a
 * few seconds later.
 *
 * And when the connection was lost, what is on screen stays, too. Usually that means starting from
 * scratch. `back` hears when it is there again, as an answer may have got lost on the way.
 */
export function steady(port: ConversationPort, back: () => void = () => {}): ConversationPort {
  return {
    join(listen) {
      /** As much of the program as there is. */
      let program: ProgramOp[] = []
      let version = 0
      let held = false
      const release = () => {
        if (held) listen({ t: 'program', ops: program, fresh: true, version })
        held = false
      }
      let steps: Step[] = []
      let mode: Mode | undefined
      /** What the server is there for. When that is something else, nothing on screen counts any more. */
      let about: string | undefined
      return port.join((e) => {
        switch (e.t) {
          case 'hello': {
            held = false
            const before = steps
            const known = about
            steps = e.steps
            mode = e.mode
            about = JSON.stringify([mode, e.app])
            if (known !== about || !before.length || !steps.length) {
              program = []
              return listen(e)
            }
            listen({ t: 'update', open: e.open, ...(e.app === undefined ? {} : { app: e.app }) })
            for (const missed of since(before, e)) listen(missed)
            return back()
          }
          case 'update':
            about = JSON.stringify([mode, e.app])
            return listen(e)
          case 'begin':
            held = false
            program = []
            return listen(e)
          case 'finish':
            release() // whatever came of it, there will not be more
            steps = e.last ? [...steps.slice(0, e.count - 1), e.last] : []
            return listen(e)
          case 'program': {
            const again = e.fresh && JSON.stringify(e.ops) === JSON.stringify(program)
            if (again && !held) return
            program = e.fresh ? [...e.ops] : program.concat(e.ops)
            version = e.version
            const whole = e.ops.some((op) => op.op === 'end')
            // Every screen looks at this, and the one that wrote it gets a chance to repair it.
            if (whole) port.problems(checkPlaces(program), version)
            if (!e.fresh && !held) return listen(e)
            held = true
            if (whole || hasScene(program)) release()
            return
          }
          default:
            return listen(e)
        }
      })
    },
    ask: (...given) => port.ask(...given),
    stop: () => port.stop(),
    undo: () => port.undo(),
    retry: (...given) => port.retry(...given),
    edit: (...given) => port.edit(...given),
    change: (...given) => port.change(...given),
    query: (...given) => port.query(...given),
    problems: (...given) => port.problems(...given),
  }
}

/** What happened to the steps in the meantime, in the words in which a screen would have heard of it. */
function since(before: Step[], { steps, hints }: Extract<ConversationEvent, { t: 'hello' }>): ConversationEvent[] {
  const other = steps.findIndex((step, i) => step.ask !== before[i]?.ask || step.source !== before[i]?.source)
  // Nothing new is worth saying as well: it takes back that the connection was lost.
  const from = other < 0 ? steps.length - 1 : other
  return steps.slice(from).map((last, i) => ({ t: 'finish', count: from + i + 1, last, hints }))
}
