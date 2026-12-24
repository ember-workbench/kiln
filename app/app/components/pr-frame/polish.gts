import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import { service } from '@ember/service'
import { fn } from '@ember/helper'
import { htmlSafe } from '@ember/template'
import { Tabs } from '@ember-joinery/ember'
import { TimelineKind, type PrFrame } from '@kiln/pr'
import { planLines, reportPage, type Ladder, type ReportPage } from '@kiln/stacks'
import type { Read } from '@kiln/github'
import {
  httpsUrl,
  InsightHint,
  isOlder,
  PolishHead,
  roundId,
  RoundCard,
  RoundFindings,
  RoundHeading,
  RoundReport,
  RoundTiles,
  type Rung,
} from './round.gts'
import type StackListService from 'kiln/services/stack-list'
import type ClipboardService from 'kiln/services/clipboard'
import { prModels } from 'kiln/components/stack-list/text'
import { gatesOf } from 'kiln/polish-review'
import { Tab } from 'kiln/enums'

/**
 * The Polish tab of the PR frame (FR-16 and FR-24 of the ladders and insights PRD, board
 * PullRequest): the polish ladder of the pull request, the rounds as a vertical tab list, newest
 * first, and the detail of the selected round. The detail comes from the findings of the rung,
 * else from the marker review of the round (DEC-11). "Open the report" opens the report page of
 * the round in Kiln, from the knowledge base. A pull request that is evidence of a Coder insights
 * group shows a hint.
 */
export default class PolishTab extends Component<{ Args: { frame: PrFrame } }> {
  @service('stack-list') declare stackList: StackListService
  @service declare clipboard: ClipboardService

  /** The round that the user selected and its pull request, or null for the newest round. */
  @tracked picked: { pr: string; round: string } | null = null

