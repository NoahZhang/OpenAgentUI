import { type CatalogInput, type ProgramNode, type ProgramOp, ROOT, type Text } from '@openagentui/core'

/**
 * The four places of the screen are all that a model decides about: what goes into them. Where
 * they are and what becomes of them on a screen of another shape is up to the page, and so is how
 * large they are, unless somebody says so. Nothing in here knows what the screen is about.
 */
export const PLACES = ['Scene', 'Top', 'Left', 'Right'] as const
export type Place = (typeof PLACES)[number]

/** For when people ask for other sizes, or have set them by hand, see sizes.ts. */
const SIZES = {
  en: 'width is how much of the screen it takes, in percent, and rows is how much of it each panel takes, from the top: rows="60:40". Without them both are worked out well, so leave them out unless people ask for other sizes.',
  'zh-CN':
    'width 是这一列占屏幕的百分之几，rows 是各块从上到下各占这一列的百分之几：rows="60:40"。不写会自动排好，有人要求调大小时才写。',
}

/** The places as components. `scenes` are the components of an app that can fill the whole screen, such as a map. */
export const places = (scenes: string[]): CatalogInput => ({
  components: {
    Scene: {
      desc: {
        en: 'What it is all about, as large as the screen, with everything else floating on top. Holds one thing. Every interface has exactly one <Scene>.',
        'zh-CN': '主景，铺满整块屏幕，其他内容都浮在它上面。里面只放一样东西。每份界面有且只有一个 <Scene>。',
      },
      children: [...scenes, 'Graph', 'Chart', 'svg'],
      parents: [ROOT],
    },
    Top: {
      desc: {
        en: 'One line above the scene, with three to five key numbers.',
        'zh-CN': '主景上方的一行，放 3 到 5 个关键数字。',
      },
      children: ['Stat'],
      parents: [ROOT],
    },
    Left: {
      desc: {
        en: `A column at the left edge with two or three panels: how things are. ${SIZES.en}`,
        'zh-CN': `左侧一列，上下放 2 到 3 块：现在是什么情况。${SIZES['zh-CN']}`,
      },
      props: 'width?: number; rows?: string',
      children: ['Panel'],
      parents: [ROOT],
    },
    Right: {
      desc: {
        en: 'A column at the right edge with two or three panels: what needs attention. width and rows as in <Left>.',
        'zh-CN': '右侧一列，上下放 2 到 3 块：有什么需要留意。width 和 rows 同 <Left>。',
      },
      props: 'width?: number; rows?: string',
      children: ['Panel'],
      parents: [ROOT],
    },
  },
})

/** A document with nothing but a scene in it, and two columns to put something into. */
export const blankWith = (scene: string): string => `${scene}\n<Left>\n</Left>\n\n<Right>\n</Right>\n`

/** What a model has to know about any screen of this sort. */
export const PLACE_RULES: Text[] = [
  {
    en: 'Everything stands in <Scene>, <Top>, <Left> and <Right>. Outside of them there is only a heading of level two, which states the conclusion in one short line.',
    'zh-CN':
      '所有内容只放在 <Scene>、<Top>、<Left>、<Right> 里。它们外面只写一个二级标题，用很短的一行说出结论，不要写正文。',
  },
  {
    en: 'Write in this order: heading, <Scene>, <Top>, <Left>, <Right>, and each <script> right before what needs it. The last picture stays on the screen until the new scene is there.',
    'zh-CN':
      '按这个顺序写：标题、<Scene>、<Top>、<Left>、<Right>，<script> 写在用到它的内容前面。新的主景写出来之前，屏幕上一直是上一个画面。',
  },
  {
    en: 'Nothing scrolls, and people stand metres away. Few words, large numbers. One <Panel> has room for one chart, or for about five lines. Compare things that have names with type="bar", as there is no room for names below columns.',
    'zh-CN':
      '屏幕不滚动，人站在几米外看：字要少，数要大。一个 <Panel> 放得下一张图表，或者大约五行内容。按名称对比时用 type="bar"，竖着的柱子下面放不下名称。',
  },
  {
    en: 'Let the panels follow the scene: keep what is picked there in a state, and show what belongs to it. Without a pick they show everything. While nobody is there, the screen picks one after the other by itself.',
    'zh-CN':
      '两边的面板跟着主景走：把选中的对象存进状态，面板显示和它有关的内容，没有选中时显示全部。没有人操作时，屏幕会自己逐个选中，轮流展示。',
  },
  {
    en: 'Mark what is out of order, and only that, with tone="warn" or tone="bad", and write the name of the place next to it as it is in the scene. As soon as there is something new of that kind, the screen says so and goes there. Limits of a number are for when people name them: "tell me when it is below 80%" is warnBelow={80}.',
    'zh-CN':
      '不正常的内容用 tone="warn" 或 tone="bad" 标出来，正常的不标，旁边写上它在主景里的名称。一旦新出现这样的内容，屏幕会提醒，并转到那里。数字的界限只在有人说了时才写：“低于 80% 就提醒”就是 warnBelow={80}。',
  },
]

/**
 * What is wrong with how a document uses the places, in English, for the model to repair. The
 * catalog says what may stand in each of them. This is about the screen as a whole.
 */
export function checkPlaces(program: readonly ProgramOp[]): string[] {
  const { nodes, kids } = treeOf(program)
  // A group (<>, <div>) draws nothing, so what is in it counts as if it stood there itself.
  const inside = (id: string): ProgramNode[] =>
    (kids.get(id) ?? []).flatMap((kid) => {
      const node = nodes.get(kid)
      if (!node) return []
      return node.k === 'el' && node.type === 'Fragment' ? inside(kid) : [node]
    })
  const top = inside(ROOT)
  // What an expression brings is only known once it runs.
  if (top.some((node) => node.k === 'expr')) return []
  const types = top.map((node) => (node.k === 'el' ? node.type : 'text'))
  const scenes = types.filter((type) => type === 'Scene').length
  const others = [
    ...new Set(types.filter((type) => !(PLACES as readonly string[]).includes(type) && !/^h\d$/.test(type))),
  ]
  return [
    ...(scenes === 0
      ? ['There is no <Scene>, so the screen is empty behind the panels. Put into one what this is about']
      : []),
    ...(scenes > 1
      ? [`There are ${scenes} <Scene>, and only one can be seen. Put the others into <Left> or <Right>`]
      : []),
    ...(others.length
      ? [
          `Only the heading can stand outside of <Scene>, <Top>, <Left> and <Right>, not ${others.map(called).join(', ')}`,
        ]
      : []),
  ]
}

const called = (type: string) => (type === 'text' || type === 'p' ? 'text' : `<${type}>`)

/** Whether there is something in the scene by now, so that it is worth looking at. Between the tags there is also space. */
export function hasScene(program: readonly ProgramOp[]): boolean {
  const { nodes, kids } = treeOf(program)
  const something = (id: string) => ['el', 'expr'].includes(nodes.get(id)?.k ?? '')
  return [...nodes.values()].some(
    (node) => node.k === 'el' && node.type === 'Scene' && (kids.get(node.id) ?? []).some(something),
  )
}

function treeOf(program: readonly ProgramOp[]) {
  const nodes = new Map<string, ProgramNode>()
  const kids = new Map<string, string[]>()
  for (const op of program) {
    if (op.op === 'node') nodes.set(op.node.id, op.node)
    else if (op.op === 'kids') kids.set(op.id, op.kids)
    else if (op.op === 'del') for (const id of op.ids) nodes.delete(id)
  }
  return { nodes, kids }
}
