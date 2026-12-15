import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import { service } from '@ember/service'
import { on } from '@ember/modifier'
import { fn } from '@ember/helper'
import { LinkTo } from '@ember/routing'
import { Alert, Badge, Breadcrumb, Button, Empty, Skeleton, Tabs } from '@ember-joinery/ember'
import { lineParam, parseLine, unreadableText, type Place, type PrFrame } from '@kiln/pr'
import { PullRequestState } from '@kiln/github'
import { GroupKind, PolishSignal, isGreen, signalsOf, type Group, type Member } from '@kiln/stacks'
import type RouterService from '@ember/routing/router-service'
import type PrFrameService from 'kiln/services/pr-frame'
import type { Offer } from 'kiln/services/pr-frame'
import type StackListService from 'kiln/services/stack-list'
import type { PrModel } from 'kiln/routes/pr'
import LinksChips from 'kiln/components/stack-list/links-chips'
import LinksDialog from 'kiln/components/stack-list/links-dialog'
import LinkOut from 'kiln/components/stack-list/link-out'
import Signal, { type SignalKind } from 'kiln/components/stack-list/signal'
import ShellInspector from 'kiln/components/shell/inspector'
import ShellToolbar from 'kiln/components/shell/toolbar'
import { frameLayoutFor, watchWidth } from 'kiln/components/stack-list/layout'
import { FrameLayout, Tab } from 'kiln/enums'
import { prModels } from 'kiln/components/stack-list/text'
import { stackModels } from 'kiln/components/stack-list/group-head'
import Checks from './checks.gts'
import Commits from './commits.gts'
import Conversation from './conversation.gts'
import Documents, { documentsOf } from './documents.gts'
import Files from './files.gts'
import PrInspector from './inspector.gts'
import PolishTab from './polish.gts'

interface TabItem {
  tab: Tab
  /** The value of the tab: the key of each item, and the value of the Tabs component. */
  id: string
  count: number
  models: [string, string, number, string]
}

const isTab = (item: TabItem, tab: Tab) => item.tab === tab

/**
 * The count in the label of a tab, for example the 3 of "Checks 3". Documents counts the pages,
 * and Polish the rounds.
 */
const countOf = (counts: PrFrame['counts'], pages: number, rounds: number, tab: Tab): number =>
  Tab.match(tab)
    .when([Tab.Conversation], () => counts.conversation)
    .when([Tab.Commits], () => counts.commits)
    .when([Tab.Checks], () => counts.checks)
    .when([Tab.Files], () => counts.files)
    .when([Tab.Documents], () => pages)
    .when([Tab.Polish], () => rounds)
    .exhaustive()
const commitsText = (count: number) => `${count} ${count === 1 ? 'commit' : 'commits'}`
const isAccount = (offer: Offer) => offer.kind === 'account'
const loginOf = (offer: Offer) => (offer.kind === 'account' ? offer.login : '')
const urlOf = (offer: Offer) => (offer.kind === 'install' ? offer.url : '')
/**
 * The signals of the header as pills (board Main), and the polish signal of FR-14 last. Board
 * Main draws four pills: a pull request with no polish round has no polish pill.
 */
const PILLS: SignalKind[] = ['review', 'checks', 'restack', 'state']
const pillsOf = (member: Member): SignalKind[] =>
  member.signals.polish.value === PolishSignal.None.value ? PILLS : [...PILLS, 'polish']
/** The name of the repo with no owner, for the first crumb: "ember-lattice". */
const repoName = (repo: string) => repo.split('/').at(-1) ?? repo
/** The header names a pull request that is not open: Merged or Closed. */
const stateWord = (frame: PrFrame) =>
  frame.state === PullRequestState.Open ? null : frame.state.label

/**
 * The PR frame (FR-9) in the three panes (board Main). The toolbar has the breadcrumb (repo,
 * stack, pull request), the place in the stack, Refresh, Open on GitHub and the inspector button.
 * The sidebar tree takes the place of the stack rail and of Back. The centre has the title, the
 * branches, the signals and the tabs Conversation, Commits, Checks, Files changed, Documents and
 * Polish (FR-16 of the ladders and insights PRD): each tab is a link of the route. The inspector
 * has the tabs Plan, Review and Details. Only the desktop layout has room for the inspector: in two
 * panes (FR-25) and on a phone (FR-24), link chips take its place.
 */
