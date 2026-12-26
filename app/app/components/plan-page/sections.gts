// The sections of the Plan page (FR-19, board Plan of the design canvas). Each one is a template of
// its arguments: `index.gts` reads the knowledge base and the list.
import type { TOC } from '@ember/component/template-only'
import { fn } from '@ember/helper'
import { on } from '@ember/modifier'
import { LinkTo } from '@ember/routing'
import { Collapsible, Icon } from '@ember-joinery/ember'
import { LatticeGrid } from '@ember-lattice/ember'
import { ChevronRight } from 'lucide'
import { cardStateOf, type Member } from '@kiln/stacks'
import LadderStrip, { barsOf } from 'kiln/components/stack-list/ladder-strip'
import { toneOf } from 'kiln/components/stack-list/card-head'
import { prModels } from 'kiln/components/stack-list/text'

/** One pull request of a requirement row: its number, its state chip and its health. */
export interface ReqPr {
  key: string
  /** "#141", or an empty text when no pull request covers the requirement. */
  number: string
  word: string
  tone: string
  health: string
}

export interface ReqRow {
  id: string
  title: string
  items: string
  prs: ReqPr[]
}

const reqId = (req: ReqRow) => req.id
const prsText = (req: ReqRow) => req.prs.map(pr => `${pr.number} ${pr.word}`.trim()).join(' ')
const healthText = (req: ReqRow) => req.prs.map(pr => pr.health).join(' ')

/** One row of "Polish ladders of the plan": a pull request of a work item and its ladder. */
export interface LadderRow {
  key: string
  id: string
  title: string
  member: Member
  about: string
}

/** One decision of the plan: an ADR of its pull requests, or a decision of the PRD page. */
export interface DecisionRow {
  id: string
  title: string
  /** What it covers and where it is, for example "Covers FR-3. In #144.". */
  note: string
}

export interface PlanCard {
  id: string
  title: string
  reqs: string
  after: string
  /** The three estimates in words, for example "3 to 13 days, likely 5", or an empty text. */
  points: string
  members: Member[]
}

/** The sections of the list "On this page", by the id of their heading. */
const SECTIONS = [
  { id: 'kiln-plan-forecast', text: 'Forecast' },
  { id: 'kiln-stick-title', text: 'Story stick' },
  { id: 'kiln-plan-work', text: 'Work items' },
  { id: 'kiln-plan-reqs', text: 'Requirements' },
  { id: 'kiln-plan-ladders', text: 'Polish ladders' },
  { id: 'kiln-plan-decisions', text: 'Decisions' },
]

/** The state chip of a pull request of a work item card. */
const stateOf = (member: Member) => {
  const state = cardStateOf(member)
  return { word: state.word, tone: toneOf(state) }
}

/** The tone of the open chip of a ladder row: warn with open findings or a mark. */
const chipTone = (member: Member) => {
  const polish = member.signals.polish
  return polish.open > 0 || polish.mark ? 'warn' : 'ready'
}

/** The small bars of the ladder line of a card. */
const miniBars = (member: Member) => barsOf(member.signals.polish, 4, 16)

/** The bars of a row of "Polish ladders of the plan". */
const rowBars = (member: Member) => barsOf(member.signals.polish, 8, 32)

