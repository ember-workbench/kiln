// The gates of a polish round (board PullRequest): skillsaw polish-once writes the Gates table of
// the round record in its marker review, under a "Gates" heading. GitHub renders the Markdown to
// bodyHTML. The review is untrusted HTML: DOMParser runs no script of it, and Kiln reads only text.

const flat = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim()

/** The command of each gate of the review, in its order, or none with no Gates table. */
export function gatesOf(html: string): string[] {
  const page = new DOMParser().parseFromString(html, 'text/html')
  const parts = [...page.querySelectorAll('h1, h2, h3, h4, h5, h6, table')]
  const at = parts.findIndex(part => part.tagName !== 'TABLE' && flat(part.textContent) === 'Gates')
  const table = parts[at + 1]
  if (at === -1 || table?.tagName !== 'TABLE') return []
  return [...table.querySelectorAll('tbody tr')].map(row =>
    flat(row.querySelector('td')?.textContent),
  )
}
