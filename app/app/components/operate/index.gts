import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import type { TOC } from '@ember/component/template-only'
import { service } from '@ember/service'
import { modifier } from 'ember-modifier'
import { Alert, Badge, Collapsible, Empty, Icon, ToggleGroup } from '@ember-joinery/ember'
import { LatticeGrid } from '@ember-lattice/ember'
import { Lock } from 'lucide'
import ShellInspector from 'kiln/components/shell/inspector'
import ShellToolbar from 'kiln/components/shell/toolbar'
import RowsSkeleton from 'kiln/components/shell/rows-skeleton'
import { ago } from '@kiln/pr'
import {
  FlagSourceKind,
  FlagSourceLevel,
  FlagStatus,
  type FlagControl,
  type OperateAnswer,
  type OperateAuditEntry,
  type OperateFiled,
  type OperateFlag,
  type OperateSource,
} from '@kiln/flags/operate'
import type ClockService from 'kiln/services/clock'
import { OperateState } from 'kiln/services/operate'
import type TrackerService from 'kiln/services/tracker'
import FlagInspector from './inspector.gts'
import {
  auditText,
  eyebrow,
  filedMeta,
  filedTone,
  issueOfFlag,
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

/** The cell "Flag": the key on one line. A click on the row selects it, and the row is tinted. */
const FlagCell: TOC<{ Args: { flag: OperateFlag; selected: boolean } }> = <template>
  <span
    class='kiln-operate-key'
    data-selected={{if @selected 'true' 'false'}}
    data-test-kiln-operate-flag-key
  >{{@flag.key}}</span>
</template>

const eq = (a: unknown, b: unknown) => a === b

/** True while Operate waits for the Kiln server (board Loading A). */
const reading = (state: OperateState) =>
  state === OperateState.Idle || state === OperateState.Loading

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
 * Operate (Kiln Tracker FR-3, WI-6), as the Operate design board has it: the flags of each source
 * in a Lattice grid, one clean line for each flag, and the selected flag in the inspector, with
 * the rollout and its controls. Under the table: the issues that Benchdog filed, the audit log
 * and the flag sources. Only owners see it.
 */
export default class OperatePage extends Component<OperateSignature> {
  @service declare clock: ClockService
  @service declare tracker: TrackerService

  /** The key of the flag that the user selected, or null: then the first flag is selected. */
  @tracked picked: string | null = null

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

  /** True for the flag of the rollout. A read-only source can have a flag with the same key. */
  isRollout = (flag: OperateFlag): boolean =>
    this.rollout !== null && flagId(flag) === flagId(this.rollout.flag)

  get rollout(): Rollout | null {
    return this.answer && this.production ? rolloutOf(this.answer) : null
  }

  /**
   * The selected flag: the one that the user picked, else the flag that rolls out, so Halt shows
   * at once during an incident, else the first flag (board Operate).
   */
  get selected(): OperateFlag | null {
    const flags = this.answer?.flags ?? []
    return (
      flags.find(flag => flagId(flag) === this.picked) ??
      flags.find(flag => this.isRollout(flag)) ??
      flags[0] ??
      null
    )
  }

  get environment(): string {
    return this.answer?.environment ?? ''
  }

  get selectedId(): string | null {
    return this.selected ? flagId(this.selected) : null
  }

  /** The rollout card shows for the flag that rolls out now. */
  get selectedRollout(): Rollout | null {
    return this.selected && this.isRollout(this.selected) ? this.rollout : null
  }

  /** The issue of the selected flag, from the tracker when its team is open. */
  get issue(): string {
    void this.tracker.revision
    const team = this.tracker.team
    if (!team || !this.selected) return ''
    const finished = new Set(
      team
        .team()
        .workflow.filter(state => state.category.finished)
        .map(state => state.id),
    )
    return issueOfFlag(team.issues().issues, finished, this.selected.key)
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

  /** The rows that Lattice gives an ID in `data-row-id`: a click on a row selects its flag. */
  clicks = modifier((element: HTMLElement) => {
    const click = (event: MouseEvent) => {
      const id = (event.target as Element).closest('[data-row-id]')?.getAttribute('data-row-id')
      if (id) this.picked = id
    }
    element.addEventListener('click', click)
    return () => element.removeEventListener('click', click)
  })

  /** Enter on a cell selects the flag of its row. */
  activate = ({ row }: { row: { original: unknown } }): void => {
    this.picked = flagId(row.original as OperateFlag)
  }

  <template>
    <div class='kiln-page kiln-operate-page' data-test-kiln-operate>
      <ShellToolbar>
        <:default>
          <h1 data-test-kiln-title>Operate</h1>
          {{#if this.answer}}
            <Badge @variant='outline' class='kiln-operate-owners'><Icon
                @icon={{Lock}}
                @size={{12}}
              />Owners only</Badge>
          {{/if}}
        </:default>
        <:actions>
          {{#if this.answer}}
            <ToggleGroup
              @type='single'
              @value={{this.answer.environment}}
              @onValueChange={{this.pickEnvironment}}
              @size='sm'
              aria-label='Environment'
              class='kiln-segmented'
              as |g|
            >
              {{#each this.answer.environments as |environment|}}
                <g.Item @value={{environment}}>{{environment}}</g.Item>
              {{/each}}
            </ToggleGroup>
          {{/if}}
        </:actions>
      </ShellToolbar>
      <section class='kiln-operate'>
        {{#if this.answer}}
          <p class='kiln-operate-lead'>
            Benchdog holds a flag for each risky step of a plan. Kiln can step, halt and start a
            Benchdog rollout again.
            {{#if this.readOnlyNames}}
              Kiln also reads the flags of
              {{this.readOnlyNames}}, but it cannot change them.
            {{/if}}
          </p>
          <p class='kiln-operate-eyebrow' data-test-kiln-operate-eyebrow>{{this.eyebrow}}</p>

          {{#if @error}}
            <Alert @variant='destructive' class='kiln-error' as |alert|>
              <alert.Description data-test-kiln-operate-error>{{@error}}</alert.Description>
            </Alert>
          {{/if}}

          <div class='kiln-operate-grid' {{this.clicks}}>
            <LatticeGrid
              @data={{this.answer.flags}}
              @getRowId={{flagId}}
              @label='The flags'
              @rowHeight={{44}}
              @onCellActivate={{this.activate}}
              as |g|
            >
              <g.Column @id='flag' @label='Flag' @size={{240}} @flex={{1}} @value={{flagKey}}>
                <:cell as |c|><FlagCell
                    @flag={{c.data}}
                    @selected={{eq (flagId c.data) this.selectedId}}
                  /></:cell>
              </g.Column>
              <g.Column
                @id='source'
                @label='Source'
                @size={{200}}
                @flex={{1}}
                @value={{sourceWord}}
              />
              <g.Column
                @id='who'
                @label='Who gets it'
                @size={{200}}
                @flex={{1}}
                @value={{whoGetsIt}}
              />
              <g.Column @id='state' @label='State' @size={{140}} @value={{stateWord}}>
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

          <section class='kiln-operate-more' aria-labelledby='kiln-operate-filed-title'>
            <h2 id='kiln-operate-filed-title' class='kiln-inspector-title'>Issues that Benchdog
              filed</h2>
            <p class='kiln-muted' data-test-kiln-operate-filed-count>{{this.filed.length}} open</p>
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
                No open issue. Kiln files an issue in the team OPS for each halted rollout and each
                stale flag.
              </p>
            {{/if}}
          </section>

          <section class='kiln-operate-more' aria-labelledby='kiln-operate-audit-title'>
            <h2 id='kiln-operate-audit-title' class='kiln-inspector-title'>Audit log</h2>
            {{#if this.auditEntries.length}}
              <ul class='kiln-operate-audit'>
                {{#each this.auditEntries as |item|}}
                  <li data-test-kiln-operate-audit>
                    <Badge
                      @variant='secondary'
                      class='kiln-operate-action-name'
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
              Each entry is in the hash chain of Benchdog, so nobody can change an old entry. The
              sink posts each entry to
              <code>/hooks/benchdog</code>
              with
              <code>x-benchdog-signature</code>.
            </p>
          </section>

          <section class='kiln-operate-more' aria-labelledby='kiln-operate-sources-title'>
            <h2 id='kiln-operate-sources-title' class='kiln-inspector-title'>Flag sources</h2>
            <p class='kiln-muted'>Kiln reads flags at three levels. A flag that gives each actor the
              same value for 30 days is stale.</p>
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
                after 24 hours at 100%. It reports no halts. Set the keys of a provider on the Kiln
                server to connect it.
              </p>
            {{/if}}
          </section>
        {{else if (reading @state)}}
          <RowsSkeleton @status='Kiln reads the flags.' />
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
      {{#if this.selected}}
        <ShellInspector @label='Selected flag' @width={{340}}>
          <FlagInspector
            @flag={{this.selected}}
            @environment={{this.environment}}
            @rollout={{this.selectedRollout}}
            @issue={{this.issue}}
            @readOnly={{isReadOnly this.selected}}
            @busy={{@busy}}
            @onControl={{@onControl}}
          />
        </ShellInspector>
      {{/if}}
    </div>
  </template>
}
