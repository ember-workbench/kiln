import type { TOC } from '@ember/component/template-only'
import { LinkTo } from '@ember/routing'
import { asButton, Card } from '@ember-joinery/ember'
import LinkOut from 'kiln/components/stack-list/link-out'
import type { DecisionRow, ItemRow, PlanProgress, ReqChip } from './rows.ts'

/** The work items of the plan, by the state of their pull requests. */
const ProgressBar: TOC<{ Args: { progress: PlanProgress } }> = <template>
  {{! A segmented bar: the Joinery Progress shows one value, and the board shows four. }}
  <div
    class='kiln-stack-progress'
    role='img'
    aria-label={{@progress.label}}
    data-test-kiln-stack-progress
  >
    {{#each @progress.parts as |part|}}
      <span data-state={{part.state}} style={{part.style}}></span>
    {{/each}}
  </div>
</template>

/** The words of the bar. */
const ProgressLegend: TOC<{ Args: { progress: PlanProgress } }> = <template>
  <ul class='kiln-stack-legend' aria-hidden='true'>
    {{#each @progress.parts as |part|}}
      <li data-state={{part.state}}>{{part.count}} {{part.legend}}</li>
    {{/each}}
  </ul>
</template>

/** Each work item of the plan, with its pull request. */
const PlanItems: TOC<{ Args: { rows: ItemRow[] } }> = <template>
  <ol class='kiln-stack-items'>
    {{#each @rows as |row|}}
      <li class='kiln-stack-item' data-test-kiln-plan-item>
        <span class='kiln-stack-item-id'>{{row.id}}</span>
        <span class='kiln-stack-item-title'>{{row.title}}</span>
        <span class='kiln-stack-item-pr'>{{row.pr}}</span>
        <span class='kiln-stack-state' data-state={{row.state}}>{{row.word}}</span>
      </li>
    {{/each}}
  </ol>
</template>

/** The PRD of the stack: its status, its source and its work items (board Main). */
export const PrdCard: TOC<{
  Args: {
    title: string | undefined
    models: [string, string, string]
    meta: { status: string; byline: string } | null
    pagePath: string | null
    pagesUrl: string | null | undefined
    progress: PlanProgress
    rows: ItemRow[]
  }
}> = <template>
  <Card class='kiln-card kiln-stack-prd' as |c|>
    <c.Header>
      <span class='kiln-stack-prd-kind'>
        <span class='kiln-stack-tile-name'>PRD</span>
        {{#if @meta.status}}
          <span
            class='kiln-stack-state'
            data-state='ready'
            data-test-kiln-stack-prd-status
          >{{@meta.status}}</span>
        {{/if}}
      </span>
      <c.Title>
        <h2 class='kiln-stack-prd-title'>
          <LinkTo @route='plan' @models={{@models}}>{{@title}}</LinkTo>
        </h2>
      </c.Title>
      {{#if @pagePath}}
        <c.Description data-test-kiln-stack-prd-source>From
          <code>{{@pagePath}}</code>
          at the head of the default branch.
          {{@meta.byline}}</c.Description>
      {{/if}}
    </c.Header>
    <c.Content class='kiln-stack-prd-body'>
      <ProgressBar @progress={{@progress}} />
      <ProgressLegend @progress={{@progress}} />
      <PlanItems @rows={{@rows}} />
      <div class='kiln-stack-actions'>
        <LinkTo @route='plan' @models={{@models}} data-test-kiln-stack-open-plan {{asButton}}>Open
          the plan</LinkTo>
        {{#if @pagesUrl}}
          <LinkOut @url={{@pagesUrl}} @text='Knowledge base' {{asButton variant='outline'}} />
        {{/if}}
      </div>
    </c.Content>
  </Card>
</template>

/** The requirements of the PRD, with the state of the pull request that covers each one. */
export const RequirementsCard: TOC<{
  Args: { coverage: string; requirements: ReqChip[]; waiting: string }
}> = <template>
  <Card class='kiln-card' as |c|>
    <c.Header class='kiln-stack-card-head'>
      <c.Title><h2 class='kiln-stack-h3'>Requirements</h2></c.Title>
      <span class='kiln-muted' data-test-kiln-plan-coverage>{{@coverage}}</span>
    </c.Header>
    <c.Content>
      <ul class='kiln-stack-reqs'>
        {{#each @requirements as |req|}}
          <li
            class='kiln-stack-req'
            data-state={{req.state}}
            title={{req.note}}
            data-test-kiln-plan-req
          >{{req.id}}</li>
        {{/each}}
      </ul>
      <p class='kiln-stack-small'>The colour of each requirement is the state of the furthest pull
        request that covers it.
        {{#if @waiting}}<span data-test-kiln-plan-req-wait>{{@waiting}}</span>{{/if}}</p>
    </c.Content>
  </Card>
</template>

/** The ADRs and the decisions of the stack (DEC-12). */
export const DecisionsCard: TOC<{ Args: { decisions: DecisionRow[] } }> = <template>
  <Card class='kiln-card' as |c|>
    <c.Header><c.Title><h2 class='kiln-stack-h3'>Decisions</h2></c.Title></c.Header>
    <c.Content>
      <ul class='kiln-stack-decisions'>
        {{#each @decisions as |decision|}}
          <li data-test-kiln-plan-decision>
            <span class='kiln-stack-decision-id'>{{decision.id}}</span>
            <span>{{decision.text}}
              <span class='kiln-muted'>{{decision.prs}}</span></span>
          </li>
        {{/each}}
      </ul>
    </c.Content>
  </Card>
</template>
