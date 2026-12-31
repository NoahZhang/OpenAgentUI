import { type Json, type Step, stableJson } from '@openagentui/core'
import type { Screen } from '@openagentui/react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { inTurn, type Picture, pictureOf, type Shelf, type State } from '../../../examples/city/shared/shelf.ts'
import { drawn, sleep } from './wait.ts'

/**
 * While nobody is there, the pictures that are kept on a screen take turns. That is up to each page: nothing of it gets
 * into the history, and whoever looks at the same screen elsewhere is not disturbed. When somebody comes, the picture
 * that is there stays. As soon as they do something with it, it becomes the picture of the screen, for everybody.
 */
export interface Rounds {
  /** What this page shows instead of the picture of the screen. */
  picture: Picture | null
  /** Those that take turns and which of them is there, while they do. `since` is on the clock of performance.now(). */
  turn: { list: readonly Picture[]; at: number; since: number } | null
  /** On the way from one to the next: what is around the scene goes, or all of it. */
  turning: 'around' | 'all' | null
  /** Makes what is here the picture of the screen, before anything is done to it. */
  settle(): Promise<void>
  /** Back to the picture of the screen. */
  back(): void
  /** The screen has got another picture, and it may be the one it had before. */
  end(): void
  /** Something has happened in this one. It comes at once, and while they take turns, they go on from there. */
  visit(id: string): void
}

/** Milliseconds for panels to go before the next picture, the same as in shelf.css. */
const FADE = 380
/** For how long to wait for data that the kept picture did not know of. */
const PATIENCE = 1500
/** Seconds before trying again when there is no data for the next one, such as after the connection was lost. */
const AGAIN = 5

/** What comes after this one, without so many. If it is gone by now, that is whatever has taken its place. */
function after(list: readonly Picture[], id: string | undefined, at: number, without: number): Picture | undefined {
  const here = list.findIndex((p) => p.id === id)
  return list[(here < 0 ? at + without : here + 1 + without) % list.length]
}

/** What the turns need to have done. */
export interface Stage {
  /** Those that take turns, and for how many seconds each. Somebody may change that at any time. */
  now(): { list: readonly Picture[]; seconds: number }
  /** This one is there, and its time begins. */
  here(picture: Picture): void
  /** Whether it already looks as it was kept. */
  isAsKept(picture: Picture): boolean
  /** Reads the data for it, and gives back how to hand that over. Null where it cannot be read. */
  read(picture: Picture): Promise<(() => void) | null>
  /** Makes room for the next one. */
  leave(next: Picture): void
  /** Resolves when it is there. */
  draw(next: Picture, handOver: () => void): Promise<void>
  /** Something in the one that is there is being pointed out. It has to stay a little longer. */
  stays(): boolean
  /** Somebody has come, or the conversation has drawn something, and nobody may draw over that. */
  over(): boolean
}

/**
 * Shows one after the other, beginning with the one that is there, or with the `first` one, if there is one that should
 * be seen at once. It goes on until it is over, for days if need be.
 */
export async function goRound(
  stage: Stage,
  there: string | undefined,
  signal: AbortSignal,
  first?: string,
): Promise<void> {
  const { list } = stage.now()
  let id = there
  let at = Math.max(
    0,
    list.findIndex((p) => p.id === there),
  )
  // Whoever was here may have left something else picked in it. Then it comes first, as it was kept.
  if (there !== undefined && list[at]?.id === there && !stage.isAsKept(list[at])) id = undefined
  const wanted = list.findIndex((p) => p.id === first)
  if (wanted >= 0 && first !== there) [id, at] = [undefined, wanted]
  while (!stage.over()) {
    const { list, seconds } = stage.now()
    const here = list.findIndex((p) => p.id === id)
    if (here >= 0) {
      at = here
      stage.here(list[at])
      await sleep(seconds * 1000, signal)
      while (stage.stays() && !stage.over()) await sleep(500, signal)
    } else if (!list.length) await sleep(1000, signal)
    // What a picture reads has to be there first. One that cannot be read must not keep the others waiting. And when
    // none of them can, such as without a connection, the one that is there is better than an empty one.
    for (let without = 0; !stage.over() && without < stage.now().list.length; without++) {
      const next = after(stage.now().list, id, at, without)
      if (!next || (next.id === id && stage.isAsKept(next))) break
      const handOver = await stage.read(next)
      if (stage.over()) return
      if (!handOver) {
        await sleep(AGAIN * 1000, signal)
        continue
      }
      stage.leave(next)
      await sleep(FADE, signal)
      if (stage.over()) return
      id = next.id
      await stage.draw(next, handOver)
      break
    }
  }
}

