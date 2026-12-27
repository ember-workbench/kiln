import type { TOC } from '@ember/component/template-only'
import { fn } from '@ember/helper'
import { on } from '@ember/modifier'
import { LinkTo } from '@ember/routing'
import { Alert, Badge, Breadcrumb, Button, Empty } from '@ember-joinery/ember'
import { PullRequestState } from '@kiln/github'
import { unreadableText, type PrFrame } from '@kiln/pr'
import { PolishSignal, RestackSignal, StateSignal, type Group, type Member } from '@kiln/stacks'
import type { Offer, Problem as PrProblem } from 'kiln/services/pr-frame'
import LinksChips from 'kiln/components/stack-list/links-chips'
import Signal, { type SignalKind } from 'kiln/components/stack-list/signal'

const commitsText = (count: number) => `${count} ${count === 1 ? 'commit' : 'commits'}`
const isAccount = (offer: Offer) => offer.kind === 'account'
const loginOf = (offer: Offer) => (offer.kind === 'account' ? offer.login : '')
const urlOf = (offer: Offer) => (offer.kind === 'install' ? offer.url : '')
/**
 * The signals of the header as pills (board Main), and the polish signal of FR-14 last. Board
 * Main draws four pills: a pull request with no polish round has no polish pill.
 */
const PILLS: SignalKind[] = ['review', 'checks', 'restack', 'state']
const pillsOf = (member: Member): SignalKind[] =>
  member.signals.polish.value === PolishSignal.None.value ? PILLS : [...PILLS, 'polish']
/** The name of the repo with no owner, for the first crumb: "ember-lattice". */
const repoName = (repo: string) => repo.split('/').at(-1) ?? repo
/** The header names a pull request that is not open: Merged or Closed. */
const stateWord = (frame: PrFrame) =>
  frame.state === PullRequestState.Open ? null : frame.state.label

/** The crumbs of the toolbar: the repo, the stack and the pull request. */
export const Crumbs: TOC<{
  Args: {
    position: string
    pr: PrFrame['pr']
    stack: { text: string; models: [string, string, string] } | null
  }
}> = <template>
  <Breadcrumb class='kiln-crumbs' as |b|>
    <b.List>
      <b.Item data-test-kiln-pr-crumb>
        <LinkTo @route='index' {{b.link}}>{{repoName @pr.repo}}</LinkTo>
      </b.Item>
      <b.Separator>/</b.Separator>
      {{#if @stack}}
        <b.Item data-test-kiln-pr-crumb>
          <LinkTo @route='stack' @models={{@stack.models}} {{b.link}}>{{@stack.text}}</LinkTo>
        </b.Item>
        <b.Separator>/</b.Separator>
      {{/if}}
      <b.Item data-test-kiln-pr-crumb>
        <b.Page>#{{@pr.number}} {{@pr.title}}</b.Page>
      </b.Item>
    </b.List>
  </Breadcrumb>
  {{#if @position}}
    <span class='kiln-pill' data-test-kiln-pr-frame-position>{{@position}}</span>
  {{/if}}
</template>

const OfferButton: TOC<{ Args: { offer: Offer; onAccount: (login: string) => void } }> = <template>
  {{#if (isAccount @offer)}}
    <Button
      @variant='outline'
      data-test-kiln-pr-frame-offer
      {{on 'click' (fn @onAccount (loginOf @offer))}}
    >Use {{loginOf @offer}}</Button>
  {{else}}
    <Button
      @as='a'
      href={{urlOf @offer}}
      target='_blank'
      rel='noopener noreferrer'
      data-test-kiln-pr-frame-offer
    >Install Kiln on this repo</Button>
  {{/if}}
</template>

/** Why the frame has no pull request, and what helps: another account, the GitHub App or a retry. */
export const Problem: TOC<{
  Args: {
    text: string
    problem: PrProblem | null
    onAccount: (login: string) => void
    onRetry: () => void
  }
}> = <template>
  <Empty class='kiln-pr-problem' as |e|>
    <e.Header>
      <e.Title id='kiln-pr-frame-heading' data-test-kiln-pr-frame-problem>
        {{@text}}
      </e.Title>
    </e.Header>
    <e.Content>
      {{#if @problem}}
        {{#each @problem.offers as |offer|}}
          <OfferButton @offer={{offer}} @onAccount={{@onAccount}} />
        {{/each}}
      {{else}}
        <Button @variant='outline' {{on 'click' @onRetry}}>Try again</Button>
      {{/if}}
    </e.Content>
  </Empty>
</template>

/** The signals of a phone (FR-24): review and checks, then each other signal that waits for work. */
const PHONE_SIGNALS: SignalKind[] = ['review', 'checks']
const WAITS = new Set<unknown>([
  RestackSignal.Needed,
  RestackSignal.Unknown,
  StateSignal.Draft,
  StateSignal.Conflict,
])
const phoneSignalsOf = (member: Member): SignalKind[] => [
  ...PHONE_SIGNALS,
  ...(['restack', 'state'] as const).filter(kind => WAITS.has(member.signals[kind])),
  ...(member.signals.polish.due ? (['polish'] as const) : []),
]
const signalsFor = (member: Member, phone: boolean) =>
  phone ? phoneSignalsOf(member) : pillsOf(member)

const HeadSignals: TOC<{ Args: { member: Member; group: Group | null; phone: boolean } }> =
  <template>
    <ul class='kiln-pr-pills' aria-label='Signals' data-test-kiln-pr-frame-signals>
      {{#each (signalsFor @member @phone) as |kind|}}
        <li><Signal @member={{@member}} @kind={{kind}} /></li>
      {{/each}}
    </ul>
    {{#if @group}}
      <LinksChips @member={{@member}} @group={{@group}} />
    {{/if}}
  </template>

/** The head of the frame: the title, the branches, the signals and the link chips. */
export const FrameHead: TOC<{
  Args: { frame: PrFrame; member: Member | null; group: Group | null; phone: boolean }
}> = <template>
  <header class='kiln-pr-head'>
    {{#unless @phone}}
      <p class='kiln-eyebrow' data-test-kiln-pr-frame-overline>Pull request ·
        {{@frame.pr.repo}}</p>
    {{/unless}}
    <h1 id='kiln-pr-frame-heading' class='kiln-pr-heading'>
      <span data-test-kiln-pr-frame-title>{{@frame.pr.title}}</span>
      <span class='kiln-pr-number' data-test-kiln-pr-frame-number>#{{@frame.pr.number}}</span>
    </h1>
    <p class='kiln-pr-sub' data-test-kiln-pr-frame-branches>
      {{#if (stateWord @frame)}}
        <Badge @variant='secondary' data-test-kiln-pr-frame-state>{{stateWord @frame}}</Badge>
      {{/if}}
      {{#if @phone}}
        {{@frame.pr.author}},
        {{commitsText @frame.counts.commits}}
        into
        <code>{{@frame.pr.base}}</code>
      {{else}}
        {{@frame.pr.author}}
        wants to merge
        {{commitsText @frame.counts.commits}}
        into
        <code>{{@frame.pr.base}}</code>
        from
        <code>{{@frame.pr.head}}</code>
      {{/if}}
    </p>
    {{#let (unreadableText @frame.unreadable) as |notice|}}
      {{#if notice}}
        <Alert role='status' class='kiln-notice' as |alert|>
          <alert.Description data-test-kiln-pr-frame-notice>{{notice}}</alert.Description>
        </Alert>
      {{/if}}
    {{/let}}
    {{#if @member}}
      <HeadSignals @member={{@member}} @group={{@group}} @phone={{@phone}} />
    {{/if}}
  </header>
</template>
