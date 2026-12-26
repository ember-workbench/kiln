import type { TOC } from '@ember/component/template-only'
import Component from '@glimmer/component'
import { service } from '@ember/service'
import { on } from '@ember/modifier'
import { LinkTo } from '@ember/routing'
import { htmlSafe } from '@ember/template'
import { Badge, Button } from '@ember-joinery/ember'
import type { Member, PolishSignal } from '@kiln/stacks'
import type ClipboardService from 'kiln/services/clipboard'
import { prModels } from './text.ts'
import { Tab } from 'kiln/enums'

export interface Bar {
  health: string
  round: string
  open: string
  /** The open count is 0: the word is green. */
  clear: boolean
  last: boolean
  style: ReturnType<typeof htmlSafe>
}

interface Range {
  low: number
  high: number
}

interface Limits {
  min: number
  max: number
}

/** The height of a bar in px, from `min` to `max`, on the range of the health of this ladder. */
const heightOf = (health: number | null, range: Range, { min, max }: Limits) =>
  health === null || range.high === range.low
    ? Math.round((min + max) / 2)
    : min + Math.round(((health - range.low) / (range.high - range.low)) * (max - min))

const openText = (open: number) => (open === 0 ? 'None open' : `${open} open`)

/** A bar for each round of a ladder, from `min` to `max` px high. The Plan page also draws them. */
export function barsOf(ladder: PolishSignal, min = 8, max = 64): Bar[] {
  const { healths, healthWords, opens } = ladder
  const known = healths.filter((h): h is number => h !== null)
  const low = Math.min(...known, ladder.before ?? Infinity)
  const high = Math.max(...known)
  return healths.map((health, i) => ({
    health: healthWords[i] ?? '?',
    round: `Round ${i + 1}`,
    open: openText(opens[i] ?? 0),
    clear: (opens[i] ?? 0) === 0,
    last: i === healths.length - 1,
    style: htmlSafe(`block-size: ${heightOf(health, { low, high }, { min, max })}px`),
  }))
}

/** A bar for each round, and the dashed bar of the round that is due. */
const Rungs: TOC<{ Args: { ladder: PolishSignal; bars: Bar[]; number: number } }> = <template>
  <ol class='kiln-ladder-rungs' aria-label='Rounds of #{{@number}}'>
    {{#each @bars as |bar|}}
      <li class='kiln-rung' data-last={{if bar.last 'true'}} data-test-kiln-rung>
        <b class='kiln-rung-health'>{{bar.health}}</b>
        <span class='kiln-rung-bar' style={{bar.style}} aria-hidden='true'></span>
        <span class='kiln-rung-label'>{{bar.round}}</span>
        <span class='kiln-rung-open' data-clear={{if bar.clear 'true'}}>{{bar.open}}</span>
      </li>
    {{/each}}
    {{#if @ladder.due}}
      <li class='kiln-rung kiln-rung-due' data-test-kiln-rung data-test-kiln-ladder-due>
        <b class='kiln-rung-health'>?</b>
        <span class='kiln-rung-bar' aria-hidden='true'></span>
        <span class='kiln-rung-label'>Round {{@ladder.nextRound}}</span>
        <span class='kiln-rung-open'>Due</span>
      </li>
    {{/if}}
  </ol>
</template>

/** The health, the open count and the next action of a ladder. */
const LadderEnd: TOC<{
  Args: {
    ladder: PolishSignal
    openText: string
    models: ReturnType<typeof prModels>
    copy: () => Promise<void>
  }
}> = <template>
  <div class='kiln-ladder-end'>
    {{#if @ladder.healthText}}
      <span data-test-kiln-ladder-health>Health
        <b>{{@ladder.healthText}}</b>
        <span class='kiln-ladder-delta'>{{@ladder.deltaText}}</span></span>
    {{/if}}
    <Badge
      @variant='outline'
      class='kiln-ladder-open'
      data-clear={{if @ladder.open '' 'true'}}
      data-test-kiln-ladder-open
    >{{@openText}}</Badge>
    {{#if @ladder.due}}
      <Button
        @variant='outline'
        @size='sm'
        class='kiln-ladder-run'
        data-test-kiln-ladder-action
        {{on 'click' @copy}}
      >Run round {{@ladder.nextRound}}</Button>
    {{else}}
      <LinkTo
        @route='pr'
        @models={{@models}}
        class='kiln-ladder-link'
        data-test-kiln-ladder-action
      >Open the ladder</LinkTo>
    {{/if}}
  </div>
</template>

/**
 * The ladder strip of a card (FR-14 and FR-15 of the ladders and insights PRD), as the design
 * canvas draws it: the rounds and where the ladder is (up to date, Stale or Restacked), a bar for
 * each round with its health and its open count, a dashed due bar for a stale ladder, the health
 * with its change, the open count, and "Open the ladder" or "Run round 2". A pull request with no
 * round gets the dashed box with the command. Joinery and Lattice have no bar strip of this size,
 * so the bars are plain CSS.
 */
export default class LadderStrip extends Component<{ Args: { member: Member } }> {
  @service declare clipboard: ClipboardService

  get ladder(): PolishSignal {
    return this.args.member.signals.polish
  }

  get hasLadder(): boolean {
    return this.ladder.rounds > 0
  }

  get bars(): Bar[] {
    return barsOf(this.ladder)
  }

  get roundsText(): string {
    return this.ladder.aboutText
  }

  get openText(): string {
    return `${this.ladder.open} open`
  }

  get prModels() {
    return prModels(this.args.member.pr, Tab.Polish)
  }

  /** Copies the command of the next polish round (FR-27). */
  copy = (): Promise<void> => this.clipboard.copy(`/polish-once pr=${this.args.member.pr.number}`)

  <template>
    {{#if this.hasLadder}}
      <div class='kiln-ladder' data-value={{this.ladder.value}} data-test-kiln-ladder-strip>
        <div class='kiln-ladder-about'>
          <span class='kiln-ladder-title'>Polish ladder</span>
          <span data-test-kiln-ladder-rounds>{{this.roundsText}}</span>
          <span class='kiln-ladder-status' data-test-kiln-ladder-status>
            {{this.ladder.statusText}}
          </span>
        </div>
        <Rungs @ladder={{this.ladder}} @bars={{this.bars}} @number={{@member.pr.number}} />
        <LadderEnd
          @ladder={{this.ladder}}
          @openText={{this.openText}}
          @models={{this.prModels}}
          @copy={{this.copy}}
        />
      </div>
    {{else}}
      <div class='kiln-ladder kiln-ladder-none' data-test-kiln-ladder-empty>
        <span class='kiln-ladder-title'>Polish ladder</span>
        <span class='kiln-ladder-none-text' data-test-kiln-ladder-empty-text>No rounds yet. Run
          polish-once on
          <code>{{@member.pr.head}}</code>
          to start the ladder.</span>
        <Button
          @variant='outline'
          @size='sm'
          data-test-kiln-ladder-copy
          {{on 'click' this.copy}}
        >Copy the command</Button>
      </div>
    {{/if}}
  </template>
}