export default class PrFrameView extends Component<{
  Args: {
    model: PrModel
    range?: string | null | undefined
    file?: string | null | undefined
    line?: string | null | undefined
  }
}> {
  @service('pr-frame') declare prFrame: PrFrameService
  @service('stack-list') declare stackList: StackListService
  @service declare router: RouterService

  @tracked layout: FrameLayout = FrameLayout.Desktop

  setWidth = (width: number): void => {
    // The shell also reports a change of its height: a set of the same layout would render the
    // diff again, and the diff then drops the row that n or p went to.
    const layout = frameLayoutFor(width)
    if (layout !== this.layout) this.layout = layout
  }

  get frame(): PrFrame | null {
    return this.prFrame.frame
  }

  /**
   * The five signals, on the pull request of the answer with the restack need of the list. The
   * restack and the polish signals come from the list (FR-14 and the restack query): the PR
   * answer has no restack need, and the list can come after it.
   */
  get member(): Member | null {
    const frame = this.frame
    if (frame === null) return null
    const listed = this.stackList.memberOf(frame.pr.repo, frame.pr.number)?.member
    return {
      pr: frame.pr,
      signals: {
        ...signalsOf(frame.pr),
        ...(listed ? { restack: listed.signals.restack } : {}),
        polish: listed?.signals.polish ?? PolishSignal.None,
      },
      green: isGreen(frame.pr),
      depth: 0,
      parent: null,
    }
  }

  /** The group of the pull request in the list, or a group of one: the links dialog shows it. */
  get group(): Group | null {
    const member = this.member
    if (member === null) return null
    const found = this.stackList.memberOf(member.pr.repo, member.pr.number)
    if (found !== null) return found.group
    const { pr } = member
    return {
      kind: GroupKind.Single,
      key: pr.id,
      repo: pr.repo,
      label: '',
      base: pr.base,
      size: 1,
      members: [member],
      mergeLine: null,
    }
  }

  /**
   * The crumb of the stack: "Stack #12" and the models of the stack page, or null for a pull
   * request in no stack of the list.
   */
  get stack(): { text: string; models: [string, string, string] } | null {
    const frame = this.frame
    const group = frame ? this.stackList.memberOf(frame.pr.repo, frame.pr.number)?.group : null
    const models = group ? stackModels(group) : null
    return models ? { text: `Stack #${models[2]}`, models } : null
  }

  /** The place in the stack, for example "2 of 4", or an empty text. */
  get position(): string {
    const stack = this.frame?.pr.stack
    return stack ? `${stack.position} of ${stack.size}` : ''
  }

  /** Only the desktop has room for the inspector. The other layouts show its chips. */
  get showInspector(): boolean {
    return this.layout === FrameLayout.Desktop
  }

  /** The place of Files changed in the route: the file and the line (FR-25). */
  get place(): Place | null {
    const { file, line } = this.args
    return file ? { path: file, line: parseLine(line) } : null
  }

  get tabs(): TabItem[] {
    const frame = this.frame
    if (frame === null) return []
    const rounds = this.stackList.ladderOf(frame.pr)?.rungs.length ?? 0
    const pages = documentsOf(frame, this.stackList).length
    return Tab.values.map(tab => ({
      tab,
      id: tab.value,
      count: countOf(frame.counts, pages, rounds, tab),
      models: prModels(frame.pr, tab),
    }))
  }

  /** Reads the list and the pull request again. */
  refresh = (): void => {
    this.stackList.refreshNow()
    void this.prFrame.refresh()
  }

  get problemText(): string {
    const problem = this.prFrame.problem
    if (problem !== null) return `The account ${problem.account} cannot read this pull request.`
    const error = this.prFrame.error
    const ref = this.prFrame.ref
    return error === null || ref === null ? '' : `Kiln could not read #${ref.number}: ${error}`
  }

  useAccount = (login: string): void => {
    void this.stackList.useAccount(login)
  }

  get range(): string | null {
    return this.args.range ?? null
  }

  /** The range menu of Files changed: the route holds the range (FR-25). A range starts at the top. */
  setRange = (range: string): void => {
    void this.router.transitionTo({
      queryParams: { range: range === 'all' ? null : range, file: null, line: null },
    })
  }

  /** The place of Files changed goes into the route, with no new entry in the history (FR-25). */
  setPlace = (place: Place): void => {
    const line = lineParam(place.line)
    if (place.path === (this.args.file ?? null) && line === (this.args.line ?? null)) return
    void this.router.replaceWith({ queryParams: { file: place.path, line } })
  }

  /** Try again after a read that failed. */
  retry = (): void => {
    const ref = this.prFrame.ref
    if (ref !== null) void this.prFrame.open(ref)
  }

  <template>
    <section
      class='kiln-page kiln-pr-frame'
      aria-busy={{if this.prFrame.busy 'true' 'false'}}
      aria-labelledby='kiln-pr-frame-heading'
      data-layout={{this.layout.value}}
      data-test-kiln-pr-frame
      {{watchWidth this.setWidth}}
    >
      <ShellToolbar @inspector={{this.showInspector}}>
        <:default>
          {{#if this.frame}}
            <Breadcrumb class='kiln-crumbs' as |b|>
              <b.List>
                <b.Item data-test-kiln-pr-crumb>
                  <LinkTo @route='index' {{b.link}}>{{repoName this.frame.pr.repo}}</LinkTo>
                </b.Item>
                <b.Separator>/</b.Separator>
                {{#if this.stack}}
                  <b.Item data-test-kiln-pr-crumb>
                    <LinkTo
                      @route='stack'
                      @models={{this.stack.models}}
                      {{b.link}}
                    >{{this.stack.text}}</LinkTo>
                  </b.Item>
                  <b.Separator>/</b.Separator>
                {{/if}}
                <b.Item data-test-kiln-pr-crumb>
                  <b.Page>#{{this.frame.pr.number}} {{this.frame.pr.title}}</b.Page>
                </b.Item>
              </b.List>
            </Breadcrumb>
            {{#if this.position}}
              <span class='kiln-pill' data-test-kiln-pr-frame-position>{{this.position}}</span>
            {{/if}}
          {{/if}}
        </:default>
        <:actions>
          <Button @variant='outline' {{on 'click' this.refresh}}>Refresh</Button>
          {{#if this.frame}}
            <LinkOut @url={{this.frame.pr.url}} @text='Open on GitHub' class='kiln-toolbar-link' />
          {{/if}}
        </:actions>
      </ShellToolbar>
      {{#if this.problemText}}
        <Empty class='kiln-pr-problem' as |e|>
          <e.Header>
            <e.Title id='kiln-pr-frame-heading' data-test-kiln-pr-frame-problem>
              {{this.problemText}}
            </e.Title>
          </e.Header>
          <e.Content>
            {{#if this.prFrame.problem}}
              {{#each this.prFrame.problem.offers as |offer|}}
                {{#if (isAccount offer)}}
                  <Button
                    @variant='outline'
                    data-test-kiln-pr-frame-offer
                    {{on 'click' (fn this.useAccount (loginOf offer))}}
                  >Use {{loginOf offer}}</Button>
                {{else}}
                  <Button
                    @as='a'
                    href={{urlOf offer}}
                    target='_blank'
                    rel='noopener noreferrer'
                    data-test-kiln-pr-frame-offer
                  >Install Kiln on this repo</Button>
                {{/if}}
              {{/each}}
            {{else}}
              <Button @variant='outline' {{on 'click' this.retry}}>Try again</Button>
            {{/if}}
          </e.Content>
        </Empty>
      {{else if this.frame}}
        <article class='kiln-pr-article'>
          <header class='kiln-pr-head'>
            <p class='kiln-eyebrow' data-test-kiln-pr-frame-overline>Pull request ·
              {{this.frame.pr.repo}}</p>
            <h1 id='kiln-pr-frame-heading' class='kiln-pr-heading'>
              <span data-test-kiln-pr-frame-title>{{this.frame.pr.title}}</span>
              <span
                class='kiln-pr-number'
                data-test-kiln-pr-frame-number
              >#{{this.frame.pr.number}}</span>
            </h1>
            <p class='kiln-pr-sub' data-test-kiln-pr-frame-branches>
              {{#if (stateWord this.frame)}}
                <Badge @variant='secondary' data-test-kiln-pr-frame-state>{{stateWord
                    this.frame
                  }}</Badge>
              {{/if}}
              {{this.frame.pr.author}}
              wants to merge
              {{commitsText this.frame.counts.commits}}
              into
              <code>{{this.frame.pr.base}}</code>
              from
              <code>{{this.frame.pr.head}}</code>
            </p>
            {{#let (unreadableText this.frame.unreadable) as |notice|}}
              {{#if notice}}
                <Alert role='status' class='kiln-notice' as |alert|>
                  <alert.Description data-test-kiln-pr-frame-notice>{{notice}}</alert.Description>
                </Alert>
              {{/if}}
            {{/let}}
            {{#if this.member}}
              <ul class='kiln-pr-pills' aria-label='Signals' data-test-kiln-pr-frame-signals>
                {{#each (pillsOf this.member) as |kind|}}
                  <li><Signal @member={{this.member}} @kind={{kind}} /></li>
                {{/each}}
              </ul>
              {{#if this.group}}
                {{#unless this.showInspector}}
                  <LinksChips @member={{this.member}} @group={{this.group}} />
                {{/unless}}
              {{/if}}
            {{/if}}
          </header>
          <Tabs
            @value={{@model.tab.value}}
            @activationMode='manual'
            @name='pr'
            class='kiln-pr-tabset'
            as |t|
          >
            <div {{t.list variant='line'}} class='kiln-pr-tabs' aria-label='Pull request'>
              {{#each this.tabs key='id' as |tab|}}
                <LinkTo
                  @route='pr'
                  @models={{tab.models}}
                  data-test-kiln-pr-tab
                  {{t.trigger value=tab.id}}
                >
                  {{tab.tab.label}}
                  <Badge @variant='secondary' class='kiln-count'>{{tab.count}}</Badge>
                </LinkTo>
              {{/each}}
            </div>
            {{#each this.tabs key='id' as |tab|}}
              <t.Content @value={{tab.id}} class='kiln-pr-panel'>
                {{#if (isTab tab Tab.Conversation)}}
                  <Conversation @frame={{this.frame}} />
                {{else if (isTab tab Tab.Commits)}}
                  <Commits @frame={{this.frame}} />
                {{else if (isTab tab Tab.Checks)}}
                  <Checks @frame={{this.frame}} />
                {{else if (isTab tab Tab.Polish)}}
                  <PolishTab @frame={{this.frame}} />
                {{else if (isTab tab Tab.Documents)}}
                  <Documents @frame={{this.frame}} />
                {{else}}
                  <Files
                    @frame={{this.frame}}
                    @range={{this.range}}
                    @layout={{this.layout}}
                    @onRange={{this.setRange}}
                    @place={{this.place}}
                    @onPlace={{this.setPlace}}
                  />
                {{/if}}
              </t.Content>
            {{/each}}
          </Tabs>
        </article>
        {{#if this.showInspector}}
          <ShellInspector @label='Inspector' @hideable={{true}} data-test-kiln-pr-inspector>
            <PrInspector @frame={{this.frame}} @member={{this.member}} @group={{this.group}} />
          </ShellInspector>
        {{/if}}
        <LinksDialog />
      {{else}}
        <div class='kiln-pr-loading'>
          <h1 id='kiln-pr-frame-heading' class='kiln-muted'>Kiln reads the pull request.</h1>
          <Skeleton class='kiln-pr-skeleton' />
          <Skeleton class='kiln-pr-skeleton' />
        </div>
      {{/if}}
    </section>
  </template>
}
