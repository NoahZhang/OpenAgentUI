import type { UiStore } from '@openagentui/core'
import type { beyond, formatIn } from '@openagentui/react'
import type { Language } from '../../../examples/city/src/common/language.tsx'
import type { Place } from '../shared/arrange.ts'
import { SIDES, type Side } from '../shared/sizes.ts'
import { ALARM_WORDS } from './alarm-words.ts'

/** Something that is out of order, as the document says itself: with a tone, or with a number beyond its limits. */
export interface Mark {
  /** What it is, whatever numbers there are in it. So one that only waits longer now is still the same. */
  key: string
  level: 'warn' | 'bad'
  title: string
  note?: string
  /** All that is said about it, for whoever looks for the place that it is about. */
  names: string[]
  /** One of the document's own numbers. Under the same name, another document may mean something else. */
  number?: true
  /** The panel it is in. Undefined for what stands above the scene, or in it. */
  in?: Place
}
export const LEVELS = { warn: 1, bad: 2 } as const

/** What the numbers on the screen are drawn with. It is handed over, as that package needs a browser and this does not. */
export interface Numbers {
  formatIn: typeof formatIn
  beyond: typeof beyond
}

interface Entry {
  title?: string
  label?: string
  id?: string
  note?: string
  tone?: string
  status?: string
  source?: string
  target?: string
}

/** All that is out of order in what is drawn right now. */
export function marksIn(store: UiStore, language: string, { formatIn, beyond }: Numbers): Mark[] {
  const format = formatIn(language)
  const words = ALARM_WORDS[language as Language]
  const found = new Map<string, Mark>()
  /** Where it is at the moment: the panel, and what stands above that. */
  let at: Place | undefined
  let heading = ''

  const mark = (
    tone: unknown,
    title: unknown,
    more: { note?: unknown; id?: unknown; names?: unknown[]; number?: true },
  ) => {
    const level = tone === 'bad' || tone === 'failed' ? 'bad' : tone === 'warn' ? 'warn' : undefined
    const said = short(title)
    if (!level || !said) return
    const { note, id = '', names = [], number } = more
    const key = [...(number ? [heading, said] : [said, note ?? '']).map(withoutNumbers), id].join('|')
    const known = found.get(key)
    if (known && LEVELS[known.level] >= LEVELS[level]) return
    found.set(key, {
      key,
      level,
      title: said,
      ...(note ? { note: short(note) } : {}),
      names: [...new Set([title, note, ...names, heading])].filter(
        (name): name is string => typeof name === 'string' && name !== '',
      ),
      ...(number ? { number } : {}),
      ...(at ? { in: at } : {}),
    })
  }
  const entries = (list: unknown) => {
    if (!Array.isArray(list)) return
    for (const entry of list as (Entry | null)[]) {
      if (!entry || typeof entry !== 'object') continue
      const { title, label, note, tone, status, source, target } = entry
      const id = entry.id ?? (source && target ? `${source} → ${target}` : undefined)
      mark(tone ?? status, title ?? label ?? id, { note, id, names: Object.values(entry) })
    }
  }
  /** Each piece of text for itself. Without anything between them, they would run into each other. */
  const pieces = (id: string): string[] => {
    const node = store.get(id)
    if (!node) return []
    return node.text === undefined ? node.kids.flatMap(pieces) : [node.text.trim()].filter(Boolean)
  }

  const look = (id: string, parent?: string) => {
    const node = store.get(id)
    if (!node) return
    const { type, props, kids } = node
    if (SIDES.includes(type as Side)) {
      kids.forEach((kid, i) => {
        at = { side: type as Side, at: i }
        heading = short(store.get(kid)?.props.title)
        look(kid, id)
      })
      at = undefined
      heading = ''
      return
    }
    const { tone } = props
    const isOut = tone === 'warn' || tone === 'bad'
    switch (type) {
      case 'Stat': {
        const { label, value, unit, digits, warnBelow, warnAbove } = props as Record<string, any>
        const out = beyond(value, { digits, below: warnBelow, above: warnAbove })
        if (!out) break
        const limit = format.unit(out === 'below' ? warnBelow : warnAbove, unit)
        mark('warn', label, { note: words.out[out](format.unit(value, unit, digits), limit), number: true })
        break
      }
      case 'Meter':
        mark(tone, props.label, { note: format.unit(props.value, (props.unit as string) ?? '%'), number: true })
        break
      case 'List':
      case 'Timeline':
      case 'Steps':
        entries(props.items)
        break
      case 'Graph':
        entries(props.nodes)
        entries(props.links)
        break
      case 'Box':
      case 'Callout': {
        // What is in it belongs to it.
        if (!isOut) break
        const inside = pieces(id)
        const [title, ...rest] = props.title ? [props.title, ...inside] : inside
        return mark(tone, title, { note: rest.join(' ') || undefined, names: inside })
      }
      case 'Badge':
      case 'Text': {
        if (!isOut) break
        // A word like "late" says nothing without what stands next to it.
        const around = parent ? pieces(parent) : []
        const all = around.join(' ')
        if (all.length <= LONGEST) return mark(tone, all, { names: around })
        return mark(tone, pieces(id).join(' '), { note: heading || undefined })
      }
    }
    for (const kid of kids) look(kid, id)
  }
  look('root')
  return [...found.values()]
}

const withoutNumbers = (text: unknown) => String(text).replace(/\d+(?:[.,:]\d+)*/g, '#')
const LONGEST = 90
const short = (text: unknown) => {
  const said = String(text ?? '')
    .replace(/\s+/g, ' ')
    .trim()
  return said.length > LONGEST ? `${said.slice(0, LONGEST - 1)}…` : said
}
