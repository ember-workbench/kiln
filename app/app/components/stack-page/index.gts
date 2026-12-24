import ShellToolbar from 'kiln/components/shell/toolbar'
import ShellInspector from 'kiln/components/shell/inspector'
import Component from '@glimmer/component'
import { cached } from '@glimmer/tracking'
import { service } from '@ember/service'
import { LinkTo } from '@ember/routing'
import { on } from '@ember/modifier'
import { fn } from '@ember/helper'
import { htmlSafe } from '@ember/template'
import { asBadge, asButton, Breadcrumb, Button, Card, ToggleGroup } from '@ember-joinery/ember'
import { ago } from '@kiln/pr'
import {
  cardStateOf,
  CardState,
  ChecksSignal,
  ReviewSignal,
  workItemsOf,
  type Group,
  type Member,
  type PlanLine,
  type PlanWorkItem,
  type RepoDocs,
} from '@kiln/stacks'
import {
  describeDuration,
  forecast,
  formatDays,
  mainTeamOf,
  PlaceMode,
  planItems,
  TEAM_DEFAULT_ESTIMATE,
} from '@kiln/tracker'
import PrItem from 'kiln/components/stack-list/pr-item'
import LinksDialog from 'kiln/components/stack-list/links-dialog'
import { reviewSteps } from 'kiln/components/stack-page/review-todo'
import Graph from 'kiln/components/stack-list/graph'
import Tree from 'kiln/components/stack-list/tree'
import { Layout, StackView } from 'kiln/enums'
import type ClockService from 'kiln/services/clock'
import LinkOut from 'kiln/components/stack-list/link-out'
import type HostService from 'kiln/services/host'
import RailFoot from 'kiln/components/stack-list/rail-foot'
import type StackListService from 'kiln/services/stack-list'
import type TeamHistoryService from 'kiln/services/team-history'

/** How far the pull request of a work item is: the colour of its chips. */
type Progress = 'ready' | 'review' | 'draft' | 'none'

const RANK: Record<Progress, number> = { none: 0, draft: 1, review: 2, ready: 3 }
const WORD: Record<Progress, string> = {
  ready: 'Ready',
  review: 'To review',
  draft: 'Draft',
  none: 'No PR',
}

interface Tile {
  name: string
  value: string
  /** The small words after the value, for example "most likely 1.5". */
  accent: string
  /** The colour of the accent: ok (green) for the mean health, as on board Main. */
  tone?: 'ok'
  note: string
  /** The words of the link to the Plan page, or an empty text. */
  link: string
  alert: boolean
}

interface ItemRow {
  id: string
  title: string
  pr: string
  state: Progress
  word: string
}

interface ReqChip {
  id: string
  state: Progress
  note: string
}

interface DecisionRow {
  id: string
  text: string
  prs: string
}

const is = (a: unknown, b: unknown) => a === b

const progressOf = (member: Member | undefined): Progress =>
  member === undefined ? 'none' : member.pr.isDraft ? 'draft' : member.green ? 'ready' : 'review'

const numbers = (members: Member[]) =>
  [...new Set(members.map(member => member.pr.number))]
    .sort((a, b) => a - b)
    .map(n => `#${n}`)
    .join(', ')

const AND = new Intl.ListFormat('en', { type: 'conjunction' })

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/**
 * The stack page (FR-17 and FR-18 of the ladders and insights PRD, board Main): the crumbs, the
 * name of the stack and its chips, the four tiles, the pull requests top first, and the plan
 * panel. The name is the title of the PRD when the stack has one plan, else "Stack #n" (DEC-8).
 * The Plan tile gives the forecast of the plan when the team has a history (Kiln Tracker FR-24),
 * else the work items. The plan panel shows each work item of the plan, the requirements with the
 * state of the pull request that covers them, and the decisions of the stack (DEC-12).
 */
