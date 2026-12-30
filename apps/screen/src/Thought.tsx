import { lastSentence, useUnhurried } from '../../../examples/city/src/common/thoughts.ts'

/**
 * One sentence of what the model thinks, to say that it is at work. People far away have time to read it. The panel
 * about how it is made has all of it, and there it is for whoever cannot see the screen as well.
 */
export function Thought({ thoughts }: { thoughts: string }) {
  const sentence = useUnhurried(lastSentence(thoughts), 2200)
  return sentence ? (
    <span key={sentence} className="dock-thought" aria-hidden="true">
      {sentence}
    </span>
  ) : null
}
