import Component from '@glimmer/component'
import { service } from '@ember/service'
import { LinkTo } from '@ember/routing'
import { pageUrl, reportPage } from '@kiln/stacks'
import type { PrFrame } from '@kiln/pr'
import type StackListService from 'kiln/services/stack-list'
import LinkOut from 'kiln/components/stack-list/link-out'

/** One page of the Documents tab. */
export interface Document {
  group: string
  title: string
  path: string
  /** The models of the polish report route, for a report; else null. */
  report: [string, string, number, number] | null
  /** The page on the web: published, under pagesUrl, or the file at the head on GitHub. */
  url: string | null
}

const REPORTS = 'Polish reports'
const CHANGED = 'Pages that it changes'
const LINKED = 'Pages of its links'

/**
 * The pages of a pull request (FR-17 of the Kiln plan): the pages of the knowledge base that it
 * changes, the pages of its links (the PRD of its work items and its ADRs) and the report page of
 * each polish round. Each page shows once, in its first group of: Polish reports, Pages that it
 * changes, Pages of its links.
 */
export function documentsOf(frame: PrFrame, stackList: StackListService): Document[] {
  const { pr } = frame
  const [owner = '', name = ''] = pr.repo.split('/')
  const links = stackList.repoLinks.get(pr.repo)
  const docs = links?.state === 'ok' ? links.docs : null
  const out = new Map<string, Document>()
  const add = (doc: Document) => {
    if (!out.has(doc.path)) out.set(doc.path, doc)
  }
  for (const rung of stackList.ladderOf(pr)?.rungs ?? []) {
    const page = docs ? reportPage(docs, rung.url) : null
    if (page)
      add({
        group: REPORTS,
        title: `Round ${rung.round}`,
        path: page.path,
        report: [owner, name, pr.number, rung.round],
        url: page.url,
      })
  }
  const blob = (path: string) =>
    `https://github.com/${pr.repo}/blob/${frame.headOid}/${path.split('/').map(encodeURIComponent).join('/')}`
  const folder = docs?.folder ?? 'docs'
  for (const file of frame.files)
    if (file.path.startsWith(`${folder}/`) && file.path.endsWith('/index.html'))
      add({
        group: CHANGED,
        title: file.path,
        path: file.path,
        report: null,
        // The head has no page that the pull request deletes.
        url: file.change === 'DELETED' ? null : blob(file.path),
      })
  const pagesOf = stackList.linksOf(pr)
  const keys = [
    ...new Set(pagesOf?.items.map(item => item.prd.key) ?? []),
    ...(pagesOf?.adrs.map(adr => adr.key) ?? []),
  ]
  for (const key of keys) {
    const page = docs?.links.pages[key]
    if (docs && page)
      add({
        group: LINKED,
        title: page.title,
        path: page.path,
        report: null,
        url: pageUrl(docs, key),
      })
  }
  // The groups in the order of the plan: changed pages, linked pages, then the polish reports.
  const order = [CHANGED, LINKED, REPORTS]
  return [...out.values()].sort((a, b) => order.indexOf(a.group) - order.indexOf(b.group))
}

/**
 * The Documents tab of the PR frame. The document frame and the page diff of FR-17 and FR-18 come
 * with WI-5 of the Kiln plan: until then a report opens in Kiln (FR-16 of the ladders and
 * insights PRD), and another page opens on the web.
 */
export default class Documents extends Component<{ Args: { frame: PrFrame } }> {
  @service('stack-list') declare stackList: StackListService

  get documents(): Document[] {
    return documentsOf(this.args.frame, this.stackList)
  }

  <template>
    <section class='kiln-documents' aria-label='Documents'>
      {{#if this.documents.length}}
        <ul class='kiln-documents-list'>
          {{#each this.documents key='path' as |doc|}}
            <li class='kiln-document' data-test-kiln-document>
              <span class='kiln-stack-tile-name'>{{doc.group}}</span>
              {{#if doc.report}}
                <LinkTo
                  @route='polish-report'
                  @models={{doc.report}}
                  data-test-kiln-document-link
                >{{doc.title}}</LinkTo>
              {{else}}
                <LinkOut @url={{doc.url}} @text={{doc.title}} data-test-kiln-document-link />
              {{/if}}
              <code class='kiln-muted'>{{doc.path}}</code>
            </li>
          {{/each}}
        </ul>
      {{else}}
        <p class='kiln-muted'>This pull request has no page of the knowledge base.</p>
      {{/if}}
    </section>
  </template>
}
