import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import { service } from '@ember/service'
import { on } from '@ember/modifier'
import { fn } from '@ember/helper'
import { LinkTo } from '@ember/routing'
import { Alert, Badge, Button, Empty, Icon, Skeleton, Tabs } from '@ember-joinery/ember'
import { ArrowLeft } from 'lucide'
import { lineParam, parseLine, unreadableText, type Place, type PrFrame } from '@kiln/pr'
import { PullRequestState } from '@kiln/github'
import {
  cardStateOf,
  checksText,
  GroupKind,
  PolishSignal,
  RestackSignal,
  isGreen,
  signalsOf,
  type Group,
  type Member,
} from '@kiln/stacks'
import { ago } from '@kiln/pr'
import type ClockService from 'kiln/services/clock'
import { toneOf } from 'kiln/components/stack-list/card-head'
import type RouterService from '@ember/routing/router-service'
import type HostService from 'kiln/services/host'
import type NavigationService from 'kiln/services/navigation'
import type PrFrameService from 'kiln/services/pr-frame'
import type { Offer } from 'kiln/services/pr-frame'
import type StackListService from 'kiln/services/stack-list'
import type { PrModel } from 'kiln/routes/pr'
import LinksChips from 'kiln/components/stack-list/links-chips'
import LinksDialog from 'kiln/components/stack-list/links-dialog'
import Signal from 'kiln/components/stack-list/signal'
import { frameLayoutFor, watchWidth } from 'kiln/components/stack-list/layout'
import { FrameLayout, Tab } from 'kiln/enums'
import { prModels } from 'kiln/components/stack-list/text'
import { stackModels } from 'kiln/components/stack-list/group-head'
import Checks from './checks.gts'
import Commits from './commits.gts'
import Conversation from './conversation.gts'
import Documents, { documentsOf } from './documents.gts'
import Files from './files.gts'
import PlanPanel from './plan-panel.gts'
import PolishTab from './polish.gts'
import StackRail from './rail.gts'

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
/** The header names a pull request that is not open: Merged or Closed. */
const stateWord = (frame: PrFrame) =>
  frame.state === PullRequestState.Open ? null : frame.state.label

