import Component from '@glimmer/component'
import type { TOC } from '@ember/component/template-only'
import { fn } from '@ember/helper'
import { on } from '@ember/modifier'
import { service } from '@ember/service'
import {
  Alert,
  Badge,
  Button,
  Card,
  Collapsible,
  Empty,
  Icon,
  ToggleGroup,
} from '@ember-joinery/ember'
import { LatticeGrid } from '@ember-lattice/ember'
import { Lock } from 'lucide'
import { ago } from '@kiln/pr'
import {
  FlagControl,
  FlagSourceKind,
  FlagSourceLevel,
  FlagStatus,
  type OperateAnswer,
  type OperateAuditEntry,
  type OperateFiled,
  type OperateFlag,
  type OperateSource,
} from '@kiln/flags/operate'
import type ClockService from 'kiln/services/clock'
import { OperateState } from 'kiln/services/operate'
import {
  auditText,
  eyebrow,
  filedMeta,
  filedTone,
  levelWord,
  rolloutOf,
  sourceDetail,
  sourceWord,
  stateWord,
  whoGetsIt,
  type Rollout,
} from './text.ts'

const flagId = (flag: OperateFlag) => `${flag.source}:${flag.key}`
const flagKey = (flag: OperateFlag) => flag.key
const toneOf = (flag: OperateFlag) => (FlagStatus.valueFor(flag.status) ?? FlagStatus.Off).tone
const isWaffle = (flag: OperateFlag) => flag.source === FlagSourceKind.Waffle.value
/** Each source but Benchdog is read only: Kiln cannot step, halt or start its flags. */
const isReadOnly = (flag: OperateFlag) => flag.source !== FlagSourceKind.Benchdog.value
const sourceName = (source: OperateSource) =>
  FlagSourceKind.valueFor(source.kind)?.word ?? source.kind
const isWaffleSource = (source: OperateSource) => source.kind === FlagSourceKind.Waffle.value
const READ_ONLY_KINDS = (FlagSourceKind.values as FlagSourceKind[]).filter(
  kind => kind.level === FlagSourceLevel.ReadOnly && kind !== FlagSourceKind.Waffle,
)

interface SourceItem {
  source: OperateSource
  name: string
  level: string
  detail: string
}

export interface OperateSignature {
  Args: {
    state: OperateState
    answer: OperateAnswer | null
    error?: string | null
    busy?: boolean
    onEnvironment: (environment: string) => void
    onControl: (key: string, control: FlagControl) => void
  }
}

