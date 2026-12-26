/** Elements that come from Markdown, plus the plain HTML names a model may write by habit. */
export const PROSE: Record<string, { as: string; children: 'none' | 'inline' | 'flow' }> = {
  h1: { as: 'h1', children: 'inline' },
  h2: { as: 'h2', children: 'inline' },
  h3: { as: 'h3', children: 'inline' },
  h4: { as: 'h4', children: 'inline' },
  p: { as: 'p', children: 'inline' },
  strong: { as: 'strong', children: 'inline' },
  b: { as: 'strong', children: 'inline' },
  em: { as: 'em', children: 'inline' },
  i: { as: 'em', children: 'inline' },
  del: { as: 'del', children: 'inline' },
  code: { as: 'code', children: 'inline' },
  span: { as: 'Fragment', children: 'inline' },
  div: { as: 'div', children: 'flow' },
  section: { as: 'div', children: 'flow' },
  Fragment: { as: 'Fragment', children: 'flow' },
  ul: { as: 'ul', children: 'flow' },
  ol: { as: 'ol', children: 'flow' },
  li: { as: 'li', children: 'inline' },
  br: { as: 'br', children: 'none' },
  hr: { as: 'hr', children: 'none' },
}

/** Everything that is drawn without being registered. Tables, quotes, links, references and formulas only come from Markdown. */
export const DRAWN = new Set([
  ...Object.values(PROSE).map((p) => p.as),
  'pre',
  'blockquote',
  'table',
  'tr',
  'th',
  'td',
  'a',
  'cite',
  'math',
])
