import type { TOC } from '@ember/component/template-only'
import { hash } from '@ember/helper'
import { on } from '@ember/modifier'
import { LinkTo } from '@ember/routing'
import type { SafeString } from '@ember/template'
import { asButton, Badge, Button } from '@ember-joinery/ember'
import type { Ladder, ReportPage } from '@kiln/stacks'
import type { Read } from '@kiln/github'
import type StackListService from 'kiln/services/stack-list'
import type { prModels } from 'kiln/components/stack-list/text'
import { safeHtmlOf } from 'kiln/modifiers/safe-html'

/** A rung and a finding as Kiln reads them from tree.json. */
export type Rung = Read<Ladder>['rungs'][number]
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
export const isOlder = (rung: Rung) => rung.findings === undefined
export const roundId = (rung: Rung) => String(rung.round)
const openCount = (rung: Rung) => Object.values(rung.open).reduce((sum, n) => sum + n, 0)
const openText = (rung: Rung) => {
  const open = openCount(rung)
  return open === 0 ? 'None open' : `${open} open`
}
const joinGates = (gates: string[]) => gates.join(' · ')
/** A claude.ai report is a link out: tree.json comes from the head of the pull request. */
export const httpsUrl = (rung: Rung) => (rung.url.startsWith('https://') ? rung.url : null)

/** "Fixed in a1c9e02" for a fixed finding, else an empty text. */
const noteOf = (rung: Rung, finding: RungFinding) =>
  finding.state === 'fixed' ? `Fixed in ${rung.head}` : ''
/** The folder of the report page, for example "docs/quality/2026-12-06-feat-playwright-driver". */
const folderOf = (report: ReportPage) => report.path.replace(/\/index\.html$/, '')

