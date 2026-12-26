import Component from '@glimmer/component'
import { service } from '@ember/service'
import { LinkTo } from '@ember/routing'
import { pageUrl, reportPage, type PrLinks, type RepoDocs } from '@kiln/stacks'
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
  const links = stackList.repoLinks.get(frame.pr.repo)
  const docs = links?.state === 'ok' ? links.docs : null
  const out = new Map<string, Document>()
  const all = [
    ...(docs ? reportsOf(frame, docs, stackList) : []),
    ...changedPages(frame, docs?.folder ?? 'docs'),
    ...(docs ? linkedPages(docs, stackList.linksOf(frame.pr)) : []),
  ]
  for (const doc of all) if (!out.has(doc.path)) out.set(doc.path, doc)
  // The groups in the order of the plan: changed pages, linked pages, then the polish reports.
  const order = [CHANGED, LINKED, REPORTS]
  return [...out.values()].sort((a, b) => order.indexOf(a.group) - order.indexOf(b.group))
}

/** The report page of each polish round. */
function reportsOf(frame: PrFrame, docs: RepoDocs, stackList: StackListService): Document[] {
  const { pr } = frame
  const [owner = '', name = ''] = pr.repo.split('/')
  return (stackList.ladderOf(pr)?.rungs ?? []).flatMap(rung => {
    const page = reportPage(docs, rung.url)
    if (!page) return []
    const report: Document['report'] = [owner, name, pr.number, rung.round]
    return [
      { group: REPORTS, title: `Round ${rung.round}`, path: page.path, report, url: page.url },
    ]
  })
}

/** The pages of the knowledge base that the pull request changes. */
function changedPages({ pr, headOid, files }: PrFrame, folder: string): Document[] {
  const blob = (path: string) =>
    `https://github.com/${pr.repo}/blob/${headOid}/${path.split('/').map(encodeURIComponent).join('/')}`
  return files
    .filter(file => file.path.startsWith(`${folder}/`) && file.path.endsWith('/index.html'))
    .map(({ path, change }) => ({
      group: CHANGED,
      title: path,
      path,
      report: null,
      // The head has no page that the pull request deletes.
      url: change === 'DELETED' ? null : blob(path),
    }))
}

/** The PRD of each work item of the pull request, and its ADRs. */
function linkedPages(docs: RepoDocs, links: PrLinks | null): Document[] {
  const keys = [
    ...new Set(links?.items.map(item => item.prd.key) ?? []),
    ...(links?.adrs.map(adr => adr.key) ?? []),
  ]
  return keys.flatMap(key => {
    const page = docs.links.pages[key]
    if (!page) return []
    const { title, path } = page
    return [{ group: LINKED, title, path, report: null, url: pageUrl(docs, key) }]
  })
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
