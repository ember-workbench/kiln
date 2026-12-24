import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import { service } from '@ember/service'
import { fn, hash } from '@ember/helper'
import { on } from '@ember/modifier'
import { LinkTo } from '@ember/routing'
import { htmlSafe } from '@ember/template'
import { asButton, Badge, Button, Tabs } from '@ember-joinery/ember'
import { TimelineKind, type PrFrame } from '@kiln/pr'
import { planLines, reportPage, type Ladder, type ReportPage } from '@kiln/stacks'
import type { Read } from '@kiln/github'
import type StackListService from 'kiln/services/stack-list'
import type ClipboardService from 'kiln/services/clipboard'
import { prModels } from 'kiln/components/stack-list/text'
import { safeHtmlOf } from 'kiln/modifiers/safe-html'
import { gatesOf } from 'kiln/polish-review'
import { Tab } from 'kiln/enums'

/** A rung and a finding as Kiln reads them from tree.json. */
type Rung = Read<Ladder>['rungs'][number]
type RungFinding = NonNullable<Rung['findings']>[number]

const STATES: ReadonlyMap<string, string> = new Map([
  ['fixed', 'Fixed'],
  ['accepted', 'Accepted'],
  ['not-fixed', 'Not fixed'],
])

const stateText = (finding: RungFinding) => STATES.get(finding.state) ?? finding.state
/** "code-quality" → "Code quality": the name of the pass as the board writes it. */
const passText = (finding: RungFinding) =>
  `${finding.pass.charAt(0).toUpperCase()}${finding.pass.slice(1).replace(/-/g, ' ')}`
const placeText = (finding: RungFinding) =>
  finding.line === undefined ? finding.file : `${finding.file}:${finding.line}`
