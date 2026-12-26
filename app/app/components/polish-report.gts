import ShellToolbar from 'kiln/components/shell/toolbar'
import type { TOC } from '@ember/component/template-only'
import Component from '@glimmer/component'
import { array } from '@ember/helper'
import { service } from '@ember/service'
import { LinkTo } from '@ember/routing'
import type RouterService from '@ember/routing/router-service'
import { Alert, asButton, Breadcrumb, Icon, ToggleGroup } from '@ember-joinery/ember'
import { Lock } from 'lucide'
import type StackListService from 'kiln/services/stack-list'
import type { PolishReportModel } from 'kiln/routes/polish-report'
import LinkOut from 'kiln/components/stack-list/link-out'
import { stackModels } from 'kiln/components/stack-list/group-head'
import { prModels } from 'kiln/components/stack-list/text'
import { Tab } from 'kiln/enums'

/**
 * A page with no script and no event attribute. The empty sandbox runs none, and the browser logs
 * an error for each script that it blocks. DOMParser runs no script of the page that it reads.
 */
export function scriptless(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  for (const script of doc.querySelectorAll('script')) script.remove()
  for (const element of doc.querySelectorAll('*'))
    for (const { name } of [...element.attributes])
      if (/^on/i.test(name)) element.removeAttribute(name)
  return `<!doctype html>${doc.documentElement.outerHTML}`
}

