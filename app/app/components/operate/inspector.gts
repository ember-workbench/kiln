import type { TOC } from '@ember/component/template-only'
import { fn } from '@ember/helper'
import { on } from '@ember/modifier'
import { Alert, Badge, Button } from '@ember-joinery/ember'
import { FlagControl, FlagStatus, type OperateFlag } from '@kiln/flags/operate'
import {
  providerLabel,
  readOnlyNote,
  sourceName,
  stateWord,
  whoGetsIt,
  type Rollout,
} from './text.ts'

type OnControl = (key: string, control: FlagControl) => void

interface RolloutSignature {
  Args: { rollout: Rollout; busy: boolean | undefined; onControl: OnControl }
}

interface Signature {
  Args: {
    flag: OperateFlag
    environment: string
    /** The rollout of this flag, or null. */
    rollout: Rollout | null
    /** The issue of the flag, for example "HAR-62 The Playwright driver", or an empty text. */
    issue: string
    /** True for a flag of Waffle or of another read-only provider. */
    readOnly: boolean
    busy?: boolean
    onControl: OnControl
  }
}

const isProduction = (environment: string) => environment === 'production'
const toneOf = (flag: OperateFlag) => (FlagStatus.valueFor(flag.status) ?? FlagStatus.Off).tone
const stepLabel = (rollout: Rollout) => `Step to ${rollout.next ?? 100}%`

/** Step and Halt, or Start again after a halt. */
const RolloutActions: TOC<RolloutSignature> = <template>
  <div class='kiln-operate-actions'>
    {{#if @rollout.halted}}
      <Button
        class='kiln-operate-action'
        disabled={{@busy}}
        data-test-kiln-operate-restart
        {{on 'click' (fn @onControl @rollout.flag.key FlagControl.Restart)}}
      >Start again at 5%</Button>
      <span class='kiln-muted'>Fix the cause first. The rollout then goes up the steps again.</span>
    {{else}}
      {{#if @rollout.next}}
        <Button
          class='kiln-operate-action'
          disabled={{@busy}}
          data-test-kiln-operate-step-button
          {{on 'click' (fn @onControl @rollout.flag.key FlagControl.Step)}}
        >{{stepLabel @rollout}}</Button>
      {{/if}}
      <Button
        @variant='outline'
        class='kiln-operate-action kiln-operate-halt'
        disabled={{@busy}}
        data-test-kiln-operate-halt
        {{on 'click' (fn @onControl @rollout.flag.key FlagControl.Halt)}}
      >Halt</Button>
    {{/if}}
  </div>
</template>

/** The steps of the rollout, its guards and its controls. */
const RolloutCard: TOC<RolloutSignature> = <template>
  <section class='kiln-inspector-card' aria-labelledby='kiln-operate-rollout-title'>
    <h3 id='kiln-operate-rollout-title' class='kiln-inspector-title'>Rollout</h3>
    <ol class='kiln-operate-chain' aria-label={{@rollout.label}}>
      {{#each @rollout.chain as |step|}}
        <li
          class='kiln-operate-step'
          data-state={{step.state}}
          data-test-kiln-operate-step
        >{{step.label}}</li>
      {{/each}}
    </ol>
    <p class='kiln-inspector-text' data-test-kiln-operate-guards>The guards of the plan halt the
      rollout by themselves when a metric goes past its limit.</p>
    <RolloutActions @rollout={{@rollout}} @busy={{@busy}} @onControl={{@onControl}} />
  </section>
</template>

/** The note of a flag that Kiln only reads, and the link to its provider. */
const ReadOnlyCard: TOC<{ Args: { flag: OperateFlag } }> = <template>
  <section class='kiln-inspector-card'>
    <p class='kiln-inspector-text' data-test-kiln-operate-note>{{readOnlyNote @flag}}</p>
    {{#if @flag.link}}
      <a
        href={{@flag.link}}
        target='_blank'
        rel='noopener noreferrer'
        class='kiln-operate-link'
        data-test-kiln-operate-provider-link
      >Open in {{providerLabel @flag}} ↗</a>
    {{/if}}
  </section>
</template>

/**
 * The inspector of Operate (board Operate): the selected flag with its state, who gets it and its
 * issue. A Benchdog rollout has the card with its steps, the guards and the controls Step and
 * Halt. A read-only flag has the note and the link to its provider, so the row of the table stays
 * one clean line.
 */
const FlagInspector: TOC<Signature> = <template>
  <div class='kiln-operate-inspector' data-test-kiln-operate-inspector>
    <div class='kiln-inspector-head'>
      <span class='kiln-inspector-key' data-test-kiln-operate-inspector-head>{{sourceName @flag}}
        ·
        {{@environment}}</span>
    </div>
    <div class='kiln-inspector-body'>
      <h2 class='kiln-operate-flag-name' data-test-kiln-operate-flag-name>{{@flag.key}}</h2>
      <Badge
        @variant='outline'
        class='kiln-tone kiln-operate-state'
        data-tone={{toneOf @flag}}
        data-test-kiln-operate-flag-state
      >{{stateWord @flag}}</Badge>
      <dl class='kiln-inspector-dl'>
        <dt>Who gets it</dt>
        <dd data-test-kiln-operate-who>{{whoGetsIt @flag}}</dd>
        <dt>Issue</dt>
        <dd data-test-kiln-operate-issue>{{if @issue @issue 'None'}}</dd>
      </dl>

      {{#if @rollout}}
        <RolloutCard @rollout={{@rollout}} @busy={{@busy}} @onControl={{@onControl}} />
      {{else if @readOnly}}
        <ReadOnlyCard @flag={{@flag}} />
      {{else if @environment}}
        {{#unless (isProduction @environment)}}
          <Alert data-test-kiln-operate-not-production as |alert|>
            <alert.Description>Guarded rollouts run in production only. In
              {{@environment}}, no guard watches a flag.</alert.Description>
          </Alert>
        {{/unless}}
      {{/if}}
    </div>
  </div>
</template>

export default FlagInspector
