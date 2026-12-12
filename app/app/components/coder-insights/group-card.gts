import Component from '@glimmer/component'
import { htmlSafe } from '@ember/template'
import { Badge, Card, Collapsible, Icon } from '@ember-joinery/ember'
import { ChevronDown, ChevronUp, FileText, RotateCcw, Ruler, ShieldCheck, Wand } from 'lucide'
import type { InsightRow } from '@kiln/stacks'
import LinkOut from 'kiln/components/stack-list/link-out'
import {
  barsOf,
  changeOf,
  changeText,
  evidenceOf,
  factsOf,
  kindOf,
  noPrText,
  prChipOf,
  prNoteOf,
  recurrenceNote,
  stateOf,
  whyOf,
} from './text.ts'

const ICONS = { check: ShieldCheck, 'review-guide': FileText, rule: Ruler, skill: Wand }
const iconOf = (row: InsightRow) => ICONS[row.kind as keyof typeof ICONS] ?? ShieldCheck
const capital = (word: string) => word.charAt(0).toUpperCase() + word.slice(1)
const findingsWord = (row: InsightRow) =>
  `Show ${row.findings.length} finding${row.findings.length === 1 ? '' : 's'}`
// A bar of at least 4 px, so a count of 0 still shows where the bar is.
const barStyle = (height: number) => htmlSafe(`height: ${Math.max(4, Math.round(height * 40))}px`)

interface Signature {
  Args: {
    row: InsightRow
    /** Each group of the screen: the text of a group with no pull request names the last one. */
    rows: readonly InsightRow[]
    /** The group starts open: the board opens the first group. */
    open: boolean
    repo: string
  }
}

/**
 * One group of the Coder insights screen (FR-23, board InsightsCoder): the kind and the state, the
 * branch, why this kind of fix, the evidence, the insight pull request and the recurrence. The
 * toggle shows the evidence findings and, for a check, its replay.
 */
export default class GroupCard extends Component<Signature> {
  get bars() {
    return barsOf(this.args.row)
  }

  get measured(): boolean {
    return changeOf(this.args.row) !== null
  }

  pullUrl = (number: number): string => `https://github.com/${this.args.repo}/pull/${number}`