/**
 * The PR frame (FR-9): one pull request in place, in the same window. The header has the title,
 * the number, the head and base, the state, the place in the stack and the five signals. The
 * tabs are Conversation, Commits, Checks, Files changed and Polish (FR-16 of the ladders and
 * insights PRD): each tab is a link of the
 * route, so Back and a reload keep it. On the desktop, the stack rail and the plan panel are next
 * to the page. In two panes (FR-25), the rail is next to the page, and link chips take the place
 * of the plan panel; in Files changed, the file list takes the place of the rail, and the rail is
 * a stack menu. On a phone (FR-24), the rail is a stack menu, with the chips.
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
  @service declare host: HostService
  @service declare navigation: NavigationService
  @service declare router: RouterService
  @service declare clock: ClockService

  @tracked layout: FrameLayout = FrameLayout.Desktop

  setWidth = (width: number): void => {
    this.layout = frameLayoutFor(width)
  }

  get frame(): PrFrame | null {
    return this.prFrame.frame
  }

  /**
   * The five signals, on the pull request of the answer with the restack need of the list. The
   * polish signal comes from the list (FR-14): No rounds when the list does not have the PR.
   */
  get member(): Member | null {
    const frame = this.frame
    if (frame === null) return null
    const listed = this.stackList.memberOf(frame.pr.repo, frame.pr.number)?.member
    return {
      pr: frame.pr,
      signals: { ...signalsOf(frame.pr), polish: listed?.signals.polish ?? PolishSignal.None },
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
   * The link to the stack page over the frame (board PullRequest): "Stack #5 · Playwright driver"
   * with the one plan of the stack, else "Stack #5". Null for a pull request in no GitHub stack.
   */
  get stackLink(): { text: string; models: [string, string, string] } | null {
    const frame = this.frame
    const group = frame ? this.stackList.memberOf(frame.pr.repo, frame.pr.number)?.group : null
    const models = group ? stackModels(group) : null
    if (!group || !models) return null
    const [line, ...more] = this.stackList.planOf(group)
    const stack = `Stack #${models[2]}`
    return { text: line && more.length === 0 ? `${stack} · ${line.prd.title}` : stack, models }
  }

  /** The rail is next to the page on the desktop, and in two panes except in Files changed. */
  get showRail(): boolean {
    if (this.layout === FrameLayout.Desktop) return true
    return this.layout === FrameLayout.Panes && this.args.model.tab !== Tab.Files
  }

  /** Only the desktop has room for the plan panel. The other layouts show its chips. */
  get showPlan(): boolean {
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

  /** The desktop app has no Back of a browser, so it keeps Back. Else the stack link goes back. */
  get showBack(): boolean {
    return this.host.host?.capabilities().build === 'desktop' || this.stackLink === null
  }

  /** "Updated 20 s ago": the last read of the list (board PullRequest). */
  get updated(): string {
    const at = this.stackList.updatedAt
    return at === null ? '' : `Updated ${ago(new Date(at).toISOString(), this.clock.clock.now())}`
  }

  /** Reads the list and the pull request again. */
  refresh = (): void => {
    this.stackList.refreshNow()
    void this.prFrame.refresh()
  }

  /** The place in the stack, for example "stack #5 · 3 of 4", or an empty text. */
  get stackPlace(): string {
    const stack = this.frame?.pr.stack
    return stack ? `stack #${stack.number} · ${stack.position} of ${stack.size}` : ''
  }

  /** The state of the head as a chip, as on the card of the stack page: "To review". */
  get chip(): { word: string; tone: string } | null {
    const member = this.member
    if (member === null) return null
    const state = cardStateOf(member)
    return { word: state.word, tone: toneOf(state) }
  }

  /** The checks of the head (board PullRequest): "12 checks passed", "1 failing" or "Checks run". */
  get checksLine(): { text: string; tone: string } | null {
    const pr = this.frame?.pr
    const text = pr ? checksText(pr) : ''
    if (!text) return null
    if (text === 'Checks run') return { text, tone: 'running' }
    return text.endsWith('failing')
      ? { text, tone: 'fail' }
      : { text: `${text} passed`, tone: 'pass' }
  }

  /** The head keeps the restack signal only when the branch needs a restack. */
  get needsRestack(): boolean {
    return this.member !== null && this.member.signals.restack !== RestackSignal.Ok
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
      class='kiln-pr-frame'
      aria-busy={{if this.prFrame.busy 'true' 'false'}}
      aria-labelledby='kiln-pr-frame-heading'
      data-layout={{this.layout.value}}
      data-test-kiln-pr-frame
      {{watchWidth this.setWidth}}
    >
      <div class='kiln-pr-top'>
        {{#if this.showBack}}
          <Button
            @variant='ghost'
            @size='sm'
            data-test-kiln-pr-frame-back
            {{on 'click' this.navigation.back}}
          ><Icon @icon={{ArrowLeft}} />Back</Button>
        {{/if}}
        {{#if this.stackLink}}
          <LinkTo
            @route='stack'
            @models={{this.stackLink.models}}
            class='kiln-pr-stack-link'
            data-test-kiln-pr-frame-stack
          ><Icon @icon={{ArrowLeft}} />{{this.stackLink.text}}</LinkTo>
        {{/if}}
        <span class='kiln-pr-top-end'>
          {{#if this.updated}}
            <span class='kiln-muted' data-test-kiln-pr-frame-updated>{{this.updated}}</span>
          {{/if}}
          <Button @variant='outline' @size='sm' {{on 'click' this.refresh}}>Refresh</Button>
        </span>
      </div>
      {{#if this.frame}}
        {{#unless this.showRail}}
          <StackRail @frame={{this.frame}} @tab={{@model.tab}} @menu={{true}} />
        {{/unless}}
      {{/if}}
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
        <div class='kiln-pr-layout' data-rail={{if this.showRail 'true' 'false'}}>
          {{#if this.showRail}}
            <StackRail @frame={{this.frame}} @tab={{@model.tab}} />
          {{/if}}
          <div class='kiln-pr-main'>
            <header class='kiln-pr-head'>
              <p class='kiln-muted kiln-pr-crumb' data-test-kiln-pr-frame-overline>
                <span>{{this.frame.pr.repo}}</span>
                {{#if this.stackPlace}}
                  ·
                  <span data-test-kiln-pr-frame-position>{{this.stackPlace}}</span>
                {{/if}}
              </p>
              <h1 id='kiln-pr-frame-heading' class='kiln-pr-heading'>
                <span data-test-kiln-pr-frame-title>{{this.frame.pr.title}}</span>
                <span
                  class='kiln-muted'
                  data-test-kiln-pr-frame-number
                >#{{this.frame.pr.number}}</span>
              </h1>
              <p class='kiln-pr-sub'>
                {{#if this.chip}}
                  <span
                    class='kiln-stack-state'
                    data-state={{this.chip.tone}}
                    data-test-kiln-pr-frame-state-chip
                  >{{this.chip.word}}</span>
                {{/if}}
                <span data-test-kiln-pr-frame-branches>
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
                </span>
              </p>
              {{#let (unreadableText this.frame.unreadable) as |notice|}}
                {{#if notice}}
                  <Alert role='status' class='kiln-notice' as |alert|>
                    <alert.Description data-test-kiln-pr-frame-notice>{{notice}}</alert.Description>
                  </Alert>
                {{/if}}
              {{/let}}
              {{#if this.member}}
                {{! Board PullRequest: the checks line. The review and the state are the chip. The
                  restack signal shows when the branch needs one, and the polish signal stays (FR-14). }}
                <p class='kiln-pr-checks-line'>
                  {{#if this.checksLine}}
                    <span
                      class='kiln-card-checks'
                      data-tone={{this.checksLine.tone}}
                      data-test-kiln-pr-frame-checks
                    >{{this.checksLine.text}}</span>
                  {{/if}}
                  <span class='kiln-signals' data-test-kiln-pr-frame-signals>
                    {{#if this.needsRestack}}
                      <Signal @member={{this.member}} @kind='restack' />
                    {{/if}}
                    <Signal @member={{this.member}} @kind='polish' />
                  </span>
                </p>
                {{#if this.group}}
                  {{#unless this.showPlan}}
                    <LinksChips @member={{this.member}} @group={{this.group}} />
                  {{/unless}}
                {{/if}}
              {{/if}}
            </header>
            <Tabs @value={{@model.tab.value}} @activationMode='manual' @name='pr' as |t|>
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
          </div>
          {{#if this.showPlan}}
            <PlanPanel @frame={{this.frame}} />
          {{/if}}
        </div>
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