export function useRounds({
  talk,
  shelf,
  away,
  longAway,
  tours,
  stays,
  query,
  show,
}: {
  talk: Screen
  shelf: Shelf
  /** Nobody is there. */
  away: boolean
  /** Not for much longer than that. Then it is over also with a picture that nobody has kept, and others may talk about. */
  longAway: boolean
  /** Whether the scene goes round by itself in a picture without a pick. */
  tours: boolean
  /** Something in the one that is there is being pointed out. */
  stays: boolean
  query: (source: string, params: Json) => Promise<unknown>
  show: (id: string, state: State) => Promise<unknown>
}): Rounds {
  const { surface, steps, raw } = talk
  const [picture, setPicture] = useState<Picture | null>(null)
  const [here, setHere] = useState<{ id: string; since: number } | null>(null)
  const [turning, setTurning] = useState<Rounds['turning']>(null)
  const last = steps.at(-1)
  const list = inTurn(shelf)
  const on = list.length > 0
  /** Something has happened in the picture that is here. That is no reason to keep the one of the screen away for long. */
  const [lent, setLent] = useState(false)
  const going = !lent && (picture || pictureOf(shelf, last?.source, last?.state)) ? away : longAway
  const now = useRef({ list, last, picture, query, shelf, stays, away })
  now.current = { list, last, picture, query, shelf, stays, away }
  /** Counts how often one was asked for, and says which. */
  const [asked, setAsked] = useState(0)
  const first = useRef<string>(undefined)
  /** On the way to a picture outside of the turns. */
  const visiting = useRef<AbortController>(undefined)
  /** What was set in the picture of the screen when another one took its place, and who waits for the screen to change. */
  const kept = useRef<{ own?: State; heard?: () => void }>({}).current

  // Another one each time the conversation draws something, be it the same once more. It does not ask what was here.
  const { program } = raw
  const end = () => {
    setPicture(null)
    setLent(false)
    kept.own = undefined
  }
  // biome-ignore lint/correctness/useExhaustiveDependencies: `program` and `surface` say when
  useLayoutEffect(() => {
    end()
    kept.heard?.()
  }, [surface, program])

  const draw = (next: Pick<Step, 'source' | 'state' | 'pages'>) => {
    surface!.setPages(next.pages ?? [])
    surface!.write(next.source, true, next.state ?? {})
  }
  const back = () => {
    if (!picture || !surface || !last) return
    draw({ ...last, state: kept.own ?? last.state })
    end()
  }
  // Where they do not take turns, the picture of the screen comes back as it was kept. Without a pick, a tour does that.
  // biome-ignore lint/correctness/useExhaustiveDependencies: once, when everybody has left
  useEffect(() => {
    if (!away || on || !surface || !last?.state || !Object.keys(last.state).length) return
    if (stableJson(surface.changed) !== stableJson(last.state)) draw(last)
  }, [away])
  // When it is switched off, every page shows the same again.
  // biome-ignore lint/correctness/useExhaustiveDependencies: only when that changes
  useEffect(() => {
    if (!on) back()
  }, [on])

  useEffect(() => {
    if (!away) setLent(false)
  }, [away])
  // biome-ignore lint/correctness/useExhaustiveDependencies: once, when there is nothing more to say about it
  useEffect(() => {
    if (lent && !stays && !going) back()
  }, [stays])

  const stageOf = (signal: AbortSignal): Stage => {
    const surface = talk.surface!
    return {
      now: () => ({ list: now.current.list, seconds: now.current.shelf.seconds ?? 0 }),
      here: ({ id }) => setHere({ id, since: performance.now() }),
      // Without a pick, a tour goes round in it, and brings it back to the whole by itself.
      isAsKept: ({ state }) => (tours && !state) || stableJson(surface.changed) === stableJson(state ?? {}),
      async read({ data = [] }) {
        const read = async ({ source, params = {} }: (typeof data)[number]) => {
          const value = await now.current.query(source, params)
          return () => surface.provide(source, params, { value })
        }
        const all = await Promise.all(data.map(read)).catch(() => null)
        return all && (() => all.forEach((provide) => void provide()))
      },
      // A globe turns from one place to the next. Between two that have nothing in common there is no such way.
      leave(next) {
        const shown = now.current.picture ?? now.current.last
        setTurning(goesOn(shown?.source, next.source) ? 'around' : 'all')
      },
      async draw(next, handOver) {
        if (!now.current.picture) kept.own = surface.changed as State
        draw(next)
        handOver()
        setPicture(next)
        await Promise.race([drawn(surface, signal), sleep(PATIENCE, signal)])
        setTurning(null)
      },
      stays: () => now.current.stays,
      over: () => signal.aborted || raw.program !== program,
    }
  }
  // biome-ignore lint/correctness/useExhaustiveDependencies: what else it needs is in `now`, as it goes on for days
  useEffect(() => {
    if (!going || !on || !surface) return
    visiting.current?.abort()
    const over = new AbortController()
    const own = pictureOf(shelf, last?.source, last?.state)
    void goRound(stageOf(over.signal), (picture ?? own)?.id, over.signal, first.current)
    first.current = undefined
    return () => {
      over.abort()
      setHere(null)
      setTurning(null)
    }
  }, [going, on, surface, program, asked])

  const at = here ? list.findIndex((p) => p.id === here.id) : -1
  return {
    picture,
    turn: here && at >= 0 ? { list, at, since: here.since } : null,
    turning,
    back,
    end,
    async visit(id) {
      if (going) {
        first.current = id
        return setAsked((n) => n + 1)
      }
      const next = list.find((p) => p.id === id)
      if (!next || !surface) return
      visiting.current?.abort()
      const over = new AbortController()
      visiting.current = over
      const stage = stageOf(over.signal)
      const handOver = await stage.read(next)
      if (!handOver || stage.over()) return
      stage.leave(next)
      await sleep(FADE)
      if (stage.over()) return setTurning(null)
      if (now.current.away) setLent(true)
      await stage.draw(next, handOver)
      over.abort()
    },
    async settle() {
      if (!picture || !surface) return
      const heard = new Promise<void>((done) => (kept.heard = done))
      await show(picture.id, surface.changed as State)
      await Promise.race([heard, sleep(3000)])
    },
  }
}

/** Whether both documents have the same thing in their scene, and it is one that fills the screen. */
export function goesOn(before: string | undefined, next: string): boolean {
  const scene = (source = '') => /<Scene>\s*<(\w+)/.exec(source)?.[1]
  const same = scene(before)
  return same !== undefined && same === scene(next) && !['Chart', 'Graph', 'svg'].includes(same)
}
