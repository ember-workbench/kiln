import Component from '@glimmer/component'
import { service } from '@ember/service'
import { Icon } from '@ember-joinery/ember'
import { Check, LoaderCircle, X } from 'lucide'
import { ago } from '@kiln/pr'
import { CardState, cardStateOf, checksText, linesText, type Member } from '@kiln/stacks'
import type ClockService from 'kiln/services/clock'

/** The tone of each state word: the chip colours of the plan panel, and warn for Re-review. */
const TONES = new Map<CardState, string>([
  [CardState.Draft, 'draft'],
  [CardState.Conflicts, 'fail'],
  [CardState.ReadyToMerge, 'ready'],
  [CardState.ReReview, 'warn'],
  [CardState.ToReview, 'review'],
  [CardState.Approved, 'ready'],
  [CardState.Open, 'draft'],
])

/** The tone of the chip of a state word, for `data-state` of `.kiln-stack-state`. */
export const toneOf = (state: CardState): string => TONES.get(state) ?? 'draft'

/**
 * The header of a card (board Main): the state word, the checks, the lines that changed, and the
 * author with the age of the last change. The state is a plain chip with the colours of the
 * plan panel: the Joinery Badge has no variant for a review or a warning state.
 */
export default class CardHead extends Component<{ Args: { member: Member } }> {
  @service declare clock: ClockService

  get state(): CardState {
    return cardStateOf(this.args.member)
  }

  get tone(): string {
    return toneOf(this.state)
  }

  get checks(): string {
    return checksText(this.args.member.pr)
  }

  get checksTone(): string {
    const text = this.checks
    return text === 'Checks run' ? 'running' : text.endsWith('failing') ? 'fail' : 'pass'
  }

  get checksIcon() {
    return { running: LoaderCircle, fail: X, pass: Check }[this.checksTone]!
  }

  get lines(): string {
    return linesText(this.args.member.pr)
  }

  get byline(): string {
    const { pr } = this.args.member
    const age = ago(pr.updatedAt, this.clock.clock.now())
    // Board Main: a pull request that the reader approved says so.
    if (pr.viewerApproved) return `You approved · ${age}`
    return pr.author ? `${pr.author} · ${age}` : age
  }

  <template>
    <p class='kiln-card-head' data-test-kiln-pr-head>
      <span
        class='kiln-stack-state'
        data-state={{this.tone}}
        data-test-kiln-pr-head-part
      >{{this.state.word}}</span>
      {{#if this.checks}}
        <span
          class='kiln-card-checks'
          data-tone={{this.checksTone}}
          data-test-kiln-pr-head-part
        ><Icon @icon={{this.checksIcon}} @size={{14}} />{{this.checks}}</span>
      {{/if}}
      {{#if this.lines}}
        <span class='kiln-card-lines' data-test-kiln-pr-head-part>{{this.lines}}</span>
      {{/if}}
      <span class='kiln-card-byline' data-test-kiln-pr-head-part>{{this.byline}}</span>
    </p>
  </template>
}
