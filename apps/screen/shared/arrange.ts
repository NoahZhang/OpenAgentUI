import { type CatalogInput, compile, defineCatalog, type ProgramNode, ROOT, type Spot } from '@openagentui/core'
import { rowsOf, SIDES, type Side, type Sizes, withMore, without, written } from './sizes.ts'

/**
 * Panels that are moved, resized, added and taken away by hand. All of it is done to the text of the
 * document, just as a model would do it. So every screen that shows the document follows, "undo" takes
 * it back, and the next answer goes on from there.
 *
 * This needs the compiler, so a page only loads it when somebody starts to arrange things.
 */

/** Something in a column, counted from the top as it is drawn. */
export interface Place {
  side: Side
  at: number
}
/** How many things each column shows right now. How many panels an expression makes can only be seen on screen. */
export type Drawn = Record<Side, number>

/** What can be done to a document by hand. Each of these gives the new document, or undefined where that is not possible. */
export interface Arranger {
  /** Whether somebody has said how large anything is. */
  sized(source: string): boolean
  /** For everything in a column, the number of the first thing it goes together with. Mostly that is itself. */
  together(source: string, drawn: Drawn): Record<Side, number[]>
  /** Another width for a column, or other heights for what is in it. What is not given stays as it is. */
  size(source: string, drawn: Drawn, side: Side, sizes: Sizes): string | undefined
  /** Everything as large as the page makes it by itself. */
  unsized(source: string): string
  /** `to` is counted without what is moved. */
  move(source: string, drawn: Drawn, from: Place, to: Place): string | undefined
  remove(source: string, drawn: Drawn, place: Place): string | undefined
  /** One more panel at the end of a column. If there is no such column yet, it is made. */
  add(source: string, drawn: Drawn, side: Side, panel: string): string | undefined
}

/** What can only be moved as a whole: a panel, or an expression with all the panels that come out of it. */
interface Block {
  from: number
  to: number
  /** How many things it draws. */
  count: number
}
/** Something that stands in a column. Text has no spot, as it does not belong there. Without a count, only the screen knows. */
interface Item {
  spot?: Spot
  count?: number
}