export default class StackPage extends Component<{
  Args: {
    repo: string
    number: number
    view?: StackView
    onView?: (view: StackView) => void
  }
}> {
  @service('stack-list') declare stackList: StackListService
  @service declare host: HostService
  @service('team-history') declare teamHistory: TeamHistoryService
  @service declare clock: ClockService

  views = StackView.values
  wide = Layout.Wide

  get view(): StackView {
    return this.args.view ?? StackView.Ladders
  }

  /** A click on the selected item gives no value. The page always shows one view. */
  changeView = (value: string | string[]): void => {
    const view = typeof value === 'string' ? StackView.valueFor(value) : undefined
    if (view !== undefined) this.args.onView?.(view)
  }

  /** The group of the stack, for the Graph and the Tree, which take a list of groups. */
  get groups(): Group[] {
    return this.group ? [this.group] : []
  }

  /** "Updated 20 s ago": the last read of the list (board Main). */
  get updated(): string {
    const at = this.stackList.updatedAt
    return at === null ? '' : `Updated ${ago(new Date(at).toISOString(), this.clock.clock.now())}`
  }

  /**
   * The pull request to review next: bottom first, the first that waits for its first review of
   * the reader. The rail marks it in amber (board Main).
   */
  get nextReview(): Member | null {
    const members = [...(this.group?.members ?? [])].reverse()
    return members.find(m => !m.pr.isDraft && m.signals.review === ReviewSignal.Required) ?? null
  }

  /** True while the demo merges: a second click sends no second merge. */
  get mergeBusy(): boolean {
    return this.stackList.merging !== null
  }

  /** The bottom pull request, when it is ready to merge: the header offers "Merge #n". */
  get mergeable(): Member | null {
    const bottom = this.group?.members.at(-1)
    return bottom && cardStateOf(bottom) === CardState.ReadyToMerge ? bottom : null
  }

  /** The status, the owner and the last update of the PRD page, or null with no page. */
  get prdMeta(): { status: string; byline: string } | null {
    const meta = this.line
      ? this.stackList.prdPageOf(this.args.repo, this.line.prd.key)?.cards?.meta
      : null
    if (!meta) return null
    const byline = [meta.owner, meta.updated ? `updated ${meta.updated}` : ''].filter(Boolean)
    return { status: meta.status, byline: byline.length ? `${byline.join(' · ')}.` : '' }
  }

  get group(): Group | null {
    return this.stackList.stackOf(this.args.repo, this.args.number)
  }

  get lines(): PlanLine[] {
    return this.group ? this.stackList.planOf(this.group) : []
  }

  /** The plan of the stack: its first PRD. A stack has one plan in the normal case. */
  get line(): PlanLine | null {
    return this.lines[0] ?? null
  }

  get docs(): RepoDocs | null {
    const links = this.stackList.repoLinks.get(this.args.repo)
    return links?.state === 'ok' ? links.docs : null
  }

  get title(): string {
    const [line, ...more] = this.lines
    return line && more.length === 0 ? line.prd.title : `Stack #${this.args.number}`
  }

  get overline(): string {
    const group = this.group
    if (!group) return `Stack #${this.args.number} · ${this.args.repo}`
    return `Stack #${this.args.number} · ${count(group.members.length, 'pull request', 'pull requests')} · base`
  }

  /** The route models of the Plan page of the plan, or null. */
  get planModels(): [string, string, string] | null {
    const line = this.line
    if (!line) return null
    const [owner, repo] = this.args.repo.split('/') as [string, string]
    return [owner, repo, line.prd.key]
  }

  /** The issue of the project or epic of the plan, for example "HAR-58", or an empty text. */
  get issue(): string {
    const url = this.line?.project?.url ?? ''
    return /[A-Z][A-Z0-9]*-\d+/.exec(url)?.[0] ?? ''
  }

  /** The top pull request: "Open on GitHub" opens it. */
  get topUrl(): string | null {
    return this.group?.members[0]?.pr.url ?? null
  }

  /** The pull request of each work item of the plan, by ID. */
  get memberByItem(): Map<string, Member> {
    const line = this.line
    const byItem = new Map<string, Member>()
    if (!line) return byItem
    for (const member of this.group?.members ?? [])
      for (const item of this.stackList.linksOf(member.pr)?.items ?? [])
        if (item.prd.key === line.prd.key && !byItem.has(item.id)) byItem.set(item.id, member)
    return byItem
  }

  /** Each work item of the plan from links.json, else the work items of the stack. */
  get planItems(): PlanWorkItem[] {
    const line = this.line
    if (!line) return []
    const all = this.docs ? workItemsOf(this.docs.links, line.prd.key) : []
    if (all.length) return all
    return line.items.map(({ id }) => ({
      id,
      title: '',
      team: null,
      state: null,
      estimate: null,
      blockers: [],
    }))
  }

  get rows(): ItemRow[] {
    const byItem = this.memberByItem
    return this.planItems.map(item => {
      const member = byItem.get(item.id)
      const state = progressOf(member)
      return {
        id: item.id,
        title: item.title,
        pr: member ? `#${member.pr.number}` : '',
        state,
        // A change request makes the short word Re-review, as on the card of the pull request.
        word:
          member && cardStateOf(member) === CardState.ReReview
            ? CardState.ReReview.word
            : WORD[state],
      }
    })
  }

  /** The parts of the progress bar of the PRD card, with their counts. */
  get progress() {
    const of = (state: Progress) => this.rows.filter(row => row.state === state).length
    const parts = [
      { state: 'ready', count: of('ready'), word: 'ready', legend: 'ready' },
      { state: 'review', count: of('review'), word: 'in review', legend: 'in review' },
      { state: 'draft', count: of('draft'), word: 'draft', legend: 'draft' },
      { state: 'none', count: of('none'), word: 'with no pull request', legend: 'not started' },
    ]
    return {
      parts: parts.map(part => ({ ...part, style: htmlSafe(`flex-grow: ${part.count}`) })),
      label: `Work items: ${parts.map(part => `${part.count} ${part.word}`).join(', ')}`,
    }
  }

  /** The requirements of the work items of the plan, by work item ID. */
  get reqsByItem(): Map<string, readonly string[]> {
    const line = this.line
    const out = new Map<string, readonly string[]>()
    if (!line) return out
    const cards = this.stackList.prdPageOf(this.args.repo, line.prd.key)?.cards
    const links = new Map(
      (this.group?.members ?? []).flatMap(member =>
        (this.stackList.linksOf(member.pr)?.items ?? []).map(item => [item.id, item.reqs] as const),
      ),
    )
    for (const item of this.planItems) {
      const fromLinks = this.docs?.links.items[`${line.prd.key}#${item.id}`]?.reqs
      out.set(item.id, fromLinks ?? cards?.work.get(item.id)?.reqs ?? links.get(item.id) ?? [])
    }
    return out
  }

  /**
   * Each requirement of the PRD page (else of links.json), with the state of the furthest pull
   * request that covers it.
   */
  get requirements(): ReqChip[] {
    const line = this.line
    if (!line) return []
    const byReq = new Map<string, ItemRow[]>()
    for (const row of this.rows)
      for (const req of this.reqsByItem.get(row.id) ?? [])
        byReq.set(req, [...(byReq.get(req) ?? []), row])
    const cards = this.stackList.prdPageOf(this.args.repo, line.prd.key)?.cards
    const ids = cards?.reqs.size ? [...cards.reqs.keys()] : [...byReq.keys()]
    return ids.map(id => {
      const rows = byReq.get(id) ?? []
      const best = rows.reduce<ItemRow | null>(
        (a, b) => (a === null || RANK[b.state] > RANK[a.state] ? b : a),
        null,
      )
      const state = best?.state ?? 'none'
      const where = best ? `${best.id}, ${best.pr || 'no pull request'}` : 'no work item'
      return { id, state, note: `${cards?.reqs.get(id)?.title ?? id}: ${where}` }
    })
  }

  /** The requirements that no pull request covers yet, by their work item: "FR-8 and FR-9 wait on WI-5." */
  get waiting(): string {
    const line = this.line
    if (!line) return ''
    const byItem = new Map<string, string[]>()
    for (const req of this.requirements.filter(req => req.state === 'none'))
      for (const row of this.rows.filter(row => this.reqsByItem.get(row.id)?.includes(req.id)))
        byItem.set(row.id, [...(byItem.get(row.id) ?? []), req.id])
    return [...byItem]
      .map(([id, reqs]) => `${AND.format(reqs)} ${reqs.length === 1 ? 'waits' : 'wait'} on ${id}.`)
      .join(' ')
  }

  /** "7 of 9 covered": the functional requirements with a pull request, as the board counts. */
  get coverage(): string {
    const functional = this.requirements.filter(req => req.id.startsWith('FR-'))
    const covered = functional.filter(req => req.state !== 'none').length
    return `${covered} of ${functional.length} covered`
  }

  /** The ADRs and the decisions that the work items of the stack link, with their pull requests. */
  get decisions(): DecisionRow[] {
    const line = this.line
    if (!line) return []
    const cards = this.stackList.prdPageOf(this.args.repo, line.prd.key)?.cards
    const adrs = new Map<string, { title: string; members: Member[] }>()
    const decisions = new Map<string, Member[]>()
    for (const member of this.group?.members ?? []) {
      const links = this.stackList.linksOf(member.pr)
      for (const adr of links?.adrs ?? []) {
        const entry = adrs.get(adr.label) ?? { title: adr.title, members: [] }
        entry.members.push(member)
        adrs.set(adr.label, entry)
      }
      // Two plans can have a decision with the same ID: the panel shows the plan of the stack.
      const items = links?.items.filter(item => item.prd.key === line.prd.key) ?? []
      for (const item of items)
        for (const id of item.decisions) decisions.set(id, [...(decisions.get(id) ?? []), member])
    }
    return [
      ...[...adrs].map(([id, adr]) => ({ id, text: `${adr.title}.`, prs: numbers(adr.members) })),
      ...[...decisions].map(([id, members]) => {
        const card = cards?.decisions.get(id)
        return { id, text: card?.text || card?.title || '', prs: numbers(members) }
      }),
    ]
  }

  /** The Plan tile: the forecast when the team has a history, else the work items (FR-17). */
  @cached
  get planTile(): Tile {
    const tile = { name: 'Plan', accent: '', link: '', alert: false }
    const items = this.planItems
    if (!this.line || items.length === 0)
      return { ...tile, value: 'No plan', note: 'The pull requests of this stack link no plan.' }
    const engine = planItems(items)
    const estimated = engine.filter(item => item.estimate !== null)
    const total = estimated.reduce((sum, item) => sum + item.estimate!.median, 0)
    const left = estimated
      .filter(item => !item.state.finished)
      .reduce((sum, item) => sum + item.estimate!.median, 0)
    const withPr = this.rows.filter(row => row.pr).length
    const note = [
      estimated.length ? `${formatDays(left)} of ${formatDays(total)} are left.` : '',
      `${withPr} of ${count(items.length, 'work item has', 'work items have')} a pull request.`,
    ]
      .filter(Boolean)
      .join(' ')
    const team = mainTeamOf(items)
    const history = team === null ? null : this.teamHistory.of(team)
    const result =
      history && estimated.length
        ? forecast(engine, history, {
            mode: PlaceMode.Blockers,
            defaultEstimate: TEAM_DEFAULT_ESTIMATE,
          })
        : null
    if (result?.ready) {
      const time = describeDuration(result.days)
      return {
        ...tile,
        value: `${time.min} to ${time.max} ${time.unit.value}`,
        accent: `most likely ${time.median}`,
        note,
        link: 'See the forecast',
      }
    }
    return {
      ...tile,
      value: count(items.length, 'work item', 'work items'),
      note,
      link: 'See the plan',
    }
  }

  get polishTile(): Tile {
    const members = this.group?.members ?? []
    const polished = members.filter(m => m.signals.polish.rounds > 0)
    const tile = { name: 'Polish', link: '', alert: false }
    if (polished.length === 0)
      return { ...tile, value: 'No rounds', accent: '', note: `0 of ${members.length} polished.` }
    const healths = polished.flatMap(m =>
      m.signals.polish.health === null ? [] : [m.signals.polish.health],
    )
    const mean = healths.reduce((a, b) => a + b, 0) / Math.max(1, healths.length)
    const rounds = polished.reduce((sum, m) => sum + m.signals.polish.rounds, 0)
    const stale = members.filter(m => m.signals.polish.due).length
    const staleText =
      stale === 0 ? '' : stale === 1 ? ' One ladder is stale.' : ` ${stale} ladders are stale.`
    return {
      ...tile,
      value: healths.length ? String(Number(mean.toFixed(1))) : '?',
      accent: 'mean health',
      tone: 'ok' as const,
      note: `${polished.length} of ${members.length} polished in ${count(rounds, 'round', 'rounds')}.${staleText}`,
    }
  }

  get reviewTile(): Tile {
    const todo = reviewSteps(this.group?.members ?? [])
    const text = todo.join(', then ')
    return {
      name: 'Review',
      value: todo.length ? `${todo.length} to do` : 'None to do',
      accent: '',
      note: todo.length
        ? `${text.charAt(0).toUpperCase()}${text.slice(1)}.`
        : 'No pull request waits for a review.',
      link: '',
      alert: false,
    }
  }

  get checksTile(): Tile {
    const members = this.group?.members ?? []
    const failing = [...members].reverse().filter(m => m.signals.checks === ChecksSignal.Fail)
    const pass = members.filter(m => m.signals.checks === ChecksSignal.Pass).length
    const tile = { name: 'Checks', accent: '', link: '' }
    // The names of the failed checks, when Kiln read them all: "#142: e2e (webkit)." (board Main).
    const named = failing.map(m => {
      const names = this.stackList.failedChecks.get(m.pr.id)
      return names?.length ? `#${m.pr.number}: ${names.join(', ')}` : null
    })
    if (failing.length)
      return {
        ...tile,
        value: `${failing.length} failing`,
        note: named.every(Boolean)
          ? `${named.join('; ')}.`
          : `Checks fail on ${failing.map(m => `#${m.pr.number}`).join(', ')}.`,
        alert: true,
      }
    return { ...tile, value: `${pass} of ${members.length} pass`, note: '', alert: false }
  }

  get tiles(): Tile[] {
    return [this.planTile, this.polishTile, this.reviewTile, this.checksTile]
  }

  /** Why the plan panel cannot show the plan, or null. */
  get message(): string | null {
    const group = this.group
    if (!group) return `Kiln has no Stack #${this.args.number} of ${this.args.repo} in your list.`
    if (this.lines.length === 0) return 'The pull requests of this stack link no plan.'
    for (const line of this.lines) {
      const message = this.stackList.prdPageOf(group.repo, line.prd.key)?.message
      if (message) return message
    }
    return null
  }

  get pagePath(): string | null {
    return this.line ? this.stackList.pagePathOf(this.args.repo, this.line.prd.key) : null
  }

  <template>
    <div class='kiln-page' data-test-kiln-stack-page>
      <ShellToolbar><:default><Breadcrumb class='kiln-crumbs' as |b|>
            <b.List>
              <b.Item data-test-kiln-stack-crumb>
                <LinkTo @route='index' {{b.link}}>Stacks</LinkTo>
              </b.Item>
              <b.Separator>/</b.Separator>
              <b.Item data-test-kiln-stack-crumb>{{@repo}}</b.Item>
              <b.Separator>/</b.Separator>
              <b.Item data-test-kiln-stack-crumb><b.Page>Stack #{{@number}}</b.Page></b.Item>
            </b.List>
          </Breadcrumb></:default><:actions>
          <Button
            @variant='outline'
            data-test-kiln-stack-action
            {{on 'click' this.stackList.refreshNow}}
          >Refresh</Button>
          {{#if this.topUrl}}
            <LinkOut
              @url={{this.topUrl}}
              @text='Open on GitHub'
              data-test-kiln-stack-action
              {{asButton variant='outline'}}
            />
          {{/if}}
          {{! Kiln plan WI-6 (the merge box) is not built: Merge opens the merge box of GitHub.
            Only the demo merges in its store (TP-9). The two look the same (board Main). }}
          {{#if this.mergeable}}
            {{#if this.host.merges}}
              <Button
                disabled={{this.mergeBusy}}
                data-test-kiln-stack-action
                data-test-kiln-stack-merge
                {{on 'click' (fn this.stackList.merge this.mergeable.pr)}}
              >Merge #{{this.mergeable.pr.number}}</Button>
            {{else}}
              <LinkOut
                @url={{this.mergeable.pr.url}}
                @text='Merge #{{this.mergeable.pr.number}}'
                data-test-kiln-stack-action
                data-test-kiln-stack-merge
                {{asButton}}
              />
            {{/if}}
          {{/if}}</:actions></ShellToolbar>
      <div class='kiln-stack-page'>

        <header class='kiln-stack-head'>
          <div class='kiln-stack-name'>
            <p class='kiln-stack-overline' data-test-kiln-stack-overline>
              <span class='kiln-stack-overline-words'>{{this.overline}}</span>
              {{#if this.group}}<code>{{this.group.base}}</code>{{/if}}
            </p>
            <h1 class='kiln-stack-title' data-test-kiln-stack-title>{{this.title}}</h1>
            <div class='kiln-stack-chips'>
              {{#if this.planModels}}
                <LinkTo
                  @route='plan'
                  @models={{this.planModels}}
                  class='kiln-stack-prd-chip'
                  data-test-kiln-stack-chip
                  {{asBadge variant='secondary'}}
                >PRD · {{this.line.prd.title}}</LinkTo>
              {{/if}}
              {{#if this.issue}}
                <span
                  class='kiln-stack-issue'
                  data-test-kiln-stack-chip
                  {{asBadge variant='outline'}}
                >{{this.issue}}</span>
              {{/if}}
              {{#if this.planModels}}
                <span>The name of the stack comes from its plan.</span>
              {{/if}}
              {{#if this.updated}}
                <span aria-hidden='true'>·</span>
                <span>{{this.updated}}</span>
              {{/if}}
            </div>
          </div>
        </header>

        {{! The board draws four plain tiles: a Joinery Card has a header and a body, too much here. }}
        <ul class='kiln-stack-tiles' aria-label='The stack at a glance'>
          {{#each this.tiles as |tile|}}
            <li class='kiln-stack-tile' data-test-kiln-stack-tile>
              <span class='kiln-stack-tile-name' data-test-kiln-stack-tile-name>{{tile.name}}</span>
              <span
                class='kiln-stack-tile-value {{if tile.alert "kiln-stack-tile-alert"}}'
                data-test-kiln-stack-tile-value
              >{{tile.value}}
                {{#if tile.accent}}<span
                    class='kiln-stack-tile-accent'
                    data-tone={{tile.tone}}
                  >{{tile.accent}}</span>{{/if}}</span>
              <span class='kiln-stack-tile-note'>
                <span data-test-kiln-stack-tile-note>{{tile.note}}</span>
                {{#if this.planModels}}
                  {{#if tile.link}}
                    <LinkTo
                      @route='plan'
                      @models={{this.planModels}}
                      data-test-kiln-stack-tile-link
                    >{{tile.link}}</LinkTo>
                  {{/if}}
                {{/if}}
              </span>
            </li>
          {{/each}}
        </ul>

        <div class='kiln-stack-body'>
          <section
            class='kiln-stack-main'
            aria-labelledby='kiln-stack-prs'
            data-view={{this.view.value}}
            data-test-kiln-stack-main
          >
            <div class='kiln-stack-main-head'>
              <h2 id='kiln-stack-prs' class='kiln-stack-h2'>The stack, top first</h2>
              <ToggleGroup
                @type='single'
                @value={{this.view.value}}
                @onValueChange={{this.changeView}}
                @size='sm'
                class='kiln-stack-view'
                aria-label='View'
                as |g|
              >
                {{#each this.views as |view|}}
                  <g.Item @value={{view.value}}>{{view.label}}</g.Item>
                {{/each}}
              </ToggleGroup>
            </div>
            {{#if this.group}}
              {{#if (is this.view StackView.Graph)}}
                <Graph @groups={{this.groups}} />
              {{else if (is this.view StackView.Tree)}}
                <Tree @groups={{this.groups}} @label={{this.title}} @layout={{this.wide}} />
              {{else}}
                <ol class='kiln-prs'>
                  {{#each this.group.members key='pr.id' as |member|}}
                    <PrItem
                      @member={{member}}
                      @group={{this.group}}
                      @current={{is member this.nextReview}}
                    />
                  {{/each}}
                </ol>
                <RailFoot @group={{this.group}} />
              {{/if}}
            {{/if}}
          </section>

        </div>
      </div>
      {{! The three panes (TP-10): the plan column of the ladders board is the inspector. }}
      <ShellInspector @label='Plan' data-test-kiln-stack-plan-inspector>
        <div class='kiln-inspector-head'><h2>Plan</h2></div>
        <div class='kiln-inspector-body kiln-stack-plan' data-test-kiln-stack-plan>
          {{#if this.message}}
            <p class='kiln-muted' data-test-kiln-stack-plan-message>{{this.message}}</p>
          {{/if}}
          {{#if this.planModels}}
            <Card class='kiln-card kiln-stack-prd' as |c|>
              <c.Header>
                <span class='kiln-stack-prd-kind'>
                  <span class='kiln-stack-tile-name'>PRD</span>
                  {{#if this.prdMeta.status}}
                    <span
                      class='kiln-stack-state'
                      data-state='ready'
                      data-test-kiln-stack-prd-status
                    >{{this.prdMeta.status}}</span>
                  {{/if}}
                </span>
                <c.Title>
                  <h2 class='kiln-stack-prd-title'>
                    <LinkTo
                      @route='plan'
                      @models={{this.planModels}}
                    >{{this.line.prd.title}}</LinkTo>
                  </h2>
                </c.Title>
                {{#if this.pagePath}}
                  <c.Description data-test-kiln-stack-prd-source>From
                    <code>{{this.pagePath}}</code>
                    at the head of the default branch.
                    {{this.prdMeta.byline}}</c.Description>
                {{/if}}
              </c.Header>
              <c.Content class='kiln-stack-prd-body'>
                {{! A segmented bar: the Joinery Progress shows one value, and the board shows four. }}
                <div
                  class='kiln-stack-progress'
                  role='img'
                  aria-label={{this.progress.label}}
                  data-test-kiln-stack-progress
                >
                  {{#each this.progress.parts as |part|}}
                    <span data-state={{part.state}} style={{part.style}}></span>
                  {{/each}}
                </div>
                <ul class='kiln-stack-legend' aria-hidden='true'>
                  {{#each this.progress.parts as |part|}}
                    <li data-state={{part.state}}>{{part.count}} {{part.legend}}</li>
                  {{/each}}
                </ul>
                <ol class='kiln-stack-items'>
                  {{#each this.rows as |row|}}
                    <li class='kiln-stack-item' data-test-kiln-plan-item>
                      <span class='kiln-stack-item-id'>{{row.id}}</span>
                      <span class='kiln-stack-item-title'>{{row.title}}</span>
                      <span class='kiln-stack-item-pr'>{{row.pr}}</span>
                      <span class='kiln-stack-state' data-state={{row.state}}>{{row.word}}</span>
                    </li>
                  {{/each}}
                </ol>
                <div class='kiln-stack-actions'>
                  <LinkTo
                    @route='plan'
                    @models={{this.planModels}}
                    data-test-kiln-stack-open-plan
                    {{asButton}}
                  >Open the plan</LinkTo>
                  {{#if this.docs.pagesUrl}}
                    <LinkOut
                      @url={{this.docs.pagesUrl}}
                      @text='Knowledge base'
                      {{asButton variant='outline'}}
                    />
                  {{/if}}
                </div>
              </c.Content>
            </Card>

            <Card class='kiln-card' as |c|>
              <c.Header class='kiln-stack-card-head'>
                <c.Title><h2 class='kiln-stack-h3'>Requirements</h2></c.Title>
                <span class='kiln-muted' data-test-kiln-plan-coverage>{{this.coverage}}</span>
              </c.Header>
              <c.Content>
                <ul class='kiln-stack-reqs'>
                  {{#each this.requirements as |req|}}
                    <li
                      class='kiln-stack-req'
                      data-state={{req.state}}
                      title={{req.note}}
                      data-test-kiln-plan-req
                    >{{req.id}}</li>
                  {{/each}}
                </ul>
                <p class='kiln-stack-small'>The colour of each requirement is the state of the
                  furthest pull request that covers it.
                  {{#if this.waiting}}<span
                      data-test-kiln-plan-req-wait
                    >{{this.waiting}}</span>{{/if}}</p>
              </c.Content>
            </Card>

            {{#if this.decisions.length}}
              <Card class='kiln-card' as |c|>
                <c.Header><c.Title><h2 class='kiln-stack-h3'>Decisions</h2></c.Title></c.Header>
                <c.Content>
                  <ul class='kiln-stack-decisions'>
                    {{#each this.decisions as |decision|}}
                      <li data-test-kiln-plan-decision>
                        <span class='kiln-stack-decision-id'>{{decision.id}}</span>
                        <span>{{decision.text}}
                          <span class='kiln-muted'>{{decision.prs}}</span></span>
                      </li>
                    {{/each}}
                  </ul>
                </c.Content>
              </Card>
            {{/if}}
          {{/if}}
        </div>
      </ShellInspector>
      {{! The link chips of the pull requests open the links dialog (FR-7). }}
      <LinksDialog />
    </div>
  </template>
}
