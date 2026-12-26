import type { TOC } from '@ember/component/template-only'
import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import { service } from '@ember/service'
import { asButton, Badge, Skeleton, Tabs } from '@ember-joinery/ember'
import { ago, type PrFrame } from '@kiln/pr'
import { GroupKind, ReviewSignal, type Group, type Member, type PrLinks } from '@kiln/stacks'
import type ClockService from 'kiln/services/clock'
import type StackListService from 'kiln/services/stack-list'
import LinkOut from 'kiln/components/stack-list/link-out'
import LinksRows from 'kiln/components/stack-list/links-rows'
import { gapText } from 'kiln/components/stack-list/links-text'
import { mergeLineText } from 'kiln/components/stack-list/text'
import { reviewSteps } from 'kiln/components/stack-page/review-todo'

/** What the review of the pull request waits for, as one sentence. */
const REVIEWERS = new Map<ReviewSignal, string>([
  [ReviewSignal.Approved, 'Approved.'],
  [ReviewSignal.Changes, 'A reviewer requested changes.'],
  [ReviewSignal.Required, 'No approval yet. The base branch needs a review.'],
  [ReviewSignal.None, 'The base branch has no review rule.'],
])

const MergeCard: TOC<{ Args: { ready: number | null | undefined; line: string; todo: string } }> =
  <template>
    <section class='kiln-inspector-card' aria-labelledby='kiln-pr-merge-title'>
      <h2 id='kiln-pr-merge-title' class='kiln-inspector-title'>Merge line</h2>
      <p class='kiln-inspector-text' data-test-kiln-pr-inspector-merge>
        <b class='kiln-merge-line' data-ready={{if @ready 'true'}}>{{@line}}</b>
        {{@todo}}
      </p>
    </section>
  </template>

/** The author, the branches, the labels and the assignees. */
const Details: TOC<{ Args: { frame: PrFrame; opened: string } }> = <template>
  <section class='kiln-inspector-card' aria-label='Details'>
    <dl class='kiln-inspector-dl'>
      <dt data-test-kiln-pr-detail-term>Author</dt>
      <dd data-test-kiln-pr-detail-value>{{@frame.pr.author}}</dd>
      <dt data-test-kiln-pr-detail-term>Head</dt>
      <dd data-test-kiln-pr-detail-value><code>{{@frame.pr.head}}</code></dd>
      <dt data-test-kiln-pr-detail-term>Base</dt>
      <dd data-test-kiln-pr-detail-value><code>{{@frame.pr.base}}</code></dd>
      <dt data-test-kiln-pr-detail-term>Opened</dt>
      <dd data-test-kiln-pr-detail-value><time datetime={{@frame.createdAt}}>{{@opened}}</time></dd>
      <dt data-test-kiln-pr-detail-term>Labels</dt>
      <dd data-test-kiln-pr-detail-value>
        {{#each @frame.labels as |label|}}
          <Badge @variant='outline' data-test-kiln-pr-label>{{label.name}}</Badge>
        {{else}}
          <span class='kiln-muted'>None</span>
        {{/each}}
      </dd>
      <dt data-test-kiln-pr-detail-term>Assignees</dt>
      <dd data-test-kiln-pr-detail-value>
        {{#each @frame.assignees as |login|}}
          <span class='kiln-assignee' data-test-kiln-pr-assignee>{{login}}</span>
        {{else}}
          <span class='kiln-muted'>None</span>
        {{/each}}
      </dd>
    </dl>
  </section>
</template>

/**
 * The inspector of the PR frame (board Main): the tabs Plan, Review and Details. Plan has the
 * links of the pull request (FR-7): the issue, the work item, what it covers, the decisions, the
 * ADRs and the project. Review has the merge line of the stack and the reviewers. Details has the
 * author, the branches, the labels and the assignees.
 */
export default class PrInspector extends Component<{
  Args: { frame: PrFrame; member: Member | null; group: Group | null }
}> {
  @service('stack-list') declare stackList: StackListService
  @service declare clock: ClockService

  @tracked tab = 'plan'

  setTab = (tab: string | string[]): void => {
    if (typeof tab === 'string') this.tab = tab
  }

  get links(): PrLinks | null {
    return this.stackList.linksOf(this.args.frame.pr)
  }

  get gap(): string {
    const links = this.links
    return links?.gap ? gapText(links.gap, links, this.args.frame.pr.repo) : ''
  }

  /** "Ready to merge: #224." and the reviews to do of the stack, or null for a single PR. */
  get merge(): { line: string; todo: string } | null {
    const group = this.args.group
    if (group === null || group.kind === GroupKind.Single) return null
    const steps = reviewSteps(group.members)
    return {
      line: `${mergeLineText(group)}.`,
      todo: steps.length ? `${steps.length} to do: ${steps.join(', then ')}.` : '',
    }
  }

  get reviewers(): string {
    const review = this.args.member?.signals.review ?? ReviewSignal.None
    return REVIEWERS.get(review) ?? ''
  }

  get opened(): string {
    return ago(this.args.frame.createdAt, this.clock.clock.now())
  }

  <template>
    <Tabs
      @value={{this.tab}}
      @onValueChange={{this.setTab}}
      @name='pr-inspector'
      class='kiln-inspector-tabset'
      as |t|
    >
      <t.List @variant='line' class='kiln-inspector-tabs' aria-label='Inspector'>
        <t.Trigger @value='plan' data-test-kiln-pr-inspector-tab>Plan</t.Trigger>
        <t.Trigger @value='review' data-test-kiln-pr-inspector-tab>Review</t.Trigger>
        <t.Trigger @value='details' data-test-kiln-pr-inspector-tab>Details</t.Trigger>
      </t.List>
      <t.Content @value='plan' class='kiln-inspector-body'>
        <section class='kiln-inspector-card' aria-labelledby='kiln-pr-plan-title'>
          <h2 id='kiln-pr-plan-title' class='kiln-inspector-title'>Plan</h2>
          {{#if this.links}}
            {{#if this.gap}}
              <p class='kiln-links-gap' data-test-kiln-pr-inspector-gap>{{this.gap}}</p>
            {{/if}}
            <LinksRows @links={{this.links}} />
          {{else}}
            <Skeleton class='kiln-plan-skeleton' />
            <p class='kiln-muted'>Kiln reads the links of the repo.</p>
          {{/if}}
        </section>
      </t.Content>
      <t.Content @value='review' class='kiln-inspector-body'>
        {{#if this.merge}}
          <MergeCard
            @ready={{@group.mergeLine}}
            @line={{this.merge.line}}
            @todo={{this.merge.todo}}
          />
        {{/if}}
        <section class='kiln-inspector-card' aria-labelledby='kiln-pr-reviewers-title'>
          <h2 id='kiln-pr-reviewers-title' class='kiln-inspector-title'>Reviewers</h2>
          <p
            class='kiln-inspector-text kiln-muted'
            data-test-kiln-pr-inspector-reviewers
          >{{this.reviewers}}</p>
          {{! Kiln has no review write: the link opens the reviewers of the pull request on GitHub. }}
          <LinkOut
            @url={{@frame.pr.url}}
            @text='Request a review'
            class='kiln-inspector-action'
            {{asButton}}
          />
        </section>
      </t.Content>
      <t.Content @value='details' class='kiln-inspector-body'>
        <Details @frame={{@frame}} @opened={{this.opened}} />
      </t.Content>
    </Tabs>
  </template>
}