const ReportCrumbs: TOC<{
  Args: {
    repo: string
    stack: { label: string; models: [string, string, string] } | null
    pr: string
    conversation: ReturnType<typeof prModels>
    polish: ReturnType<typeof prModels>
    round: number
  }
}> = <template>
  <Breadcrumb class='kiln-crumbs' as |b|>
    <b.List>
      <b.Item data-test-kiln-polish-report-crumb>
        <LinkTo @route='index' {{b.link}}>{{@repo}}</LinkTo>
      </b.Item>
      <b.Separator>/</b.Separator>
      {{#if @stack}}
        <b.Item data-test-kiln-polish-report-crumb>
          <LinkTo @route='stack' @models={{@stack.models}} {{b.link}}>
            {{@stack.label}}
          </LinkTo>
        </b.Item>
        <b.Separator>/</b.Separator>
      {{/if}}
      <b.Item data-test-kiln-polish-report-crumb>
        <LinkTo @route='pr' @models={{@conversation}} {{b.link}}>{{@pr}}</LinkTo>
      </b.Item>
      <b.Separator>/</b.Separator>
      <b.Item data-test-kiln-polish-report-crumb>
        <LinkTo @route='pr' @models={{@polish}} {{b.link}}>Polish</LinkTo>
      </b.Item>
      <b.Separator>/</b.Separator>
      <b.Item data-test-kiln-polish-report-crumb>
        <b.Page>The report of round {{@round}}</b.Page>
      </b.Item>
    </b.List>
  </Breadcrumb>
</template>

const RoundSwitch: TOC<{
  Args: { rounds: string[]; selected: string; onPick: (values: string | string[]) => void }
}> = <template>
  <ToggleGroup
    @type='multiple'
    @value={{array @selected}}
    @onValueChange={{@onPick}}
    aria-label='Round'
    class='kiln-polish-report-rounds'
    as |g|
  >
    {{#each @rounds as |round|}}
      <g.Item @value={{round}} data-test-kiln-polish-report-round>Round
        {{round}}</g.Item>
    {{/each}}
  </ToggleGroup>
</template>

/**
 * The polish report of a round (FR-16 of the ladders and insights PRD, board PolishReport): the
 * Kiln chrome around the report page of the knowledge base. The page comes from the branch of the
 * pull request, so it is untrusted HTML: Kiln shows it in a frame with an empty `sandbox` (no
 * script, no same origin, no form, no top navigation) and gives it no token.
 */
export default class PolishReport extends Component<{ Args: { model: PolishReportModel } }> {
  @service declare router: RouterService
  @service('stack-list') declare stackList: StackListService

  get repo(): string {
    return `${this.args.model.ref.owner}/${this.args.model.ref.repo}`
  }

  /** The stack of the pull request in the list, for the crumb after the repo, or null. */
  get stack(): { label: string; models: [string, string, string] } | null {
    const group = this.stackList.memberOf(this.repo, this.args.model.ref.number)?.group
    const models = group ? stackModels(group) : null
    return models ? { label: `Stack #${models[2]}`, models } : null
  }

  get prLabel(): string {
    const { frame, ref } = this.args.model
    return frame ? `#${ref.number} ${frame.pr.title}` : `#${ref.number}`
  }

  get conversation(): [string, string, number, string] {
    return prModels({ repo: this.repo, number: this.args.model.ref.number })
  }

  get polish(): [string, string, number, string] {
    return prModels({ repo: this.repo, number: this.args.model.ref.number }, Tab.Polish)
  }

  get rounds(): string[] {
    return this.args.model.rounds.map(String)
  }

  get selected(): string {
    return String(this.args.model.round)
  }

  get frameDoc(): string {
    const text = this.args.model.read.text
    return text ? scriptless(text) : ''
  }

  get frameTitle(): string {
    return `The report page of round ${this.args.model.round}`
  }

  /**
   * The round switch opens the report of another round. The switch is a `multiple` group, so its
   * items are toggles with `aria-pressed`, as on the board: the value has the selected round and
   * the clicked one. A click on the selected round gives no other round, and changes nothing.
   */
  pick = (values: string | string[]): void => {
    const value = [values].flat().find(round => round !== this.selected)
    if (value === undefined) return
    const { owner, repo, number } = this.args.model.ref
    void this.router.transitionTo('polish-report', owner, repo, number, value)
  }

  <template>
    <div class='kiln-page' data-test-kiln-polish-report>
      <ShellToolbar><ReportCrumbs
          @repo={{@model.ref.repo}}
          @stack={{this.stack}}
          @pr={{this.prLabel}}
          @conversation={{this.conversation}}
          @polish={{this.polish}}
          @round={{@model.round}}
        /></ShellToolbar>
      <article class='kiln-polish-report'>

        <header class='kiln-polish-report-head'>
          <div class='kiln-polish-report-name'>
            <h1 class='kiln-stack-title' data-test-kiln-polish-report-title>
              The polish report of round
              {{@model.round}}
            </h1>
            {{#if @model.report}}
              <p class='kiln-muted' data-test-kiln-polish-report-where>
                polish-once wrote it with the round, and committed it to the knowledge base at
                <code>{{@model.report.path}}</code>.
              </p>
            {{/if}}
          </div>
          <div class='kiln-polish-report-actions'>
            {{#if this.rounds.length}}
              <RoundSwitch
                @rounds={{this.rounds}}
                @selected={{this.selected}}
                @onPick={{this.pick}}
              />
            {{/if}}
            <LinkTo
              @route='pr'
              @models={{this.polish}}
              data-test-kiln-polish-report-back
              {{asButton variant='outline'}}
            >Back to the Polish tab</LinkTo>
            {{#if @model.report.url}}
              <LinkOut
                @url={{@model.report.url}}
                @text='Open in the knowledge base'
                data-test-kiln-polish-report-kb
                {{asButton}}
              />
            {{/if}}
          </div>
        </header>

        <Alert class='kiln-polish-report-note' as |alert|>
          <Icon @icon={{Lock}} />
          <alert.Description data-test-kiln-polish-report-note>
            Kiln shows the report page in a sandboxed frame with no token. The page comes from the
            pull request, so Kiln does not trust it. The page scrolls inside the frame.
          </alert.Description>
        </Alert>

        {{#if @model.read.text}}
          {{! No Joinery or Lattice part shows a document in a frame. An empty sandbox lets the page
          run no script, so the frame cannot size itself: it has a tall default height, and the
          page scrolls inside it. }}
          <iframe
            class='kiln-polish-report-frame'
            title={{this.frameTitle}}
            sandbox=''
            referrerpolicy='no-referrer'
            srcdoc={{this.frameDoc}}
            data-test-kiln-polish-report-frame
          ></iframe>
        {{else}}
          <p class='kiln-muted' data-test-kiln-polish-report-message>{{@model.read.message}}</p>
        {{/if}}
      </article>
    </div>
  </template>
}
