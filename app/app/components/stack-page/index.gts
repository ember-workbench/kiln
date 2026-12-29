import ShellToolbar from 'kiln/components/shell/toolbar'
import ShellInspector from 'kiln/components/shell/inspector'
import Component from '@glimmer/component'
import { cached } from '@glimmer/tracking'
import { service } from '@ember/service'
import { LinkTo } from '@ember/routing'
import { htmlSafe } from '@ember/template'
import { Breadcrumb } from '@ember-joinery/ember'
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
  type PrLinks,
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
import LinksDialog from 'kiln/components/stack-list/links-dialog'
import { mergeableOf } from 'kiln/components/stack-list/merge-action'
import { reviewSteps } from 'kiln/components/stack-page/review-todo'
import { StackActions, StackHead, StackTiles } from './head.gts'
import { StackMain } from './main.gts'
import { DecisionsCard, PrdCard, RequirementsCard } from './plan-cards.gts'
import type { DecisionRow, ItemRow, PlanProgress, Progress, ReqChip, Tile } from './rows.ts'
import { StackView } from 'kiln/enums'
import type ClockService from 'kiln/services/clock'
import type HostService from 'kiln/services/host'
import type StackListService from 'kiln/services/stack-list'
import type TeamHistoryService from 'kiln/services/team-history'

const RANK: Record<Progress, number> = { none: 0, draft: 1, review: 2, ready: 3 }
const WORD: Record<Progress, string> = {
  ready: 'Ready',
  review: 'To review',
  draft: 'Draft',
  none: 'No PR',
}

const progressOf = (member: Member | undefined): Progress =>
  member === undefined ? 'none' : member.pr.isDraft ? 'draft' : member.green ? 'ready' : 'review'

const numbers = (members: Member[]) =>
  [...new Set(members.map(member => member.pr.number))]
    .sort((a, b) => a - b)
    .map(n => `#${n}`)
    .join(', ')

interface Linked {
  member: Member
  links: PrLinks
}

/** A row for each ADR that the pull requests link. */
function adrRows(linked: Linked[]): DecisionRow[] {
  const adrs = new Map<string, { title: string; members: Member[] }>()
  for (const { member, links } of linked)
    for (const adr of links.adrs) {
      const entry = adrs.get(adr.label) ?? { title: adr.title, members: [] }
      entry.members.push(member)
      adrs.set(adr.label, entry)
    }
  return [...adrs].map(([id, adr]) => ({ id, text: `${adr.title}.`, prs: numbers(adr.members) }))
}

/** The pull requests of each decision that the work items of one plan link. */
function decisionMembers(linked: Linked[], prd: string): Map<string, Member[]> {
  const decisions = new Map<string, Member[]>()
  for (const { member, links } of linked)
    // Two plans can have a decision with the same ID: the panel shows the plan of the stack.
    for (const item of links.items.filter(item => item.prd.key === prd))
      for (const id of item.decisions) decisions.set(id, [...(decisions.get(id) ?? []), member])
  return decisions
}

type Estimated = ReturnType<typeof planItems>[number]

/** "2 days of 5 days are left. 3 of 4 work items have a pull request." */
function planNote(items: Estimated[], withPr: number): string {
  const estimated = items.filter(item => item.estimate !== null)
  const days = (some: Estimated[]) =>
    formatDays(some.reduce((sum, item) => sum + item.estimate!.median, 0))
  const left = estimated.filter(item => !item.state.finished)
  return [
    estimated.length ? `${days(left)} of ${days(estimated)} are left.` : '',
    `${withPr} of ${count(items.length, 'work item has', 'work items have')} a pull request.`,
  ]
    .filter(Boolean)
    .join(' ')
}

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
    return mergeableOf(this.group)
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
  get progress(): PlanProgress {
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
    const linked = (this.group?.members ?? []).flatMap(member => {
      const links = this.stackList.linksOf(member.pr)
      return links ? [{ member, links }] : []
    })
    return [
      ...adrRows(linked),
      ...[...decisionMembers(linked, line.prd.key)].map(([id, members]) => {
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
    const note = planNote(engine, this.rows.filter(row => row.pr).length)
    const team = mainTeamOf(items)
    const history = team === null ? null : this.teamHistory.of(team)
    const result =
      history && engine.some(item => item.estimate !== null)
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
    // The first rows of a list have no checks.
    const value = members.some(m => m.pr.partial)
      ? 'Not read yet'
      : `${pass} of ${members.length} pass`
    return { ...tile, value, note: '', alert: false }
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
          <StackActions
            @refresh={{this.stackList.refreshNow}}
            @topUrl={{this.topUrl}}
            @mergeable={{this.mergeable}}
            @merges={{this.host.merges}}
            @busy={{this.mergeBusy}}
            @merge={{this.stackList.merge}}
          /></:actions></ShellToolbar>
      <div class='kiln-stack-page'>

        <StackHead
          @overline={{this.overline}}
          @base={{this.group.base}}
          @title={{this.title}}
          @models={{this.planModels}}
          @prd={{this.line.prd.title}}
          @issue={{this.issue}}
          @updated={{this.updated}}
        />

        <StackTiles @tiles={{this.tiles}} @models={{this.planModels}} />

        <div class='kiln-stack-body'>
          <StackMain
            @group={{this.group}}
            @groups={{this.groups}}
            @title={{this.title}}
            @view={{this.view}}
            @onView={{this.changeView}}
            @next={{this.nextReview}}
          />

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
            <PrdCard
              @title={{this.line.prd.title}}
              @models={{this.planModels}}
              @meta={{this.prdMeta}}
              @pagePath={{this.pagePath}}
              @pagesUrl={{this.docs.pagesUrl}}
              @progress={{this.progress}}
              @rows={{this.rows}}
            />

            <RequirementsCard
              @coverage={{this.coverage}}
              @requirements={{this.requirements}}
              @waiting={{this.waiting}}
            />

            {{#if this.decisions.length}}
              <DecisionsCard @decisions={{this.decisions}} />
            {{/if}}
          {{/if}}
        </div>
      </ShellInspector>
      {{! The link chips of the pull requests open the links dialog (FR-7). }}
      <LinksDialog />
    </div>
  </template>
}