/** A list of links to the sections: no Joinery part is a table of contents of one page. */
export const TableOfContents: TOC<{
  Args: { href: string; onOpen: (id: string, event: Event) => void }
}> = <template>
  <nav class='kiln-plan-page-toc' aria-label='On this page'>
    <p class='kiln-stack-tile-name'>On this page</p>
    <ul>
      {{#each SECTIONS as |section|}}
        <li><a
            href={{@href}}
            {{on 'click' (fn @onOpen section.id)}}
            data-test-kiln-plan-page-section-link
          >{{section.text}}</a></li>
      {{/each}}
    </ul>
  </nav>
</template>

/** The ladder of a pull request on one line. The line opens the full ladder. */
const LadderLine: TOC<{ Args: { member: Member } }> = <template>
  <Collapsible class='kiln-plan-page-ladder' as |c|>
    <c.Trigger class='kiln-plan-page-ladder-line' data-test-kiln-plan-page-ladder-line>
      <span class='kiln-plan-page-minibars' aria-hidden='true'>
        {{#each (miniBars @member) as |bar|}}
          <span data-last={{if bar.last 'true'}} style={{bar.style}}></span>
        {{/each}}
      </span>
      <span data-test-kiln-plan-page-ladder-text>{{@member.signals.polish.lineText}}</span>
      <span class='kiln-sr-only'>: the polish ladder of #{{@member.pr.number}}</span>
      <Icon @icon={{ChevronRight}} @size={{14}} class='kiln-chevron' />
    </c.Trigger>
    <c.Content><LadderStrip @member={{@member}} /></c.Content>
  </Collapsible>
</template>

/** One line for each pull request, as the board draws it. */
const ItemPull: TOC<{ Args: { member: Member } }> = <template>
  <div class='kiln-plan-page-pr'>
    <p class='kiln-plan-page-pr-line' data-test-kiln-plan-page-pr-line>
      <LinkTo
        @route='pr'
        @models={{prModels @member.pr}}
        class='kiln-pr-title'
        aria-label='#{{@member.pr.number}} {{@member.pr.title}}'
        data-test-kiln-pr-title
      ><span data-test-kiln-pr-number>#{{@member.pr.number}}</span></LinkTo>
      {{#let (stateOf @member) as |state|}}
        <span class='kiln-stack-state' data-state={{state.tone}}>{{state.word}}</span>
      {{/let}}
    </p>
    {{#if @member.signals.polish.rounds}}
      <LadderLine @member={{@member}} />
    {{else}}
      <p class='kiln-muted kiln-plan-page-ladder-none'><span
          data-test-kiln-plan-page-ladder-text
        >{{@member.signals.polish.lineText}}</span></p>
    {{/if}}
  </div>
</template>

const WorkItem: TOC<{ Args: { card: PlanCard } }> = <template>
  <li class='kiln-plan-page-item' data-test-kiln-plan-page-item>
    <p class='kiln-plan-page-item-top kiln-muted'>
      <code aria-hidden='true'>{{@card.id}}</code>
      <span>{{@card.after}}</span>
    </p>
    <h3 class='kiln-stack-plan-item-title' data-test-kiln-plan-page-item-title>
      <span class='kiln-sr-only'>{{@card.id}}</span>
      {{@card.title}}
    </h3>
    {{#if @card.points}}
      <p data-test-kiln-plan-page-item-points>{{@card.points}}</p>
    {{/if}}
    <p class='kiln-muted'>{{@card.reqs}}</p>
    {{#each @card.members key='pr.id' as |member|}}
      {{! One line for each pull request, as the board draws it. The line opens the full ladder. }}
      <ItemPull @member={{member}} />
    {{else}}
      <p data-test-kiln-plan-page-no-pr><span class='kiln-stack-state' data-state='none'>No pull
          request</span></p>
    {{/each}}
  </li>
</template>

/** The work items of the plan, each with its pull requests. */
export const WorkItems: TOC<{ Args: { cards: PlanCard[]; note: string } }> = <template>
  <section aria-labelledby='kiln-plan-work'>
    <div class='kiln-plan-page-head'>
      <h2 id='kiln-plan-work' class='kiln-plan-page-h2'>Work items, in the order of the stack</h2>
      <p class='kiln-muted' data-test-kiln-plan-page-note>{{@note}}</p>
    </div>
    <ul class='kiln-plan-page-items'>
      {{#each @cards key='id' as |card|}}
        <WorkItem @card={{card}} />
      {{/each}}
    </ul>
  </section>
</template>

const RequirementsGrid: TOC<{ Args: { rows: ReqRow[] } }> = <template>
  <div class='kiln-plan-page-table'>
    <LatticeGrid @data={{@rows}} @getRowId={{reqId}} @label='Requirements' @rowHeight='auto' as |g|>
      <g.Column @id='id' @label='ID' @size={{80}} />
      <g.Column @id='title' @label='Requirement' @size={{280}} @flex={{1}} />
      <g.Column @id='items' @label='Work item' @size={{100}}>
        <:cell as |c|><code>{{c.data.items}}</code></:cell>
      </g.Column>
      <g.Column @id='prs' @label='Pull request' @size={{160}} @value={{prsText}}>
        <:cell as |c|><div class='kiln-plan-page-req-list'>
            {{#each c.data.prs key='key' as |pr|}}
              <span class='kiln-plan-page-req-pr'>
                {{#if pr.number}}<code>{{pr.number}}</code>{{/if}}
                <span class='kiln-stack-state' data-state={{pr.tone}}>{{pr.word}}</span>
              </span>
            {{/each}}
          </div></:cell>
      </g.Column>
      <g.Column @id='health' @label='Health' @size={{180}} @value={{healthText}}>
        <:cell as |c|><div class='kiln-plan-page-req-list'>
            {{#each c.data.prs key='key' as |pr|}}
              <span class='kiln-plan-page-req-health'>{{pr.health}}</span>
            {{/each}}
          </div></:cell>
      </g.Column>
    </LatticeGrid>
  </div>
</template>

/** The requirements of the PRD page, and the pull requests that cover them. */
export const Requirements: TOC<{
  Args: { rows: ReqRow[]; note: string; message: string | null | undefined }
}> = <template>
  <section aria-labelledby='kiln-plan-reqs'>
    <div class='kiln-plan-page-head'>
      <h2 id='kiln-plan-reqs' class='kiln-plan-page-h2'>Requirements and where they stand</h2>
      {{#if @note}}
        <p class='kiln-muted' data-test-kiln-plan-page-note>{{@note}}</p>
      {{/if}}
    </div>
    {{#if @message}}
      <p class='kiln-muted' data-test-kiln-plan-page-prd-message>{{@message}}</p>
    {{/if}}
    {{#if @rows.length}}
      <div class='kiln-plan-page-table'>
        <RequirementsGrid @rows={{@rows}} />
      </div>
    {{/if}}
  </section>
</template>

/** The bars of the rounds of a ladder. */
const Rungs: TOC<{ Args: { member: Member } }> = <template>
  <ol
    class='kiln-ladder-rungs kiln-plan-page-ladder-rungs'
    aria-label='Rounds of #{{@member.pr.number}}'
  >
    {{#each (rowBars @member) as |bar|}}
      <li class='kiln-rung' data-last={{if bar.last 'true'}}>
        <b class='kiln-rung-health'>{{bar.health}}</b>
        <span class='kiln-rung-bar' style={{bar.style}} aria-hidden='true'></span>
        <span class='kiln-rung-label'>{{bar.round}}</span>
      </li>
    {{/each}}
  </ol>
</template>

const Ladder: TOC<{ Args: { row: LadderRow } }> = <template>
  <li class='kiln-plan-page-ladder-row' data-test-kiln-plan-page-polish-row>
    <div class='kiln-plan-page-ladder-name'>
      <p data-test-kiln-plan-page-polish-name><code>{{@row.id}}</code>
        <b>{{@row.title}}</b></p>
      <p class='kiln-muted' data-test-kiln-plan-page-polish-about>{{@row.about}}</p>
    </div>
    {{#if @row.member.signals.polish.rounds}}
      <Rungs @member={{@row.member}} />
      <p class='kiln-plan-page-ladder-end' data-test-kiln-plan-page-polish-health>
        <span>{{@row.member.signals.polish.healthText}}
          {{@row.member.signals.polish.deltaText}}</span>
        <span
          class='kiln-stack-state'
          data-state={{chipTone @row.member}}
        >{{@row.member.signals.polish.openChip}}</span>
      </p>
    {{else}}
      <p class='kiln-plan-page-ladder-end' data-test-kiln-plan-page-polish-health>
        <span>Not polished yet</span>
        <span class='kiln-stack-state' data-state='draft'>No rounds</span>
      </p>
    {{/if}}
  </li>
</template>

/** The polish ladders of the pull requests of the plan. */
export const Ladders: TOC<{ Args: { rows: LadderRow[] } }> = <template>
  <section aria-labelledby='kiln-plan-ladders'>
    <div class='kiln-plan-page-head'>
      <h2 id='kiln-plan-ladders' class='kiln-plan-page-h2'>Polish ladders of the plan</h2>
      <p class='kiln-muted' data-test-kiln-plan-page-note>One rung for each round. Each report is a
        page of the knowledge base.</p>
    </div>
    {{! A list of rows: no Joinery or Lattice part draws a row of rungs. }}
    <ul class='kiln-plan-page-ladders'>
      {{#each @rows key='key' as |row|}}
        <Ladder @row={{row}} />
      {{/each}}
    </ul>
  </section>
</template>

/** The ADRs and the decisions of the plan. */
export const Decisions: TOC<{ Args: { decisions: DecisionRow[] } }> = <template>
  <section aria-labelledby='kiln-plan-decisions'>
    <h2 id='kiln-plan-decisions' class='kiln-plan-page-h2'>Decisions</h2>
    <ul class='kiln-plan-page-items'>
      {{#each @decisions key='id' as |decision|}}
        <li class='kiln-plan-page-item' data-test-kiln-plan-page-decision>
          <p><code class='kiln-plan-page-decision-id'>{{decision.id}}</code></p>
          <h3 class='kiln-stack-plan-item-title'>{{decision.title}}</h3>
          {{#if decision.note}}
            <p class='kiln-muted'>{{decision.note}}</p>
          {{/if}}
        </li>
      {{/each}}
    </ul>
  </section>
</template>
