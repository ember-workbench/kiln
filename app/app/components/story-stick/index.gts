import type { TOC } from '@ember/component/template-only'
import Component from '@glimmer/component'
import { cached } from '@glimmer/tracking'
import { LinkTo } from '@ember/routing'
import { Breadcrumb, Empty } from '@ember-joinery/ember'
import { workItemsOf, type PlanWorkItem, type RepoLinks } from '@kiln/stacks'
import type { PlaceMode } from '@kiln/tracker'
import ShellToolbar from 'kiln/components/shell/toolbar'
import LinkOut from 'kiln/components/stack-list/link-out'
import type { StickView } from 'kiln/enums'
import StickChart from './chart.gts'
import PlanImport from './plan-import.gts'

export interface StoryStickSignature {
  Args: {
    /** owner/name */
    repo: string
    /** The folder of the plan in the knowledge base: prd/<plan>. */
    plan: string
    /** The links of the repo, or undefined before the first read. */
    links: RepoLinks | undefined
    mode: PlaceMode
    lanes: number
    view: StickView
    selected: string | null
    onModeChange: (mode: PlaceMode) => void
    onLanesChange: (lanes: number) => void
    onViewChange: (view: StickView) => void
    onSelect: (id: string | null) => void
    /** The stick is a section of the Plan page: an h2, and no line with the plan. */
    inPage?: boolean
  }
}

/** A message in the place of the stick: the plan is not there, or it has no estimates. */
interface Notice {
  title: string
  text: string
}

const StickNotice: TOC<{ Args: { title: string; text: string } }> = <template>
  <Empty class='kiln-empty' data-test-kiln-stick-notice as |e|>
    <e.Header>
      <e.Title>{{@title}}</e.Title>
      <e.Description>{{@text}}</e.Description>
    </e.Header>
  </Empty>
</template>

/**
 * The story stick of one plan (Kiln Tracker FR-7): its work items on an axis of days, read
 * only. The schedule engine places the bars with the medians, and a Web Worker gives the range of
 * the span (FR-6, NFR-1). The toolbar sets the mode, the lanes of the main team and the view;
 * the URL keeps them. A selected bar gives its reasons in the panel.
 */
export default class StoryStick extends Component<StoryStickSignature> {
  get key(): string {
    return `prd/${this.args.plan}`
  }

  /** The links file of the repo, or null when Kiln could not read one. */
  get file() {
    const links = this.args.links
    return links?.state === 'ok' ? links.docs.links : null
  }

  get title(): string {
    return this.file?.pages[this.key]?.title ?? this.args.plan
  }

  @cached
  get items(): PlanWorkItem[] {
    const file = this.file
    return file === null ? [] : workItemsOf(file, this.key)
  }

  @cached
  get notice(): Notice | null {
    const { links, repo, plan } = this.args
    if (links === undefined || links.state === 'none')
      return {
        title: 'Kiln found no plan',
        text: `The repo ${repo} has no links.json of a knowledge base.`,
      }
    if (links.state === 'error')
      return {
        title: 'Kiln could not read the plan',
        text: `Kiln could not read the links.json of ${repo}: ${links.message}`,
      }
    if (this.items.length === 0)
      return {
        title: 'Kiln found no plan',
        text: `The knowledge base of ${repo} has no plan ${plan}.`,
      }
    if (!this.estimated)
      return {
        title: 'This plan has no estimates',
        text:
          links.docs.links.version < 3
            ? `The links.json of ${repo} is version ${links.docs.links.version}. Build the knowledge base with a skillsaw that writes version 3: it gives each work item its three estimates in days, its team and its state.`
            : 'No work item of this plan has an estimate. Give each work item its three estimates in the plan.',
      }
    return null
  }

  get estimated(): boolean {
    return this.items.some(item => item.estimate !== null)
  }

  /** The issue of a selected bar: its https link from links.json and its key, or null. */
  issueOf = (id: string | null): { url: string; text: string } | null => {
    const url = id === null ? null : this.file?.items[`${this.key}#${id}`]?.issue
    if (!url) return null
    const key = /[A-Z][A-Z0-9]*-\d+/.exec(url)?.[0]
    return { url, text: key ? `Open ${key}` : 'Open the issue' }
  }

  get label(): string {
    return `The story stick of ${this.title}`
  }

  <template>
    <div class={{if @inPage 'kiln-stick-wrap' 'kiln-page kiln-stick-page'}} data-test-kiln-stick>
      {{#unless @inPage}}
        <ShellToolbar>
          <:default><Breadcrumb class='kiln-crumbs' as |b|>
              <b.List>
                <b.Item><LinkTo @route='stick' {{b.link}}>Story stick</LinkTo></b.Item>
                <b.Separator>/</b.Separator>
                <b.Item><h1><b.Page
                      data-test-kiln-stick-plan-title
                    >{{this.title}}</b.Page></h1></b.Item>
                <b.Item class='kiln-stick-repo'>{{@repo}}</b.Item>
              </b.List>
            </Breadcrumb></:default>
          <:actions>
            <PlanImport
              @repo={{@repo}}
              @plan={{this.key}}
              @title={{this.title}}
              @items={{this.items}}
              @tracker={{this.file.tracker}}
            />
          </:actions>
        </ShellToolbar>
      {{/unless}}
      <section class='kiln-stick' aria-label='Story stick' data-test-kiln-stick-section>
        {{#if @inPage}}
          <div class='kiln-stick-head'>
            <h2 id='kiln-stick-title' class='kiln-plan-page-h2'>Story stick</h2>
            <PlanImport
              @repo={{@repo}}
              @plan={{this.key}}
              @title={{this.title}}
              @items={{this.items}}
              @tracker={{this.file.tracker}}
            />
          </div>
        {{/if}}
        {{#if this.notice}}
          <StickNotice @title={{this.notice.title}} @text={{this.notice.text}} />
        {{else}}
          <StickChart
            @items={{this.items}}
            @label={{this.label}}
            @mode={{@mode}}
            @lanes={{@lanes}}
            @view={{@view}}
            @selected={{@selected}}
            @inspector={{if @inPage false true}}
            @onModeChange={{@onModeChange}}
            @onLanesChange={{@onLanesChange}}
            @onViewChange={{@onViewChange}}
            @onSelect={{@onSelect}}
          >
            <:panel as |id|>
              {{#let (this.issueOf id) as |issue|}}
                {{#if issue}}
                  <LinkOut @url={{issue.url}} @text={{issue.text}} data-test-kiln-stick-issue />
                {{/if}}
              {{/let}}
            </:panel>
          </StickChart>
        {{/if}}
      </section>
    </div>
  </template>
}
