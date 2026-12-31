import { ROOT, type UiNode, type UiOp } from './types.ts'

/**
 * The drawn interface as plain data, outside the sandbox. A renderer subscribes to
 * single elements, so an update touches only the elements it is about.
 */
export class UiStore {
  private nodes = new Map<string, UiNode>([[ROOT, { id: ROOT, type: ROOT, props: {}, kids: [] }]])
  private listeners = new Map<string, Set<() => void>>()
  private readonly watchers = new Set<(ops: UiOp[]) => void>()

  /** With `news`, all of it comes from data that has been read again, see UiNode. */
  apply(ops: UiOp[], news = false) {
    const touched = new Set<string>()
    const count = (before = 0) => (news ? { news: before + 1 } : before ? { news: before } : {})
    for (const op of ops) {
      if (op.op === 'put') {
        this.nodes.set(op.id, { id: op.id, type: op.type, props: op.props, kids: [], text: op.text, ...count() })
        touched.add(op.id)
      } else if (op.op === 'set') {
        const n = this.nodes.get(op.id)
        if (!n) continue
        const props = { ...n.props, ...op.props }
        for (const name of op.drop ?? []) delete props[name]
        this.nodes.set(op.id, { ...n, props, text: op.text ?? n.text, ...count(n.news) })
        touched.add(op.id)
      } else if (op.op === 'kids') {
        const n = this.nodes.get(op.id)
        if (!n) continue
        this.nodes.set(op.id, { ...n, kids: op.kids })
        touched.add(op.id)
      } else {
        for (const id of op.ids) {
          this.nodes.delete(id)
          touched.delete(id)
        }
      }
    }
    for (const id of touched) for (const listener of [...(this.listeners.get(id) ?? [])]) listener()
    for (const watch of this.watchers) watch(ops)
  }

  get(id: string): UiNode | undefined {
    return this.nodes.get(id)
  }

  subscribe(id: string, listener: () => void): () => void {
    let set = this.listeners.get(id)
    if (!set) this.listeners.set(id, (set = new Set()))
    set.add(listener)
    return () => {
      set.delete(listener)
      if (set.size === 0) this.listeners.delete(id)
    }
  }

  /** See every batch of updates, e.g. to count or record them. */
  watch(fn: (ops: UiOp[]) => void): () => void {
    this.watchers.add(fn)
    return () => this.watchers.delete(fn)
  }

  get size(): number {
    return this.nodes.size - 1
  }

  /** Plain text of the picture. Handy in tests and for screen readers' summaries. */
  text(id: string = ROOT): string {
    const n = this.nodes.get(id)
    if (!n) return ''
    if (n.text !== undefined) return n.text
    return n.kids.map((k) => this.text(k)).join('')
  }

  /** The picture as a nested object, for tests. */
  tree(id: string = ROOT): unknown {
    const n = this.nodes.get(id)
    if (!n) return null
    if (n.type === '#text') return n.text
    const { $meta, ...props } = n.props
    void $meta
    return { [n.type]: props, kids: n.kids.map((k) => this.tree(k)) }
  }
}
