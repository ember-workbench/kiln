/** A question of Foreman with choices: the card of board A2. */
export interface Question {
  prompt: string
  /** The reason for the question, from a paragraph "Why I ask: …", or an empty text. */
  why: string
  choices: string[]
  /** The place of the question in the interview, from "Question 4 of 9", or an empty text. */
  count: string
}

const CHOICE = /^\s*\d+[.)]\s+(.+)$/
const WHY = /^why i ask:\s*/i
const COUNT = /\bquestion (\d+ of \d+)\b[.:]?\s*/i
/** Markdown marks for bold, italic and code. The card shows plain text. */
const plain = (text: string) => text.replace(/\*\*|__|`/g, '').trim()

/**
 * Reads a question with choices from the text of an agent: the text ends with a numbered list of
 * two or more lines. The prompt is the last paragraph before the list. Null for any other text.
 * shortcut: the choices come from the text, because no agent of Kiln sends a choice step; read
 * the step of Foreman (`kind: 'choice'`) when an agent sends one.
 */
export function questionOf(text: string): Question | null {
  const lines = text.trimEnd().split('\n')
  const choices: string[] = []
  while (lines.length > 0) {
    const match = CHOICE.exec(lines.at(-1)!)
    if (match === null) break
    choices.unshift(plain(match[1]!))
    lines.pop()
  }
  if (choices.length < 2) return null
  const paragraphs = lines
    .join('\n')
    .split(/\n\s*\n/)
    .map(paragraph => plain(paragraph.replace(/\s+/g, ' ')))
    .filter(paragraph => paragraph !== '')
  const why = paragraphs.find(paragraph => WHY.test(paragraph)) ?? ''
  // The card shows the count beside its heading, so the prompt leaves it out.
  const prompt = (paragraphs.findLast(paragraph => !WHY.test(paragraph)) ?? '').replace(COUNT, '')
  const count = COUNT.exec(text)?.[1] ?? ''
  return prompt === '' ? null : { prompt, why: why.replace(WHY, ''), choices, count }
}