/** The head of the Polish tab: the summary, "Run a round" (FR-27) and the ladders of the plan. */
export const PolishHead: TOC<{
  Args: { summary: string; planModels: [string, string, string] | null; onRun: () => Promise<void> }
}> = <template>
  <header class='kiln-polish-head'>
    <div>
      <h2 id='kiln-polish-title' class='kiln-polish-title'>Polish ladder</h2>
      {{#if @summary}}
        <p class='kiln-muted' data-test-kiln-polish-summary>{{@summary}}</p>
      {{/if}}
    </div>
    <div class='kiln-polish-actions'>
      <Button @variant='outline' {{on 'click' @onRun}} data-test-kiln-run-round>Run a round</Button>
      {{#if @planModels}}
        <LinkTo
          @route='plan'
          @models={{@planModels}}
          data-test-kiln-polish-plan
          {{asButton variant='outline'}}
        >Ladders of the plan</LinkTo>
      {{/if}}
    </div>
  </header>
</template>

/** The Coder insights group that this pull request is evidence of (FR-24). */
export const InsightHint: TOC<{
  Args: { hint: NonNullable<ReturnType<StackListService['insightOf']>> }
}> = <template>
  <p class='kiln-insight-hint' data-test-kiln-insight-hint>
    {{@hint.text}}.
    {{#if @hint.url}}
      <a
        href={{@hint.url}}
        target='_blank'
        rel='noopener noreferrer'
        data-test-kiln-insight-hint-link
      >{{@hint.title}}</a>
    {{else}}
      {{@hint.title}}
    {{/if}}
  </p>
</template>

/** The card of a round in the rail. */
export const RoundCard: TOC<{
  Args: { rung: Rung; before: string; after: string; delta: string; bar: SafeString }
}> = <template>
  <span class='kiln-round-top'>
    <span class='kiln-round-name' data-test-kiln-round-name>Round
      {{@rung.round}}</span>
    <span class='kiln-muted'>{{@rung.date}}</span>
  </span>
  <span class='kiln-round-health'>
    <span class='kiln-round-after'>{{@after}}</span>
    <span class='kiln-muted'>from {{@before}}</span>
    <span class='kiln-round-delta'>{{@delta}}</span>
  </span>
  {{! A bar of the health: a Joinery Progress is a progress bar with a role, and
                    the card already says the number. }}
  <span class='kiln-round-bar' aria-hidden='true'><span style={{@bar}}></span></span>
  <span class='kiln-round-foot'>
    <span class='kiln-round-open' data-open={{if (openCount @rung) 'true'}}>{{openText
        @rung
      }}</span>
    <code>{{@rung.head}}</code>
  </span>
</template>

export const RoundHeading: TOC<{ Args: { rung: Rung; name: string } }> = <template>
  <div class='kiln-round-heading'>
    <h3 class='kiln-round-title' data-test-kiln-round-heading>{{@name}}</h3>
    <span class='kiln-muted'>{{#if @rung.level}}level
        {{@rung.level}}
        ·
      {{/if}}{{@rung.author}}
      ·
      {{@rung.date}}
      · commit
      <code>{{@rung.head}}</code></span>
  </div>
</template>

/** The health, the gates and the count of the findings of a round. */
export const RoundTiles: TOC<{
  Args: {
    before: string
    after: string
    delta: string
    gates: string[]
    tally?: string | undefined
  }
}> = <template>
  <ul class='kiln-round-tiles' aria-label='The round at a glance'>
    <li class='kiln-stack-tile'>
      <span class='kiln-stack-tile-name'>Health</span>
      <span class='kiln-stack-tile-value' data-test-kiln-round-health>
        {{@before}}
        →
        {{@after}}
        <span class='kiln-round-delta'>{{@delta}}</span>
      </span>
    </li>

    {{#if @gates.length}}
      {{! The round record has only the command and the result of each gate, and
                      polish-once posts a round after its gates pass. }}
      <li class='kiln-stack-tile' data-test-kiln-round-gates>
        <span class='kiln-stack-tile-name'>Gates</span>
        <span class='kiln-stack-tile-value'>{{@gates.length}} ran</span>
        <span class='kiln-muted'>{{joinGates @gates}}</span>
      </li>
    {{/if}}

    {{#if @tally}}
      <li class='kiln-stack-tile'>
        <span class='kiln-stack-tile-name'>Findings</span>
        <span class='kiln-stack-tile-value' data-test-kiln-round-tally>{{@tally}}</span>
        <span class='kiln-muted'>fixed · accepted · not fixed</span>
      </li>
    {{/if}}
  </ul>
</template>

const FindingRow: TOC<{
  Args: { finding: RungFinding; note: string; diff: ReturnType<typeof prModels> }
}> = <template>
  <li class='kiln-finding' data-test-kiln-finding>
    <span class='kiln-finding-kind'>
      <b data-important={{if (isImportant @finding) 'true'}}>{{@finding.severity}}</b>
      <span class='kiln-muted'>{{passText @finding}}</span>
    </span>
    <span class='kiln-finding-text'>
      <span>{{@finding.finding}}</span>
      <span class='kiln-muted'><code>{{placeText @finding}}</code>
        {{@note}}</span>
    </span>
    <span class='kiln-finding-end'>
      <Badge
        @variant='secondary'
        class='kiln-finding-state'
        data-state={{@finding.state}}
      >{{stateText @finding}}</Badge>
      <LinkTo
        @route='pr'
        @models={{@diff}}
        @query={{hash file=@finding.file line=(lineOf @finding) range=null}}
        data-test-kiln-finding-diff
      >Show in the diff</LinkTo>
    </span>
  </li>
</template>

/** The marker review of a round from before rung findings (DEC-11). */
const OlderReview: TOC<{ Args: { review: string | null } }> = <template>
  {{#if @review}}
    <div class='kiln-prose' data-test-kiln-round-review {{safeHtmlOf @review}}></div>
  {{else}}
    <p class='kiln-muted' data-test-kiln-polish-empty>The rung has no findings, and the pull request
      has no review of this round.</p>
  {{/if}}
</template>

/** The findings of a round, else its marker review. */
export const RoundFindings: TOC<{
  Args: { rung: Rung; review: string | null; diff: ReturnType<typeof prModels> }
}> = <template>
  {{#if @rung.findings}}
    <ul class='kiln-findings' aria-label='Findings'>
      {{#each @rung.findings as |finding|}}
        <FindingRow @finding={{finding}} @note={{noteOf @rung finding}} @diff={{@diff}} />
      {{/each}}
    </ul>
  {{else if (isOlder @rung)}}
    <OlderReview @review={{@review}} />
  {{else}}
    <p class='kiln-muted' data-test-kiln-polish-empty>The round has no findings.</p>
  {{/if}}
</template>

/** The links to the report of a round: in Kiln, else on claude.ai. */
export const RoundReport: TOC<{
  Args: {
    report: ReportPage | null
    models: [string, string, number, number]
    url: string | null
    teamLink: string | null
    onCopy: () => Promise<void>
  }
}> = <template>
  <div class='kiln-polish-actions'>
    {{#if @report}}
      <LinkTo
        @route='polish-report'
        @models={{@models}}
        data-test-kiln-round-report
        {{asButton}}
      >Open the report</LinkTo>
    {{else if @url}}
      <Button
        @as='a'
        href={{@url}}
        target='_blank'
        rel='noopener noreferrer'
        data-test-kiln-round-report
      >Open the report</Button>
    {{/if}}
    {{#if @teamLink}}
      <Button @variant='outline' {{on 'click' @onCopy}} data-test-kiln-round-team-link>Copy the team
        link</Button>
    {{/if}}
  </div>
  {{#if @report}}
    <p class='kiln-muted' data-test-kiln-round-report-note>The report is in the knowledge base at
      <code>{{folderOf @report}}</code>, committed with the round.</p>
  {{/if}}
</template>