export function arranger(input: CatalogInput): Arranger {
  const catalog = defineCatalog(input)
  /** The first column of that name, and what the document says about it. */
  const columnIn = (source: string, side: Side) => {
    const { ops, program } = compile(source, catalog)
    const nodes = new Map<string, ProgramNode>()
    for (const op of ops) if (op.op === 'node') nodes.set(op.node.id, op.node)
    const kidsOf = (id: string) => program.kids.get(id) ?? []
    /** Draws nothing itself. Components on one line are a paragraph for Markdown, and none for a column. */
    const isGroup = (id: string) => {
      const node = nodes.get(id)
      return node?.k === 'el' && (node.type === 'Fragment' || node.type === 'p')
    }
    const find = (id: string): string | undefined =>
      kidsOf(id)
        .map((kid) => (program.elements.get(kid)?.type === side ? kid : isGroup(kid) ? find(kid) : undefined))
        .find((kid) => kid !== undefined)
    const itemsIn = (id: string): Item[] =>
      kidsOf(id).flatMap((kid): Item[] => {
        const node = nodes.get(kid)
        const spot = program.spots.get(kid)
        if (!node || (node.k === 'text' && !node.value.trim())) return []
        if (node.k === 'text') return [{ count: 1 }]
        if (node.k === 'expr' || node.type === 'Unknown') return [{ spot }]
        const inside = isGroup(kid) ? itemsIn(kid) : []
        if (!spot) return inside.some((item) => item.spot) ? inside : [{ count: 1 }]
        if (node.type !== 'Fragment') return [{ spot, count: 1 }]
        return [{ spot, count: inside.some((item) => item.count === undefined) ? undefined : drawnBy(inside) }]
      })

    const id = find(ROOT)
    const spot = id === undefined ? undefined : program.spots.get(id)
    if (id === undefined || !spot) return undefined
    const said = Object.fromEntries(
      program.elements.get(id)!.attributes.flatMap((a) => ('value' in a ? [[a.name, a.value]] : [])),
    )
    return { spot, said, items: () => itemsIn(id) }
  }

  /** The same with what can be moved in it, given how many things it shows. */
  const blocksIn = (source: string, side: Side, drawn: number) => {
    const column = columnIn(source, side)
    const blocks = column && blocksOf(column.items(), drawn)
    if (!blocks) return undefined
    return { spot: column.spot, blocks, rows: rowsOf(column.said.rows, drawn) }
  }

  const size: Arranger['size'] = (source, drawn, side, sizes) => {
    const column = columnIn(source, side)
    if (!column) return undefined
    const { width, rows } = column.said
    const own = { ...(typeof width === 'number' ? { width } : {}), rows: rowsOf(rows, drawn[side]) }
    return tagged(source, side, column.spot, { ...own, ...sizes })
  }

  const add: Arranger['add'] = (source, drawn, side, panel) => {
    if (!columnIn(source, side)) {
      // It is there in some way that cannot be read here. Another one would lie on top of it.
      if (source.includes(`<${side}`)) return undefined
      const made = `<${side}>\n${panel}</${side}>\n`
      const right = side === 'Left' ? columnIn(source, 'Right') : undefined
      return right
        ? spliced(source, wholeLines(source, right.spot).from, `${made}\n`)
        : `${source.trimEnd()}\n\n${made}`
    }
    const column = blocksIn(source, side, drawn[side])
    if (!column) return undefined
    const { rows } = column
    const grown = inserted(source, side, column, drawn[side], panel).source
    const more = { ...drawn, [side]: drawn[side] + 1 }
    return rows ? size(grown, more, side, { rows: withMore(rows, rows.length, [average(rows)]) }) : grown
  }

  const remove: Arranger['remove'] = (source, drawn, { side, at }) => {
    const column = blocksIn(source, side, drawn[side])
    const found = column && blockAt(column.blocks, at)
    if (!found) return undefined
    const { count } = found.block
    const rest = cut(source, found.block).rest
    const less = { ...drawn, [side]: drawn[side] - count }
    return column.rows ? size(rest, less, side, { rows: without(column.rows, found.first, count) }) : rest
  }

  return {
    size,
    add,
    remove,
    sized: (source) =>
      SIDES.some((side) => {
        const said = columnIn(source, side)?.said
        return said?.width !== undefined || said?.rows !== undefined
      }),
    together(source, drawn) {
      const of = (side: Side) => {
        const blocks = blocksIn(source, side, drawn[side])?.blocks
        if (!blocks) return Array.from({ length: drawn[side] }, (_, i) => i)
        let first = 0
        return blocks.flatMap(({ count }) => {
          first += count
          return Array<number>(count).fill(first - count)
        })
      }
      return { Left: of('Left'), Right: of('Right') }
    },
    unsized: (source) =>
      SIDES.reduce((now, side) => {
        const column = columnIn(now, side)
        return column ? tagged(now, side, column.spot, {}) : now
      }, source),
    move(source, drawn, from, to) {
      const column = blocksIn(source, from.side, drawn[from.side])
      const found = column && blockAt(column.blocks, from.at)
      if (!found) return undefined
      const { count } = found.block
      const { text, rest } = cut(source, found.block)
      const heights = column.rows?.slice(found.first, found.first + count)
      if (from.side === to.side) {
        const target = blocksIn(rest, to.side, drawn[to.side] - count)
        if (!target) return undefined
        const { source: moved, at } = inserted(rest, to.side, target, to.at, text)
        if (!column.rows || !heights) return moved
        const rows = column.rows.toSpliced(found.first, count).toSpliced(at, 0, ...heights)
        return size(moved, drawn, to.side, { rows })
      }
      const without = remove(source, drawn, from)
      if (without === undefined) return undefined
      const left = { ...drawn, [from.side]: drawn[from.side] - count }
      if (!columnIn(without, to.side)) return add(without, left, to.side, text)
      const target = blocksIn(without, to.side, drawn[to.side])
      if (!target) return undefined
      const { source: moved, at } = inserted(without, to.side, target, to.at, text)
      const { rows } = target
      if (!rows) return moved
      const own = heights ?? Array.from({ length: count }, () => average(rows))
      const more = { ...left, [to.side]: drawn[to.side] + count }
      return size(moved, more, to.side, { rows: withMore(rows, at, own) })
    },
  }
}

