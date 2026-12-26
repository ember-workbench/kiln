// The HTML of a description, a review or a comment (FR-10, NFR-4). GitHub renders the Markdown
// in `bodyHTML`, and Kiln keeps only the elements and attributes of an allowlist. The text of
// another element shows as text, so a script tag shows and does not run. The input is parsed in
// an inert template, and the output is built node by node: no HTML string goes into the page.

const ALLOWED: Record<string, readonly string[]> = {
  a: ['href', 'title'],
  abbr: ['title'],
  b: [],
  blockquote: [],
  br: [],
  code: [],
  dd: [],
  del: [],
  details: ['open'],
  div: [],
  dl: [],
  dt: [],
  em: [],
  h1: [],
  h2: [],
  h3: [],
  h4: [],
  h5: [],
  h6: [],
  hr: [],
  i: [],
  img: ['src', 'alt', 'title', 'width', 'height'],
  input: ['type', 'checked'],
  ins: [],
  kbd: [],
  li: [],
  ol: ['start'],
  p: [],
  pre: [],
  q: [],
  s: [],
  samp: [],
  span: [],
  strong: [],
  sub: [],
  summary: [],
  sup: [],
  table: [],
  tbody: [],
  td: ['colspan', 'rowspan', 'align'],
  tfoot: [],
  th: ['colspan', 'rowspan', 'align'],
  thead: [],
  tr: [],
  ul: [],
  var: [],
}

/**
 * The wrappers of GitHub: Kiln drops the element and keeps its children (each one still goes
 * through the allowlist). GitHub puts each Markdown table of `bodyHTML` in
 * `markdown-accessiblity-table`, with this spelling.
 */
const UNWRAP = new Set(['markdown-accessiblity-table'])

/** A link opens only an absolute http(s) or mailto address: `#` would change the route of Kiln. */
const LINK = /^(?:https?:|mailto:)/i
const IMAGE = /^https:/i

/** The attributes that Kiln keeps on an element of the allowlist, or undefined for another element. */
function allowedOf(source: Element): readonly string[] | undefined {
  if (source.namespaceURI !== 'http://www.w3.org/1999/xhtml') return undefined
  return Object.hasOwn(ALLOWED, source.localName) ? ALLOWED[source.localName] : undefined
}

/** True for an input that is not a box, and for an image with no https source. */
function isDropped(source: Element, tag: string): boolean {
  if (tag === 'input') return source.getAttribute('type') !== 'checkbox'
  return tag === 'img' && !IMAGE.test(source.getAttribute('src') ?? '')
}

function copyAttributes(source: Element, out: Element, allowed: readonly string[]): void {
  for (const name of allowed) {
    const value = source.getAttribute(name)
    if (value === null) continue
    if (name === 'href' && !LINK.test(value.trim())) continue
    out.setAttribute(name, value)
  }
}

function element(source: Element, doc: Document): Node | null {
  const tag = source.localName
  if (UNWRAP.has(tag)) return children(source, doc.createDocumentFragment(), doc)
  const allowed = allowedOf(source)
  if (allowed === undefined) return doc.createTextNode(source.outerHTML)
  if (isDropped(source, tag)) return null
  const out = doc.createElement(tag)
  copyAttributes(source, out, allowed)
  if (tag === 'a' && out.hasAttribute('href')) {
    out.setAttribute('target', '_blank')
    out.setAttribute('rel', 'noopener noreferrer')
  }
  if (tag === 'input') out.setAttribute('disabled', '')
  return children(source, out, doc)
}

function children<T extends Node>(source: Node, out: T, doc: Document): T {
  for (const child of source.childNodes) {
    const node = copy(child, doc)
    if (node !== null) out.appendChild(node)
  }
  return out
}

function copy(node: Node, doc: Document): Node | null {
  if (node.nodeType === 3) return doc.createTextNode((node as Text).data)
  if (node.nodeType === 1) return element(node as Element, doc)
  return null
}

/** The HTML of GitHub as nodes of `doc`, with only the elements of the allowlist. */
export function safeHtml(html: string, doc: Document): DocumentFragment {
  const template = doc.createElement('template')
  template.innerHTML = html
  return children(template.content, doc.createDocumentFragment(), doc)
}