/** The cell "Flag": the key, the source chip, the note and the link of a read-only provider. */
const FlagCell: TOC<{ Args: { flag: OperateFlag; readOnly: boolean } }> = <template>
  <div class='kiln-operate-flag'>
    <span class='kiln-operate-key'>{{@flag.key}}</span>
    <Badge
      @variant={{if @readOnly 'outline' 'secondary'}}
      class='kiln-operate-source'
      data-test-kiln-operate-source
    >{{sourceWord @flag}}</Badge>
  </div>
  {{#if (isWaffle @flag)}}
    <span class='kiln-muted kiln-operate-note'>Waffle keeps no history. Kiln polls it every 5
      minutes.</span>
    {{#if @flag.link}}
      <a
        href={{@flag.link}}
        target='_blank'
        rel='noopener noreferrer'
        class='kiln-operate-link'
        data-test-kiln-operate-provider-link
      >Open in Django admin</a>
    {{/if}}
  {{/if}}
</template>

const eq = (a: unknown, b: unknown) => a === b

/** The name, the state and the level of a source, and its line. */
const SourceHead: TOC<{ Args: { item: SourceItem } }> = <template>
  <span class='kiln-operate-source-name'>{{@item.name}}</span>
  <Badge
    @variant='outline'
    class='kiln-tone'
    data-tone={{if @item.source.connected 'ok' 'fail'}}
  >{{if @item.source.connected 'Connected' 'Not connected'}}</Badge>
  <Badge @variant='secondary'>{{@item.level}}</Badge>
  <span class='kiln-muted kiln-operate-source-detail'>{{@item.detail}}</span>
</template>

/**
 * Operate (Kiln Tracker FR-3, WI-6), as the Operate design board has it: the flags of each
 * source in a Lattice grid, the health of the rollout that runs now with its controls, the
 * issues that Benchdog filed, the audit log and the flag sources. Only owners see it.
 */
export default class OperatePage extends Component<OperateSignature> {
  @service declare clock: ClockService

  get answer(): OperateAnswer | null {
    const { state } = this.args
    return state === OperateState.Ready || state === OperateState.Running ? this.args.answer : null
  }

  get eyebrow(): string {
    return this.answer ? eyebrow(this.answer) : ''
  }

  get readOnlyNames(): string {
    const names = new Set(
      this.answer?.flags.filter(flag => !this.isBenchdog(flag)).map(flag => sourceWord(flag)) ?? [],
    )
    return [...names].map(name => name.replace(' · read only', '')).join(' and ')
  }

  isBenchdog = (flag: OperateFlag) => flag.source === FlagSourceKind.Benchdog.value

  get production(): boolean {
    return this.answer?.environment === 'production'
  }

  get rollout(): Rollout | null {
    return this.answer && this.production ? rolloutOf(this.answer) : null
  }

  get stepLabel(): string {
    return `Step to ${this.rollout?.next ?? 100}%`
  }

  get auditEntries(): { entry: OperateAuditEntry; text: string; when: string }[] {
    const now = this.clock.clock.now()
    return (this.answer?.audit ?? []).map(entry => ({
      entry,
      text: auditText(entry),
      when: ago(entry.at, now),
    }))
  }

  get filed(): { issue: OperateFiled; meta: string; tone: string }[] {
    const now = this.clock.clock.now()
    return (this.answer?.filed ?? []).map(issue => ({
      issue,
      meta: filedMeta(issue, ago(issue.at, now)),
      tone: filedTone(issue),
    }))
  }

  get sources(): SourceItem[] {
    const now = this.clock.clock.now()
    return (this.answer?.sources ?? []).map(source => ({
      source,
      name: sourceName(source),
      level: levelWord(source),
      detail: sourceDetail(source, now),
    }))
  }

  get otherProviders(): string[] {
    const connected = new Set(this.answer?.sources.map(source => source.kind) ?? [])
    return READ_ONLY_KINDS.filter(kind => !connected.has(kind.value)).map(kind => kind.word)
  }

  pickEnvironment = (value: string | string[]) => {
    const environment = Array.isArray(value) ? value[0] : value
    if (environment && environment !== this.answer?.environment)
      this.args.onEnvironment(environment)
  }

  <template>
    <section class='kiln-operate' data-test-kiln-operate>
      {{#if this.answer}}
        <header class='kiln-operate-head'>
          <div class='kiln-operate-intro'>
            <p class='kiln-operate-eyebrow' data-test-kiln-operate-eyebrow>{{this.eyebrow}}</p>
            <div class='kiln-operate-title'>
              <h1 class='kiln-title' data-test-kiln-title>Operate</h1>
              <Badge @variant='secondary' class='kiln-operate-owners'><Icon
                  @icon={{Lock}}
                  @size={{14}}
                />Owners only</Badge>
            </div>
            <p class='kiln-muted kiln-operate-lead'>
              Benchdog holds a flag for each risky step of a plan. Kiln can step, halt and start a
              Benchdog rollout again.
              {{#if this.readOnlyNames}}
                Kiln also reads the flags of
                {{this.readOnlyNames}}, but it cannot change them.
              {{/if}}
            </p>
          </div>
          <div class='kiln-operate-env'>
            <span id='kiln-operate-env-label' class='kiln-label'>ENVIRONMENT</span>
            <ToggleGroup
              @type='single'
              @value={{this.answer.environment}}
              @onValueChange={{this.pickEnvironment}}
              @variant='outline'
              @size='sm'
              aria-labelledby='kiln-operate-env-label'
              as |g|
            >
              {{#each this.answer.environments as |environment|}}
                <g.Item @value={{environment}}>{{environment}}</g.Item>
              {{/each}}
            </ToggleGroup>
          </div>
        </header>

        {{#if @error}}
          <Alert @variant='destructive' class='kiln-error' as |alert|>
            <alert.Description data-test-kiln-operate-error>{{@error}}</alert.Description>
          </Alert>
        {{/if}}

        <div class='kiln-operate-columns'>
          <div class='kiln-operate-column'>
            <Card as |c|>
              <c.Header>
                <c.Title><h2 class='kiln-operate-h2'>The flags</h2></c.Title>
                <c.Description>You see {{this.answer.environment}}.</c.Description>
              </c.Header>
              <c.Content>
                <div class='kiln-operate-grid'>
                  <LatticeGrid
                    @data={{this.answer.flags}}
                    @getRowId={{flagId}}
                    @label='The flags'
                    @rowHeight='auto'
                    as |g|
                  >
                    <g.Column @id='flag' @label='Flag' @size={{260}} @flex={{2}} @value={{flagKey}}>
                      <:cell as |c|><FlagCell
                          @flag={{c.data}}
                          @readOnly={{isReadOnly c.data}}
                        /></:cell>
                    </g.Column>
                    <g.Column
                      @id='who'
                      @label='Who gets it'
                      @size={{160}}
                      @flex={{1}}
                      @value={{whoGetsIt}}
                    />
                    <g.Column @id='state' @label='State' @size={{120}} @value={{stateWord}}>
                      <:cell as |c|>
                        <Badge
                          @variant='outline'
                          class='kiln-tone'
                          data-tone={{toneOf c.data}}
                        >{{stateWord c.data}}</Badge>
                      </:cell>
                    </g.Column>
                  </LatticeGrid>
                </div>
                <p class='kiln-muted kiln-operate-small'>
                  A flag that gives each actor the same value for 30 days is stale. A read-only flag
                  has no step, halt or start controls in Kiln.
                </p>
              </c.Content>
            </Card>

            <Card as |c|>
              <c.Header>
                <c.Title><h2 class='kiln-operate-h2'>Issues that Benchdog filed</h2></c.Title>
                <c.Description data-test-kiln-operate-filed-count>{{this.filed.length}}
                  open</c.Description>
              </c.Header>
              <c.Content>
                {{#if this.filed.length}}
                  <ul class='kiln-operate-filed' aria-label='Issues that Benchdog filed'>
                    {{#each this.filed as |item|}}
                      <li data-test-kiln-operate-filed data-tone={{item.tone}}>
                        <span class='kiln-operate-key'>{{item.issue.key}}</span>
                        <span class='kiln-operate-filed-text'>
                          <span class='kiln-operate-filed-title'>{{item.issue.title}}</span>
                          <span class='kiln-muted kiln-operate-small'>{{item.meta}}</span>
                        </span>
                        <Badge
                          @variant='outline'
                          class='kiln-tone'
                          data-tone={{item.tone}}
                        >{{item.issue.state}}</Badge>
                      </li>
                    {{/each}}
                  </ul>
                {{else}}
                  <p class='kiln-muted' data-test-kiln-operate-filed-none>
                    No open issue. Kiln files an issue in the team OPS for each halted rollout and
                    each stale flag.
                  </p>
                {{/if}}
              </c.Content>
            </Card>
          </div>

          <div class='kiln-operate-column'>
            <Card as |c|>
              <c.Header>
                <span class='kiln-label'>HEALTH OF THE ROLLOUT</span>
                <c.Title>
                  <h2 class='kiln-operate-h2 kiln-operate-key' data-test-kiln-operate-rollout>
                    {{if this.rollout this.rollout.flag.key 'No rollout'}}
                  </h2>
                </c.Title>
                {{#if this.rollout}}
                  <Badge
                    @variant='outline'
                    class='kiln-tone'
                    data-tone={{toneOf this.rollout.flag}}
                  >{{stateWord this.rollout.flag}}</Badge>
                {{/if}}
              </c.Header>
              <c.Content class='kiln-operate-health'>
                {{#if this.rollout}}
                  <ol class='kiln-operate-chain' aria-label={{this.rollout.label}}>
                    {{#each this.rollout.chain as |step|}}
                      <li
                        class='kiln-operate-step'
                        data-state={{step.state}}
                        data-test-kiln-operate-step
                      >{{step.label}}</li>
                    {{/each}}
                  </ol>
                  <p class='kiln-muted' data-test-kiln-operate-guards>
                    Benchdog does not send the metrics of its guards to Kiln yet. They come with
                    release step 5.
                  </p>
                  <div class='kiln-operate-actions'>
                    {{#if this.rollout.halted}}
                      <Button
                        disabled={{@busy}}
                        data-test-kiln-operate-restart
                        {{on 'click' (fn @onControl this.rollout.flag.key FlagControl.Restart)}}
                      >Start again at 5%</Button>
                      <span class='kiln-muted'>Fix the cause first. The rollout then goes up the
                        steps again.</span>
                    {{else}}
                      {{#if this.rollout.next}}
                        <Button
                          disabled={{@busy}}
                          data-test-kiln-operate-step-button
                          {{on 'click' (fn @onControl this.rollout.flag.key FlagControl.Step)}}
                        >{{this.stepLabel}}</Button>
                      {{/if}}
                      <Button
                        @variant='outline'
                        disabled={{@busy}}
                        data-test-kiln-operate-halt
                        {{on 'click' (fn @onControl this.rollout.flag.key FlagControl.Halt)}}
                      >Halt the rollout</Button>
                    {{/if}}
                  </div>
                {{else if this.production}}
                  <p class='kiln-muted'>No Benchdog rollout runs now.</p>
                {{else}}
                  <Alert data-test-kiln-operate-not-production as |alert|>
                    <alert.Description>Guarded rollouts run in production only. In
                      {{this.answer.environment}}, no guard watches a flag.</alert.Description>
                  </Alert>
                {{/if}}
              </c.Content>
            </Card>

            <Card as |c|>
              <c.Header><c.Title><h2 class='kiln-operate-h2'>Audit log</h2></c.Title></c.Header>
              <c.Content>
                {{#if this.auditEntries.length}}
                  <ul class='kiln-operate-audit'>
                    {{#each this.auditEntries as |item|}}
                      <li data-test-kiln-operate-audit>
                        <Badge
                          @variant='secondary'
                          class='kiln-operate-action'
                        >{{item.entry.action}}</Badge>
                        <span class='kiln-operate-audit-text'>{{item.text}}</span>
                        <span class='kiln-muted kiln-operate-small'>{{item.entry.actor}}
                          ·
                          {{item.when}}</span>
                      </li>
                    {{/each}}
                  </ul>
                {{else}}
                  <p class='kiln-muted'>No entry in this environment.</p>
                {{/if}}
                <p class='kiln-muted kiln-operate-small'>
                  Each entry is in the hash chain of Benchdog, so nobody can change an old entry.
                  The sink posts each entry to
                  <code>/hooks/benchdog</code>
                  with
                  <code>x-benchdog-signature</code>.
                </p>
              </c.Content>
            </Card>

            <Card as |c|>
              <c.Header>
                <c.Title><h2 class='kiln-operate-h2'>Flag sources</h2></c.Title>
                <c.Description>Kiln reads flags at three levels.</c.Description>
              </c.Header>
              <c.Content>
                <ul class='kiln-operate-sources'>
                  {{#each this.sources as |item|}}
                    <li class='kiln-operate-source-row' data-test-kiln-operate-flag-source>
                      {{#if (isWaffleSource item.source)}}
                        <Collapsible as |w|>
                          <w.Trigger class='kiln-operate-source-head'>
                            <SourceHead @item={{item}} />
                          </w.Trigger>
                          <w.Content class='kiln-operate-ways'>
                            <span class='kiln-label'>TWO WAYS TO CONNECT WAFFLE</span>
                            <p><strong>1. SQL, with a read-only role.</strong>
                              Give Kiln a database role that can only read
                              <code>waffle_flag</code>,
                              <code>waffle_switch</code>
                              and
                              <code>waffle_sample</code>.</p>
                            <p><strong>2. The Kiln JSON view, with a token.</strong>
                              Add the view to the Django URLs. Kiln sends the token in each request.</p>
                          </w.Content>
                        </Collapsible>
                      {{else}}
                        <div class='kiln-operate-source-head'><SourceHead @item={{item}} /></div>
                      {{/if}}
                    </li>
                  {{/each}}
                </ul>
                {{#if this.otherProviders.length}}
                  <span class='kiln-label'>CONNECT A PROVIDER</span>
                  <ul class='kiln-operate-providers' aria-label='Providers that Kiln can read'>
                    {{#each this.otherProviders as |name|}}
                      <li><Badge @variant='outline'>{{name}}</Badge></li>
                    {{/each}}
                  </ul>
                  <p class='kiln-muted kiln-operate-small'>
                    These providers are read only. Kiln shows each flag and its steps. It adds Live
                    after 24 hours at 100%. It reports no halts. Set the keys of a provider on the
                    Kiln server to connect it.
                  </p>
                {{/if}}
              </c.Content>
            </Card>
          </div>
        </div>
      {{else if (eq @state OperateState.OwnersOnly)}}
        <Empty class='kiln-empty' data-test-kiln-operate-empty as |e|>
          <e.Header>
            <e.Title>Owners only</e.Title>
            <e.Description>Operate shows the flags of Kiln to its owners. Ask an owner to add your
              GitHub login.</e.Description>
          </e.Header>
        </Empty>
      {{else if (eq @state OperateState.NoServer)}}
        <Empty class='kiln-empty' data-test-kiln-operate-empty as |e|>
          <e.Header>
            <e.Title>Kiln has no server</e.Title>
            <e.Description>Operate reads the flags from the Kiln server. This build has no Kiln
              server.</e.Description>
          </e.Header>
        </Empty>
      {{else if (eq @state OperateState.Failed)}}
        <Empty class='kiln-empty' data-test-kiln-operate-empty as |e|>
          <e.Header>
            <e.Title>The Kiln server did not answer</e.Title>
            <e.Description>Open Operate again later.</e.Description>
          </e.Header>
        </Empty>
      {{/if}}
    </section>
  </template>
}
