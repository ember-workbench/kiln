/** The parts of a sample that have a colour, in the names of the Workbench landing pages. */
const PARTS = {
  sql: /(?<c>--.*)|(?<t>'[^']*')|(?<k>\b[A-Z]{2,}\b)|(?<n>\b(?:on|\d+)\b)/g,
  python:
    /(?<c>#.*)|(?<t>f?"[^"]*")|(?<k>\b(?:from|import|def|if|not|return)\b)|(?<f>@\w+|\w+(?=\())|(?<n>\b\d+\b)/g,
  shell: /(?<f>^\S+)|(?<k>(?<=\s)--?[\w-]+)/g,
  http: /(?<f>^[\w-]+(?=:)|"[^"]*"(?=:))|(?<t>"[^"]*"|<[^>]*>)|(?<n>\b\d{4,}\b)/gm,
}

/**
 * A code sample with its colours: k a keyword, t a string, f a name, n a number and c a comment.
 * It is an element, not a template, so the formatter cannot change the spaces of the code.
 */
export function codeSample(language: keyof typeof PARTS, code: string): HTMLElement {
  const element = document.createElement('code')
  let end = 0
  for (const match of code.matchAll(PARTS[language])) {
    const kind = Object.entries(match.groups ?? {}).find(([, text]) => text !== undefined)?.[0]
    const part = document.createElement('i')
    part.className = kind ?? ''
    part.textContent = match[0]
    element.append(code.slice(end, match.index), part)
    end = match.index + match[0].length
  }
  element.append(code.slice(end))
  return element
}
