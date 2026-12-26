import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import { service } from '@ember/service'
import { on } from '@ember/modifier'
import { Button, Skeleton } from '@ember-joinery/ember'
import { lineParam, parseLine, type Place, type PrFrame } from '@kiln/pr'
import { GroupKind, PolishSignal, isGreen, signalsOf, type Group, type Member } from '@kiln/stacks'
import type RouterService from '@ember/routing/router-service'
import type PrFrameService from 'kiln/services/pr-frame'
import type StackListService from 'kiln/services/stack-list'
import type { PrModel } from 'kiln/routes/pr'
import LinksDialog from 'kiln/components/stack-list/links-dialog'
import LinkOut from 'kiln/components/stack-list/link-out'
import ShellInspector from 'kiln/components/shell/inspector'
import ShellToolbar from 'kiln/components/shell/toolbar'
import { frameLayoutFor, watchWidth } from 'kiln/components/stack-list/layout'
import { FrameLayout, Tab } from 'kiln/enums'
import { prModels } from 'kiln/components/stack-list/text'
import { stackModels } from 'kiln/components/stack-list/group-head'
import { documentsOf } from './documents.gts'
import { BackLink, BottomBar } from './phone.gts'
import { Crumbs, FrameHead, Problem } from './head.gts'
import PrInspector from './inspector.gts'
import FrameTabs, { type TabItem } from './frame-tabs.gts'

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

  get phone(): boolean {
    return this.layout === FrameLayout.Phone
  }

  /**
   * The way back on a phone: the stack by the name of its plan, or the lists for a pull request in
   * no stack.
   */
  get back(): { text: string; models: [string, string, string] } | null {
    const frame = this.frame
    const group = frame ? this.stackList.memberOf(frame.pr.repo, frame.pr.number)?.group : null
    const models = group ? stackModels(group) : null
    return group && models ? { text: this.stackList.nameOf(group), models } : null
  }

  /** The group of the link chips, which take the place of the inspector in the other layouts. */
  get chipsGroup(): Group | null {
    return this.showInspector ? null : this.group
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
    return (this.phone ? Tab.phoneOrder : Tab.values).map(tab => ({
      tab,
      label: this.phone ? tab.shortLabel : tab.label,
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
          {{#if this.phone}}
            <BackLink @stack={{this.back}} @position={{this.position}} />
          {{else if this.frame}}
            <Crumbs @pr={{this.frame.pr}} @stack={{this.stack}} @position={{this.position}} />
          {{/if}}
        </:default>
        <:actions>
          {{! A phone has the actions in the bar at its bottom. }}
          {{#unless this.phone}}
            <Button @variant='outline' {{on 'click' this.refresh}}>Refresh</Button>
            {{#if this.frame}}
              <LinkOut
                @url={{this.frame.pr.url}}
                @text='Open on GitHub'
                class='kiln-toolbar-link'
              />
            {{/if}}
          {{/unless}}
        </:actions>
      </ShellToolbar>
      {{#if this.problemText}}
        <Problem
          @text={{this.problemText}}
          @problem={{this.prFrame.problem}}
          @onAccount={{this.useAccount}}
          @onRetry={{this.retry}}
        />
      {{else if this.frame}}
        <article class='kiln-pr-article'>
          <FrameHead
            @frame={{this.frame}}
            @member={{this.member}}
            @group={{this.chipsGroup}}
            @phone={{this.phone}}
          />
          <FrameTabs
            @tabs={{this.tabs}}
            @selected={{@model.tab.value}}
            @frame={{this.frame}}
            @range={{this.range}}
            @layout={{this.layout}}
            @onRange={{this.setRange}}
            @place={{this.place}}
            @onPlace={{this.setPlace}}
          />
        </article>
        {{#if this.phone}}
          <BottomBar @url={{this.frame.pr.url}} @onRefresh={{this.refresh}} />
        {{/if}}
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