  get #pr(): string {
    const { repo, number } = this.args.frame.pr
    return `${repo}#${number}`
  }

  get ladder(): Read<Ladder> | null {
    return this.stackList.ladderOf(this.args.frame.pr)
  }

  /** The rungs, newest first. */
  get rungs(): readonly Rung[] {
    return [...(this.ladder?.rungs ?? [])].reverse()
  }

  /** The selected round. Another pull request opens at its newest round. */
  get selected(): string {
    const picked = this.picked?.pr === this.#pr ? this.picked.round : null
    if (picked !== null && this.rungs.some(rung => roundId(rung) === picked)) return picked
    return this.rungs[0] === undefined ? '' : roundId(this.rungs[0])
  }

  get hint() {
    return this.stackList.insightOf(this.args.frame.pr)
  }

  get emptyText(): string {
    return `No rounds yet. Run polish-once on ${this.args.frame.pr.head}.`
  }

  /** "3 rounds · level medium · up to date at a1c9e02 · posted by kiln[bot]" (board PullRequest). */
  get summary(): string {
    const count = this.rungs.length
    const { pr } = this.args.frame
    const status = this.stackList.memberOf(pr.repo, pr.number)?.member.signals.polish.statusText
    const level = this.rungs[0]?.level
    const author = this.rungs[0]?.author
    return [
      `${count} ${count === 1 ? 'round' : 'rounds'}`,
      level ? `level ${level}` : '',
      status ? `${status.charAt(0).toLowerCase()}${status.slice(1)}` : '',
      author ? `posted by ${author}` : '',
    ]
      .filter(Boolean)
      .join(' · ')
  }

  /** The summary, or an empty text with no round. */
  get headSummary(): string {
    return this.rungs.length ? this.summary : ''
  }

  /** One decimal when a health of the ladder has one (8.4), else none (72). */
  get #decimals(): number {
    const all = this.rungs.flatMap(rung => rung.health)
    return all.some(h => h !== null && !Number.isInteger(h)) ? 1 : 0
  }

  word = (health: number | null | undefined): string =>
    health === null || health === undefined ? '?' : health.toFixed(this.#decimals)

  before = (rung: Rung): string => this.word(rung.health[0])
  after = (rung: Rung): string => this.word(rung.health.at(-1))

  /** "+0.3": the change of the round, or an empty text when a health is missing. */
  delta = (rung: Rung): string => {
    const [from, to] = [rung.health[0], rung.health.at(-1)]
    if (from === null || from === undefined || to === null || to === undefined) return ''
    const change = Number((to - from).toFixed(this.#decimals))
    return `${change < 0 ? '−' : '+'}${Math.abs(change).toFixed(this.#decimals)}`
  }

  /** The bar of a round card: the health after the round on a scale of 10, or of 100. */
  // shortcut: the scale comes from the decimals of the ladder; read it from tree.json when skillsaw writes it.
  bar = (rung: Rung) => {
    const health = rung.health.at(-1) ?? 0
    const width = Math.min(100, Math.max(0, this.#decimals === 1 ? health * 10 : health))
    return htmlSafe(`inline-size: ${width}%`)
  }

  /** "Start: health 6.8, before round 1.", or an empty text. */
  get start(): string {
    const first = this.rungs.at(-1)
    const health = first?.health[0]
    return health === null || health === undefined
      ? ''
      : `Start: health ${this.word(health)}, before round 1.`
  }

  /** The findings as fixed · accepted · not fixed, for example "2 · 0 · 0". */
  tally = (rung: Rung): string =>
    ['fixed', 'accepted', 'not-fixed']
      .map(state => (rung.findings ?? []).filter(f => f.state === state).length)
      .join(' · ')

  /** The report page of the rung in the knowledge base, or null. */
  report = (rung: Rung): ReportPage | null => {
    const links = this.stackList.repoLinks.get(this.args.frame.pr.repo)
    return links?.state === 'ok' ? reportPage(links.docs, rung.url) : null
  }

  /** The address of the report for the team: in the knowledge base, else its claude.ai link. */
  teamLink = (rung: Rung): string | null => this.report(rung)?.url ?? httpsUrl(rung)

  /** The models of the polish report route for a round. */
  reportModels = (rung: Rung): [string, string, number, number] => {
    const [owner = '', repo = ''] = this.args.frame.pr.repo.split('/')
    return [owner, repo, this.args.frame.pr.number, rung.round]
  }

  /** The Plan page of the plan of the pull request (FR-19), for "Ladders of the plan", or null. */
  get planModels(): [string, string, string] | null {
    const { pr } = this.args.frame
    const line = planLines([this.stackList.linksOf(pr)])[0]
    const [owner = '', repo = ''] = pr.repo.split('/')
    return line ? [owner, repo, line.prd.key] : null
  }

  /** Copies the command of one polish round of this pull request (FR-27). */
  runRound = (): Promise<void> =>
    this.clipboard.copy(`/polish-once pr=${this.args.frame.pr.number}`)

  copyTeamLink = (rung: Rung): Promise<void> => {
    const link = this.teamLink(rung)
    return link === null ? Promise.resolve() : this.clipboard.copy(link)
  }

  select = (value: string): void => {
    this.picked = { pr: this.#pr, round: value }
  }

  roundsOf = (rung: Rung): string => `Round ${rung.round} of ${rung.rounds ?? this.rungs.length}`

  /** The HTML of the last review with the polish marker of this round, or null (FR-16). */
  reviewOf = (rung: Rung): string | null =>
    this.args.frame.timeline.findLast(
      item => item.kind === TimelineKind.Review && item.round === rung.round,
    )?.html ?? null

  /** A rung from before rung findings has no list: its detail comes from the marker review. */
  olderReview = (rung: Rung): string | null => (isOlder(rung) ? this.reviewOf(rung) : null)

  /** The commands of the gates of the round, from the Gates table of its marker review. */
  gates = (rung: Rung): string[] => {
    const review = this.reviewOf(rung)
    return review === null ? [] : gatesOf(review)
  }

  get diffModels(): [string, string, number, string] {
    return prModels(this.args.frame.pr, Tab.Files)
  }

  <template>
    <section class='kiln-polish-tab' aria-labelledby='kiln-polish-title' data-test-kiln-polish-tab>
      <PolishHead
        @summary={{this.headSummary}}
        @planModels={{this.planModels}}
        @onRun={{this.runRound}}
      />
      {{#if this.hint}}
        <InsightHint @hint={{this.hint}} />
      {{/if}}
      {{#if this.rungs.length}}
        <Tabs
          @value={{this.selected}}
          @onValueChange={{this.select}}
          @orientation='vertical'
          @name='rounds'
          class='kiln-rounds'
          as |t|
        >
          <div class='kiln-round-rail'>
            <t.List class='kiln-round-list' aria-label='Rounds'>
              {{#each this.rungs key='round' as |rung|}}
                <t.Trigger @value={{roundId rung}} class='kiln-round' data-test-kiln-round>
                  <RoundCard
                    @rung={{rung}}
                    @before={{this.before rung}}
                    @after={{this.after rung}}
                    @delta={{this.delta rung}}
                    @bar={{this.bar rung}}
                  />
                </t.Trigger>
              {{/each}}
            </t.List>
            {{#if this.start}}
              <p class='kiln-muted kiln-polish-start' data-test-kiln-polish-start>{{this.start}}</p>
            {{/if}}
          </div>
          {{#each this.rungs key='round' as |rung|}}
            <t.Content @value={{roundId rung}} class='kiln-round-detail'>
              <RoundHeading @rung={{rung}} @name={{this.roundsOf rung}} />
              <RoundTiles
                @before={{this.before rung}}
                @after={{this.after rung}}
                @delta={{this.delta rung}}
                @gates={{this.gates rung}}
                @tally={{if rung.findings (this.tally rung)}}
              />
              <RoundFindings
                @rung={{rung}}
                @review={{this.olderReview rung}}
                @diff={{this.diffModels}}
              />
              <RoundReport
                @report={{this.report rung}}
                @models={{this.reportModels rung}}
                @url={{httpsUrl rung}}
                @teamLink={{this.teamLink rung}}
                @onCopy={{fn this.copyTeamLink rung}}
              />
            </t.Content>
          {{/each}}
        </Tabs>
      {{else}}
        <p class='kiln-muted' data-test-kiln-polish-empty>{{this.emptyText}}</p>
      {{/if}}
    </section>
  </template>
}
