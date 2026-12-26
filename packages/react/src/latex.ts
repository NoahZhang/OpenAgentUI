/** The source of a formula the way that KaTeX wants it. */
export function forKatex(tex: string): string {
  // Some write every backslash twice, as in a text of a program. Alone, that is a line break in front of "frac".
  const twice = /\\\\[a-z]/i.test(tex) && !/(?<!\\)(?:\\\\)*\\[a-z]/i.test(tex)
  const source = twice ? tex.replaceAll('\\\\', '\\') : tex
  return (
    source
      // In LaTeX the rest of a line after % is a comment. In an answer it is a percent sign.
      .replace(/\\[\s\S]|%/g, (c) => (c === '%' ? '\\%' : c))
      // Something to refer to by a number. There are no numbers here.
      .replace(/\\label\{[^{}]*\}/g, '')
  )
}