const lineOf = (finding: RungFinding) => (finding.line === undefined ? null : String(finding.line))
const isImportant = (finding: RungFinding) => finding.severity === 'Important'
/** A rung from before rung findings has no list: its detail comes from the marker review. */
const isOlder = (rung: Rung) => rung.findings === undefined
const roundId = (rung: Rung) => String(rung.round)
const openCount = (rung: Rung) => Object.values(rung.open).reduce((sum, n) => sum + n, 0)
const openText = (rung: Rung) => {
  const open = openCount(rung)
  return open === 0 ? 'None open' : `${open} open`
}
const joinGates = (gates: string[]) => gates.join(' · ')
/** A claude.ai report is a link out: tree.json comes from the head of the pull request. */
const httpsUrl = (rung: Rung) => (rung.url.startsWith('https://') ? rung.url : null)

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

  /** "Fixed in a1c9e02" for a fixed finding, else an empty text. */
  note = (rung: Rung, finding: RungFinding): string =>
    finding.state === 'fixed' ? `Fixed in ${rung.head}` : ''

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

  /** The folder of the report page, for example "docs/quality/2026-12-06-feat-playwright-driver". */
  folderOf = (report: ReportPage): string => report.path.replace(/\/index\.html$/, '')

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
      <header class='kiln-polish-head'>
        <div>
          <h2 id='kiln-polish-title' class='kiln-polish-title'>Polish ladder</h2>
          {{#if this.rungs.length}}
            <p class='kiln-muted' data-test-kiln-polish-summary>{{this.summary}}</p>
          {{/if}}
        </div>
        <div class='kiln-polish-actions'>
          <Button @variant='outline' {{on 'click' this.runRound}} data-test-kiln-run-round>Run a
            round</Button>
          {{#if this.planModels}}
            <LinkTo
              @route='plan'
              @models={{this.planModels}}
              data-test-kiln-polish-plan
              {{asButton variant='outline'}}
            >Ladders of the plan</LinkTo>
          {{/if}}
        </div>
      </header>
      {{#if this.hint}}
        <p class='kiln-insight-hint' data-test-kiln-insight-hint>
          {{this.hint.text}}.
          {{#if this.hint.url}}
            <a
              href={{this.hint.url}}
              target='_blank'
              rel='noopener noreferrer'
              data-test-kiln-insight-hint-link
            >{{this.hint.title}}</a>
          {{else}}
            {{this.hint.title}}
          {{/if}}
        </p>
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
                  <span class='kiln-round-top'>
                    <span class='kiln-round-name' data-test-kiln-round-name>Round
                      {{rung.round}}</span>
                    <span class='kiln-muted'>{{rung.date}}</span>
                  </span>
                  <span class='kiln-round-health'>
                    <span class='kiln-round-after'>{{this.after rung}}</span>
                    <span class='kiln-muted'>from {{this.before rung}}</span>
                    <span class='kiln-round-delta'>{{this.delta rung}}</span>
                  </span>
                  {{! A bar of the health: a Joinery Progress is a progress bar with a role, and
                    the card already says the number. }}
                  <span class='kiln-round-bar' aria-hidden='true'><span
                      style={{this.bar rung}}
                    ></span></span>
                  <span class='kiln-round-foot'>
                    <span
                      class='kiln-round-open'
                      data-open={{if (openCount rung) 'true'}}
                    >{{openText rung}}</span>
                    <code>{{rung.head}}</code>
                  </span>
                </t.Trigger>
              {{/each}}
            </t.List>
            {{#if this.start}}
              <p class='kiln-muted kiln-polish-start' data-test-kiln-polish-start>{{this.start}}</p>
            {{/if}}
          </div>
          {{#each this.rungs key='round' as |rung|}}
            <t.Content @value={{roundId rung}} class='kiln-round-detail'>
              <div class='kiln-round-heading'>
                <h3 class='kiln-round-title' data-test-kiln-round-heading>{{this.roundsOf
                    rung
                  }}</h3>
                <span class='kiln-muted'>{{#if rung.level}}level
                    {{rung.level}}
                    ·
                  {{/if}}{{rung.author}}
                  ·
                  {{rung.date}}
                  · commit
                  <code>{{rung.head}}</code></span>
              </div>
              <ul class='kiln-round-tiles' aria-label='The round at a glance'>
                <li class='kiln-stack-tile'>
                  <span class='kiln-stack-tile-name'>Health</span>
                  <span class='kiln-stack-tile-value' data-test-kiln-round-health>
                    {{this.before rung}}
                    →
                    {{this.after rung}}
                    <span class='kiln-round-delta'>{{this.delta rung}}</span>
                  </span>
                </li>
                {{#let (this.gates rung) as |gates|}}
                  {{#if gates.length}}
                    {{! The round record has only the command and the result of each gate, and
                      polish-once posts a round after its gates pass. }}
                    <li class='kiln-stack-tile' data-test-kiln-round-gates>
                      <span class='kiln-stack-tile-name'>Gates</span>
                      <span class='kiln-stack-tile-value'>{{gates.length}} ran</span>
                      <span class='kiln-muted'>{{joinGates gates}}</span>
                    </li>
                  {{/if}}
                {{/let}}
                {{#if rung.findings}}
                  <li class='kiln-stack-tile'>
                    <span class='kiln-stack-tile-name'>Findings</span>
                    <span class='kiln-stack-tile-value' data-test-kiln-round-tally>{{this.tally
                        rung
                      }}</span>
                    <span class='kiln-muted'>fixed · accepted · not fixed</span>
                  </li>
                {{/if}}
              </ul>
              {{#if rung.findings}}
                <ul class='kiln-findings' aria-label='Findings'>
                  {{#each rung.findings as |finding|}}
                    <li class='kiln-finding' data-test-kiln-finding>
                      <span class='kiln-finding-kind'>
                        <b
                          data-important={{if (isImportant finding) 'true'}}
                        >{{finding.severity}}</b>
                        <span class='kiln-muted'>{{passText finding}}</span>
                      </span>
                      <span class='kiln-finding-text'>
                        <span>{{finding.finding}}</span>
                        <span class='kiln-muted'><code>{{placeText finding}}</code>
                          {{this.note rung finding}}</span>
                      </span>
                      <span class='kiln-finding-end'>
                        <Badge
                          @variant='secondary'
                          class='kiln-finding-state'
                          data-state={{finding.state}}
                        >{{stateText finding}}</Badge>
                        <LinkTo
                          @route='pr'
                          @models={{this.diffModels}}
                          @query={{hash file=finding.file line=(lineOf finding) range=null}}
                          data-test-kiln-finding-diff
                        >Show in the diff</LinkTo>
                      </span>
                    </li>
                  {{/each}}
                </ul>
              {{else if (isOlder rung)}}
                {{#let (this.reviewOf rung) as |review|}}
                  {{#if review}}
                    <div class='kiln-prose' data-test-kiln-round-review {{safeHtmlOf review}}></div>
                  {{else}}
                    <p class='kiln-muted' data-test-kiln-polish-empty>The rung has no findings, and
                      the pull request has no review of this round.</p>
                  {{/if}}
                {{/let}}
              {{else}}
                <p class='kiln-muted' data-test-kiln-polish-empty>The round has no findings.</p>
              {{/if}}
              {{#let (this.report rung) as |report|}}
                <div class='kiln-polish-actions'>
                  {{#if report}}
                    <LinkTo
                      @route='polish-report'
                      @models={{this.reportModels rung}}
                      data-test-kiln-round-report
                      {{asButton}}
                    >Open the report</LinkTo>
                  {{else if (httpsUrl rung)}}
                    <Button
                      @as='a'
                      href={{httpsUrl rung}}
                      target='_blank'
                      rel='noopener noreferrer'
                      data-test-kiln-round-report
                    >Open the report</Button>
                  {{/if}}
                  {{#if (this.teamLink rung)}}
                    <Button
                      @variant='outline'
                      {{on 'click' (fn this.copyTeamLink rung)}}
                      data-test-kiln-round-team-link
                    >Copy the team link</Button>
                  {{/if}}
                </div>
                {{#if report}}
                  <p class='kiln-muted' data-test-kiln-round-report-note>The report is in the
                    knowledge base at
                    <code>{{this.folderOf report}}</code>, committed with the round.</p>
                {{/if}}
              {{/let}}
            </t.Content>
          {{/each}}
        </Tabs>
      {{else}}
        <p class='kiln-muted' data-test-kiln-polish-empty>{{this.emptyText}}</p>
      {{/if}}
    </section>
  </template>
}
