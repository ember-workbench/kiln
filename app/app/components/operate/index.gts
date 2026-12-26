import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import { service } from '@ember/service'
import { modifier } from 'ember-modifier'
import { Alert, Badge, Icon } from '@ember-joinery/ember'
import { Lock } from 'lucide'
import ShellInspector from 'kiln/components/shell/inspector'
import ShellToolbar from 'kiln/components/shell/toolbar'
import RowsSkeleton from 'kiln/components/shell/rows-skeleton'
import { ago } from '@kiln/pr'
import {
  FlagSourceKind,
  FlagSourceLevel,
  type FlagControl,
  type OperateAnswer,
  type OperateFlag,
  type OperateSource,
} from '@kiln/flags/operate'
import type ClockService from 'kiln/services/clock'
import { OperateState } from 'kiln/services/operate'
import type TrackerService from 'kiln/services/tracker'
import FlagInspector from './inspector.gts'
import {
  AuditLog,
  emptyOf,
  Environments,
  FiledIssues,
  flagId,
  FlagsGrid,
  FlagSources,
  Lead,
  OperateEmpty,
  type AuditItem,
  type FiledItem,
  type SourceItem,
} from './sections.gts'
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
  type Rollout,
} from './text.ts'

/** Each source but Benchdog is read only: Kiln cannot step, halt or start its flags. */
const isReadOnly = (flag: OperateFlag) => flag.source !== FlagSourceKind.Benchdog.value
const sourceName = (source: OperateSource) =>
  FlagSourceKind.valueFor(source.kind)?.word ?? source.kind
const READ_ONLY_KINDS = (FlagSourceKind.values as FlagSourceKind[]).filter(
  kind => kind.level === FlagSourceLevel.ReadOnly && kind !== FlagSourceKind.Waffle,
)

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

/** True while Operate waits for the Kiln server (board Loading A). */
const reading = (state: OperateState) =>
  state === OperateState.Idle || state === OperateState.Loading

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

  get auditEntries(): AuditItem[] {
    const now = this.clock.clock.now()
    return (this.answer?.audit ?? []).map(entry => ({
      entry,
      text: auditText(entry),
      when: ago(entry.at, now),
    }))
  }

  get filed(): FiledItem[] {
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
            <Environments @answer={{this.answer}} @onPick={{this.pickEnvironment}} />
          {{/if}}
        </:actions>
      </ShellToolbar>
      <section class='kiln-operate'>
        {{#if this.answer}}
          <Lead @readOnlyNames={{this.readOnlyNames}} />
          <p class='kiln-operate-eyebrow' data-test-kiln-operate-eyebrow>{{this.eyebrow}}</p>

          {{#if @error}}
            <Alert @variant='destructive' class='kiln-error' as |alert|>
              <alert.Description data-test-kiln-operate-error>{{@error}}</alert.Description>
            </Alert>
          {{/if}}

          <div class='kiln-operate-grid' {{this.clicks}}>
            <FlagsGrid
              @flags={{this.answer.flags}}
              @selectedId={{this.selectedId}}
              @onActivate={{this.activate}}
            />
          </div>

          <FiledIssues @filed={{this.filed}} />

          <AuditLog @entries={{this.auditEntries}} />

          <FlagSources @sources={{this.sources}} @providers={{this.otherProviders}} />
        {{else if (reading @state)}}
          <RowsSkeleton @status='Kiln reads the flags.' />
        {{else if (emptyOf @state)}}
          <OperateEmpty @state={{@state}} />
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