const drawnBy = (items: readonly Item[]) => items.reduce((n, item) => n + (item.count ?? 0), 0)
const average = (list: readonly number[]) => list.reduce((all, n) => all + n, 0) / list.length

/** Which text draws which of the things on screen. Undefined where that does not add up. */
function blocksOf(items: readonly Item[], drawn: number): Block[] | undefined {
  const isOpen = (item: Item) => item.count === undefined
  const [first, last] = [items.findIndex(isOpen), items.findLastIndex(isOpen)]
  const block = ({ spot, count = 0 }: Item): Block => ({ from: spot?.from ?? -1, to: spot?.to ?? -1, count })
  if (first < 0) return drawnBy(items) === drawn ? items.map(block) : undefined
  // Of several expressions nobody knows which one drew what. So they go together, with what stands between them.
  const between = items.slice(first, last + 1)
  const others = [...items.slice(0, first), ...items.slice(last + 1)]
  const count = drawn - drawnBy(others)
  if (count < drawnBy(between)) return undefined
  const together = { from: between[0].spot!.from, to: between.at(-1)!.spot!.to, count }
  return [...items.slice(0, first).map(block), together, ...items.slice(last + 1).map(block)]
}

/** The block that draws this, and the number of the first thing in it. Text that is no component cannot be taken anywhere. */
function blockAt(blocks: readonly Block[], at: number) {
  let first = 0
  for (const [i, block] of blocks.entries()) {
    if (at < first + block.count) return block.from < 0 ? undefined : { i, first, block }
    first += block.count
  }
  return undefined
}

/** Put this text before what is drawn at `at`. Gives the number of the place it really got. */
function inserted(
  source: string,
  side: Side,
  { spot, blocks }: { spot: Spot; blocks: readonly Block[] },
  at: number,
  text: string,
) {
  let first = 0
  for (const block of blocks) {
    // In the middle of what belongs together there is no place. Whichever end is closer takes it.
    if (at <= first + (block.count - 1) / 2 && block.from >= 0)
      return { at: first, source: spliced(source, wholeLines(source, block).from, text) }
    first += block.count
  }
  // <Left /> has nothing in it so far.
  if (spot.open === spot.to) {
    const open = source.slice(spot.from, spot.open).replace(/\s*\/>$/, '>')
    return {
      at: first,
      source: `${source.slice(0, spot.from)}${open}\n${text}</${side}>${source.slice(spot.to)}`,
    }
  }
  const end = wholeLines(source, { from: spot.close, to: spot.to }).from
  return { at: first, source: spliced(source, end, text) }
}

/** The opening tag of a column, with these sizes and nothing else. There is nothing else a column could be told. */
const tagged = (source: string, side: Side, spot: Spot, sizes: Sizes) =>
  `${source.slice(0, spot.from)}<${side}${written(sizes)}${spot.open === spot.to ? ' /' : ''}>${source.slice(spot.open)}`

/** The lines it is on, if there is nothing else on them. */
function wholeLines(source: string, { from, to }: { from: number; to: number }) {
  const start = source.lastIndexOf('\n', from - 1) + 1
  const next = source.indexOf('\n', to)
  const end = next < 0 ? source.length : next + 1
  const alone = !source.slice(start, from).trim() && !source.slice(to, end).trim()
  return alone ? { from: start, to: end } : { from, to }
}

function cut(source: string, block: Block) {
  const { from, to } = wholeLines(source, block)
  return { text: source.slice(from, to), rest: source.slice(0, from) + source.slice(to) }
}

/** Puts whole lines in, also where there is only the middle of one. */
function spliced(source: string, at: number, text: string) {
  const inLine = at > 0 && source[at - 1] !== '\n'
  const line = `${inLine ? '\n' : ''}${text}${text.endsWith('\n') ? '' : '\n'}`
  return source.slice(0, at) + line + source.slice(at)
}
