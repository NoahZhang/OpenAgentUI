// Brings the documents up to date with the code: the lists of components, which come from the
// catalog that the model gets to read, and the files that are shown in full.
//
//   npm run docs
//   npm run docs -- --check      only says which ones are out of date
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { extname, join } from 'node:path'
import { localize, mergeCatalogs } from '@openagentui/core'
import { standardCatalog } from '@openagentui/react/catalog'

const GROUPS = [
  { en: 'Layout', 'zh-CN': '排版', names: ['Row', 'Col', 'Grid', 'Panel', 'Box', 'Tabs', 'Tab', 'Details', 'Divider'] },
  { en: 'Words', 'zh-CN': '文字', names: ['Text', 'Badge', 'Link', 'Callout'] },
  {
    en: 'Data',
    'zh-CN': '数据',
    names: ['Stat', 'Chart', 'Graph', 'Table', 'List', 'Timeline', 'Steps', 'Meter', 'Image'],
  },
  {
    en: 'Controls',
    'zh-CN': '控件',
    names: [
      'Slider',
      'Segmented',
      'Select',
      'MultiSelect',
      'Toggle',
      'Checkbox',
      'NumberInput',
      'TextInput',
      'DateInput',
      'Button',
    ],
  },
]
const WORDS = {
  en: {
    file: 'docs/components.md',
    title: 'Standard components',
    other: '[简体中文](zh-CN/components.md)',
    intro: `This list is made from [\`packages/react/src/catalog.ts\`](../packages/react/src/catalog.ts), which is also what the model reads. Descriptions are written for the model. How a component looks is decided by the theme, so none of them takes colours, sizes or class names.

Leave out what an app does not need, and add your own: see [Your own components, data and actions](catalog.md). To try them, run \`npm run playground\` and pick "All components".`,
  },
  'zh-CN': {
    file: 'docs/zh-CN/components.md',
    title: '标准组件',
    other: '[English](../components.md)',
    intro: `这份清单由 [\`packages/react/src/catalog.ts\`](../../packages/react/src/catalog.ts) 生成，模型看到的也是同一份说明，所以描述是写给模型看的。组件的样子由主题决定，因此都没有颜色、尺寸和类名这类属性。

用不到的可以去掉，也可以加自己的，见[登记组件、数据和动作](catalog.md)。想动手试，运行 \`npm run playground\`，选「组件一览」。`,
  },
}

/** "a: string; b?: { c: number; d: string }[]" is two props, not three. */
function props(text = '') {
  const out = ['']
  let depth = 0
  for (const c of text) {
    if ('{([<'.includes(c)) depth++
    if ('})]'.includes(c) || (c === '>' && !out.at(-1).endsWith('='))) depth--
    if (c === ';' && depth === 0) out.push('')
    else out[out.length - 1] += c
  }
  return out.map((p) => p.trim()).filter(Boolean)
}

function componentList(language) {
  const words = WORDS[language]
  const { components } = localize(mergeCatalogs(standardCatalog, { language, components: {} }))
  const rest = Object.keys(components).filter((name) => !GROUPS.some((g) => g.names.includes(name)))
  if (rest.length) throw new Error(`Put ${rest.join(', ')} into one of the groups in scripts/update-docs.mjs`)
  const parts = GROUPS.flatMap((group) => [
    `## ${group[language]}`,
    ...group.names.flatMap((name) => {
      const c = components[name]
      const lines = props(c.props)
      return [
        `### ${name}`,
        c.desc,
        ...(lines.length ? [`\`\`\`\n${lines.join('\n')}\n\`\`\``] : []),
        ...(c.example ? [`\`\`\`\n${c.example}\n\`\`\``] : []),
      ]
    }),
  ])
  return { file: words.file, text: `${[`# ${words.title}`, words.other, words.intro, ...parts].join('\n\n')}\n` }
}

/** Between <!-- file: examples/a.ts --> and <!-- /file --> stands that file. */
const withFiles = (text) =>
  text.replace(/(<!-- file: (\S+) -->\n)[\s\S]*?(<!-- \/file -->)/g, (_, start, path, end) => {
    const code = readFileSync(join(ROOT, path), 'utf8')
    return `${start}\`\`\`${extname(path).slice(1)}\n${code}\`\`\`\n${end}`
  })

const ROOT = join(import.meta.dirname, '..')

/** Every document that is made by this script or partly so, the way it should be. */
function documents() {
  const made = Object.keys(WORDS).map(componentList)
  const written = readdirSync(join(ROOT, 'docs'), { recursive: true })
    .map((f) => join('docs', f))
    .filter((f) => f.endsWith('.md') && !made.some((m) => join(m.file) === f))
    .map((file) => ({ file, text: readFileSync(join(ROOT, file), 'utf8') }))
    .filter(({ text }) => text.includes('<!-- file: '))
  return [...made, ...written.map(({ file, text }) => ({ file, text: withFiles(text) }))]
}

const check = process.argv.includes('--check')
for (const { file, text } of documents()) {
  const path = join(ROOT, file)
  if (existsSync(path) && readFileSync(path, 'utf8') === text) continue
  if (check) process.exitCode = 1
  else writeFileSync(path, text)
  console.log(check ? `${file} is out of date` : file)
}