  <template>
    <Card
      class='kiln-card kiln-insight-card'
      data-state={{@row.state}}
      data-test-kiln-insight-row
      as |c|
    >
      <Collapsible @defaultOpen={{@open}} @name={{@row.id}} as |g|>
        <c.Header class='kiln-insight-head'>
          <p class='kiln-insight-tags'>
            {{#if @row.kind}}
              <Badge @variant='outline' class='kiln-insight-kind' data-test-kiln-insight-kind><Icon
                  @icon={{iconOf @row}}
                />{{kindOf @row}}</Badge>
            {{/if}}
            <Badge
              class='kiln-insight-chip'
              data-state={{@row.state}}
              data-test-kiln-insight-state
            >{{stateOf @row}}</Badge>
            <code
              class='kiln-insight-branch'
              data-test-kiln-insight-branch
            >insights/{{@row.id}}</code>
          </p>
          <div class='kiln-insight-title-row'>
            <c.Title>
              <h3 class='kiln-insight-title' data-test-kiln-insight-title>{{@row.title}}</h3>
            </c.Title>
            {{#if @row.findings.length}}
              <g.Trigger class='kiln-insight-toggle' data-test-kiln-insight-toggle>
                {{#if g.isOpen}}
                  Hide the findings
                  <Icon @icon={{ChevronUp}} />
                {{else}}
                  {{findingsWord @row}}
                  <Icon @icon={{ChevronDown}} />
                {{/if}}
              </g.Trigger>
            {{/if}}
          </div>
        </c.Header>
        <c.Content class='kiln-insight-body'>
          {{#if @row.why}}
            <p class='kiln-insight-why' data-test-kiln-insight-why><strong>{{whyOf @row}}</strong>
              {{@row.why}}</p>
          {{/if}}
          <div class='kiln-insight-split'>
            <div class='kiln-insight-main'>
              <h4 class='kiln-insight-label'>Evidence</h4>
              <ul class='kiln-insight-evidence'>
                {{#each (evidenceOf @row) as |chip|}}
                  <li>
                    <Badge
                      @variant='secondary'
                      class='kiln-insight-evidence-chip'
                      data-test-kiln-insight-evidence
                    >{{chip}}</Badge>
                  </li>
                {{/each}}
              </ul>
              <p class='kiln-insight-facts' data-test-kiln-insight-facts>{{factsOf @row}}</p>
              <h4 class='kiln-insight-label'>Insight pull request</h4>
              {{#if @row.pr}}
                <p class='kiln-insight-pr-line'>
                  <LinkOut
                    @url={{@row.pr}}
                    @text='#{{@row.prNumber}}{{if @row.prTitle " "}}{{@row.prTitle}}'
                    class='kiln-insight-pr'
                    data-test-kiln-insight-pr
                  />
                  {{#if (prChipOf @row)}}
                    <Badge
                      class='kiln-insight-chip'
                      data-state={{if @row.draft 'draft' 'merged'}}
                      data-test-kiln-insight-pr-chip
                    >{{prChipOf @row}}</Badge>
                  {{/if}}
                </p>
                {{#if (prNoteOf @row)}}
                  <p
                    class='kiln-muted kiln-insight-pr-note'
                    data-test-kiln-insight-pr-note
                  >{{prNoteOf @row}}</p>
                {{/if}}
              {{else}}
                <p class='kiln-insight-no-pr' data-test-kiln-insight-pr>{{noPrText @row @rows}}</p>
              {{/if}}
            </div>
            {{! Two bars by hand: no Joinery or Lattice part draws a before and after pair. }}
            <div class='kiln-insight-recurrence'>
              <div>
                <h4 class='kiln-insight-label'>Recurrence</h4>
                <p
                  class='kiln-insight-change {{if this.measured "kiln-insight-change-measured"}}'
                  data-test-kiln-insight-change
                >{{changeText @row}}</p>
                <p class='kiln-insight-recurrence-note' data-test-kiln-insight-recurrence-note>
                  {{recurrenceNote @row}}
                </p>
              </div>
              <div class='kiln-insight-bars' aria-hidden='true'>
                <div class='kiln-insight-bar-col'>
                  <span class='kiln-insight-bar-count'>{{this.bars.before}}</span>
                  <span
                    class='kiln-insight-bar {{if this.measured "kiln-insight-bar-light"}}'
                    style={{barStyle this.bars.beforeHeight}}
                  ></span>
                  <span>Before</span>
                </div>
                <div class='kiln-insight-bar-col'>
                  <span class='kiln-insight-bar-count'>{{this.bars.after}}</span>
                  <span
                    class='kiln-insight-bar {{if this.bars.afterEmpty "kiln-insight-bar-empty"}}'
                    style={{if this.bars.afterEmpty (barStyle 1) (barStyle this.bars.afterHeight)}}
                  ></span>
                  <span>After</span>
                </div>
              </div>
              {{! The bars are for the eye; the screen reader reads these counts. }}
              <p class='kiln-sr-only'>
                Before:
                <span data-test-kiln-insight-before>{{this.bars.before}}</span>. After:
                <span data-test-kiln-insight-after>{{this.bars.after}}</span>.
              </p>
            </div>
          </div>
          <g.Content class='kiln-insight-findings'>
            <h4 class='kiln-insight-label'>Evidence findings</h4>
            <ul class='kiln-insight-finding-list'>
              {{#each @row.findings as |finding|}}
                <li class='kiln-insight-finding'>
                  <LinkOut
                    @url={{this.pullUrl finding.pr}}
                    @text='#{{finding.pr}} round {{finding.round}}'
                    class='kiln-insight-finding-round'
                    data-test-kiln-insight-finding-round
                  />
                  <span class='kiln-insight-finding-body'>
                    <span data-test-kiln-insight-finding-text>{{finding.text}}</span>
                    <code data-test-kiln-insight-finding-path>{{finding.path}}</code>
                  </span>
                  <Badge
                    class='kiln-insight-chip'
                    data-state={{finding.state}}
                    data-test-kiln-insight-finding-state
                  >{{capital finding.state}}</Badge>
                </li>
              {{/each}}
            </ul>
            {{#if @row.replay}}
              <p class='kiln-insight-replay' data-test-kiln-insight-replay><Icon
                  @icon={{RotateCcw}}
                /><strong>Replay:</strong>
                {{@row.replay.flagged}}
                of
                {{@row.findings.length}}
                evidence lines flagged;
                {{@row.replay.newHits}}
                new hits on main.</p>
            {{/if}}
          </g.Content>
          {{#if @row.dismissed}}
            <p class='kiln-insight-dismissed' data-test-kiln-insight-dismissed><strong>Dismissed on
                {{@row.dismissed.on}}:</strong>
              "{{@row.dismissed.reason}}" The skill lists this group and opens no pull request for
              it.</p>
          {{/if}}
        </c.Content>
      </Collapsible>
    </Card>
  </template>
}
