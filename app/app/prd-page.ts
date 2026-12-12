// The cards of a PRD page (FR-18 of the ladders and insights PRD, DEC-12): skillsaw prd build
// writes a card `article.req` for each requirement, a card `article.work` for each work item and a
// card `article.decision` for each decision (FR-19).
// The page is untrusted HTML from a repo. DOMParser runs no script of it, and Kiln reads only
// the text of the cards. Kiln never shows the HTML of the page.

/** One card of a PRD page: a requirement, a work item or a decision. */
export interface PrdCard {
  id: string
  /** The title of the heading, with no ID. */
  title: string
  /** The text of the first paragraph. */
  text: string
  /** The requirements of a work item or a decision (data-reqs). A requirement has none. */
  reqs: string[]
  /** The Given/When/Then criteria of a requirement (`ul.ac`), one text each. Other cards have none. */
  criteria: string[]
}

export interface PrdCards {
  reqs: Map<string, PrdCard>
  work: Map<string, PrdCard>
  decisions: Map<string, PrdCard>
}

const flat = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim()

/** The text of a criterion: a <br> between the parts adds no text, so each one gives a space. */
function criterionText(item: Element): string {
  const copy = item.cloneNode(true) as Element
  for (const br of copy.querySelectorAll('br')) br.replaceWith(' ')
  return flat(copy.textContent)
}

function cardsOf(page: Document, kind: 'req' | 'work' | 'decision'): Map<string, PrdCard> {
  const cards = new Map<string, PrdCard>()
  for (const card of page.querySelectorAll(`article.${kind}[id]`)) {
    const heading = card.querySelector('h3')?.cloneNode(true) as HTMLElement | undefined
    heading?.querySelector(`.${kind}-id`)?.remove()
    cards.set(card.id, {
      id: card.id,
      title: flat(heading?.textContent),
      text: flat(card.querySelector('p')?.textContent),
      reqs: flat(card.getAttribute('data-reqs')).split(' ').filter(Boolean),
      criteria: [...card.querySelectorAll(':scope > ul.ac > li')].map(criterionText),
    })
  }
  return cards
}

/** The requirement, work item and decision cards of a PRD page, by ID. */
export function parsePrdPage(html: string): PrdCards {
  const page = new DOMParser().parseFromString(html, 'text/html')
  return {
    reqs: cardsOf(page, 'req'),
    work: cardsOf(page, 'work'),
    decisions: cardsOf(page, 'decision'),
  }
}
