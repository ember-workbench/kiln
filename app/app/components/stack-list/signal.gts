import type { TOC } from '@ember/component/template-only'
import { Badge, Icon } from '@ember-joinery/ember'
import type { BadgeVariant } from '@ember-joinery/ember'
import { Check, Circle, CircleAlert, CircleHelp, Minus, RefreshCw, Sparkles, X } from 'lucide'
import type { IconNode } from 'lucide'
import {
  ChecksSignal,
  PolishSignal,
  RestackSignal,
  ReviewSignal,
  StateSignal,
  type Member,
  type Signals,
} from '@kiln/stacks'

export type SignalKind = keyof Signals
type SignalValue = Signals[SignalKind]

/**
 * The icon of each value. The word next to it carries the meaning (NFR-7). A dashed circle is the
 * mark of a restack on the rail, so Checks run is a plain circle.
 */
const ICONS = new Map<SignalValue, IconNode>([
  [ReviewSignal.Approved, Check],
  [ReviewSignal.Changes, X],
  [ReviewSignal.Required, Circle],
  [ReviewSignal.None, Circle],
  [ChecksSignal.Pass, Check],
  [ChecksSignal.Fail, X],
  [ChecksSignal.Running, Circle],
  [ChecksSignal.None, Circle],
  [ChecksSignal.Unknown, CircleHelp],
  [RestackSignal.Ok, Minus],
  [RestackSignal.Needed, RefreshCw],
  [RestackSignal.Unknown, CircleHelp],
  [StateSignal.Open, Check],
  [StateSignal.Draft, Circle],
  [StateSignal.Conflict, X],
])

/** A branch that is up to date asks for nothing, so it has the word only. */
const hasIcon = (value: SignalValue) => value !== RestackSignal.Ok

/** The icon of each value of the polish signal (FR-14). */
const POLISH_ICONS = { none: Minus, ok: Sparkles, stale: CircleAlert, restacked: Sparkles } as const

export const iconOf = (value: SignalValue) =>
  value instanceof PolishSignal ? POLISH_ICONS[value.value] : (ICONS.get(value) ?? CircleHelp)
const signalOf = (member: Member, kind: SignalKind) => member.signals[kind]
const isState = (kind: SignalKind) => kind === 'state'
const isPolish = (kind: SignalKind) => kind === 'polish'
/** The count of rounds of a polish signal, or null with no rounds. */
const roundsOf = (value: SignalValue) =>
  value instanceof PolishSignal && value.rounds > 0 ? value.roundsText : null

/** The state is a chip, as in the mock-up: Draft, Ready or Conflicts. */
const STATE_VARIANTS = new Map<SignalValue, BadgeVariant>([
  [StateSignal.Draft, 'secondary'],
  [StateSignal.Open, 'outline'],
  [StateSignal.Conflict, 'destructive'],
])
const variantOf = (value: SignalValue, inTable?: boolean) =>
  inTable ? 'outline' : (STATE_VARIANTS.get(value) ?? 'outline')

/**
 * A signal with nothing to do: no review rule, no checks, or a branch that is up to date. The
 * phone layout hides it (FR-24); the wide layout shows each signal in its column.
 */
const isQuiet = (member: Member, kind: SignalKind) => {
  const signal = signalOf(member, kind)
  return (
    signal === ReviewSignal.None ||
    signal === ChecksSignal.None ||
    signal === RestackSignal.Ok ||
    signal === PolishSignal.None
  )
}

const PolishWord: TOC<{ Args: { member: Member; kind: SignalKind; signal: SignalValue } }> =
  <template>
    {{! The polish signal (FR-14, FR-15): the word shows, and the count of rounds is in the
        accessible name only. }}
    <span
      class='kiln-signal'
      data-kind={{@kind}}
      data-value={{@signal.value}}
      data-quiet={{if (isQuiet @member @kind) 'true'}}
      data-test-kiln-signal
      data-test-kiln-polish
    ><Icon @icon={{iconOf @signal}} @size={{14}} /><span
        data-test-kiln-polish-word
      >{{@signal.word}}</span>{{#let (roundsOf @signal) as |rounds|}}{{#if rounds}}<span
            class='kiln-sr-only'
          >, {{rounds}}</span>{{/if}}{{/let}}</span>
  </template>

/**
 * One signal of a pull request: an icon and a word, for example "Checks fail". `@inTable`: the
 * State column of the Tree (board Stacks) draws the state as a bordered pill with no icon.
 */
const Signal: TOC<{ Args: { member: Member; kind: SignalKind; inTable?: boolean } }> = <template>
  {{#let (signalOf @member @kind) as |signal|}}
    {{#if (isState @kind)}}
      <Badge
        @variant={{variantOf signal @inTable}}
        class='kiln-signal'
        data-kind={{@kind}}
        data-value={{signal.value}}
        data-in-table={{if @inTable 'true'}}
        data-test-kiln-signal
      >{{#unless @inTable}}<Icon @icon={{iconOf signal}} />{{/unless}}{{signal.word}}</Badge>
    {{else if (isPolish @kind)}}
      <PolishWord @member={{@member}} @kind={{@kind}} @signal={{signal}} />
    {{else}}
      <span
        class='kiln-signal'
        data-kind={{@kind}}
        data-value={{signal.value}}
        data-quiet={{if (isQuiet @member @kind) 'true'}}
        data-test-kiln-signal
      >{{#if (hasIcon signal)}}<Icon
            @icon={{iconOf signal}}
            @size={{14}}
            @strokeWidth={{1.75}}
          />{{/if}}{{signal.word}}</span>
    {{/if}}
  {{/let}}
</template>

export default Signal
