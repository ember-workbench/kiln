import type { TOC } from '@ember/component/template-only'
import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import { service } from '@ember/service'
import { on } from '@ember/modifier'
import { Alert, Button } from '@ember-joinery/ember'
import type { LinksFile, PlanWorkItem } from '@kiln/stacks'
import type { ImportReport } from '@kiln/tracker-docs'
import { Flag, SyncState } from 'kiln/enums'
import type FlagsService from 'kiln/services/flags'
import type TrackerService from 'kiln/services/tracker'

export interface PlanImportSignature {
  Args: {
    /** owner/name */
    repo: string
    /** The key of the plan in the knowledge base: prd/<folder>. */
    plan: string
    title: string
    items: PlanWorkItem[]
    /** The tracker of the knowledge base, from links.json, or none. */
    tracker: Readonly<NonNullable<LinksFile['tracker']>> | null | undefined
  }
}

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/** The lines of the report of an import (FR-14). */
export function importLines(report: ImportReport, team: string): string[] {
  const items = report.created.length + report.changed.length + report.same.length
  const lines = [
    `Kiln imported ${count(items, 'work item', 'work items')} into ${team}.`,
    `${report.created.length} new, ${report.changed.length} changed, ${report.same.length} with no change.`,
    `${count(report.blockers, 'blocker', 'blockers')}.`,
  ]
  if (report.gone.length > 0)
    lines.push(`Not in the plan now: ${report.gone.join(', ')}. Their issues stay.`)
  if (report.outside.length > 0)
    lines.push(`Blockers from outside the plan, left out: ${report.outside.join(', ')}.`)
  return lines
}

/** The lines of the report of a delete of an import (FR-14). */
export function deleteLines(result: { deleted: string[]; kept: string[] }): string[] {
  const lines = [`Kiln deleted ${count(result.deleted.length, 'issue', 'issues')} of this plan.`]
  if (result.kept.length > 0)
    lines.push(`Kiln kept ${result.kept.join(', ')}: a person or an agent moved them.`)
  return lines
}

/** Why Kiln does not import the plan, the report of the last import, and a refused write. */
const ImportNotes: TOC<{
  Args: { message: string | null; lines: string[]; error: string | null }
}> = <template>
  {{#if @message}}
    <Alert as |alert|>
      <alert.Description data-test-kiln-plan-import-message>{{@message}}</alert.Description>
    </Alert>
  {{/if}}
  {{#if @lines.length}}
    <Alert as |alert|>
      <alert.Description>
        {{#each @lines as |line|}}
          <p data-test-kiln-plan-import-line>{{line}}</p>
        {{/each}}
      </alert.Description>
    </Alert>
  {{/if}}
  {{#if @error}}
    <Alert @variant='destructive' class='kiln-error' as |alert|>
      <alert.Description>{{@error}}</alert.Description>
    </Alert>
  {{/if}}
</template>

/**
 * The import of a plan into the team of the user (Kiln Tracker FR-14, WI-14), behind the flag
 * tracker.import. No design board has it: it is one button on the head of the story stick, and
 * Joinery alerts for the report. A plan whose links.json names another Kiln team does not go
 * into this team.
 */
export default class PlanImport extends Component<PlanImportSignature> {
  @service declare flags: FlagsService
  @service declare tracker: TrackerService

  /** The report of the last import or delete, and its plan: another plan does not show it. */
  @tracked report: { id: string; lines: string[] } | null = null
  @tracked busy = false

  get shown(): boolean {
    void this.tracker.revision
    return this.flags.on(Flag.Import) && this.tracker.team !== null && this.args.items.length > 0
  }

  get lines(): string[] {
    return this.report?.id === this.importId ? this.report.lines : []
  }

  get teamKey(): string {
    void this.tracker.revision
    return this.tracker.team?.team().key ?? ''
  }

  /** Why Kiln does not import the plan, or null. */
  get message(): string | null {
    const tracker = this.args.tracker
    if (this.teamKey === '')
      return 'Your team has no key yet. Import the plan after the first sync.'
    if (tracker?.kind === 'kiln' && tracker.space && tracker.space !== this.teamKey)
      return `This plan files its issues in the Kiln team ${tracker.space}. Your team is ${this.teamKey}, so Kiln does not import it.`
    // Two offline imports of one plan write two times of creation, and the server refuses one.
    if (this.tracker.sync === SyncState.Offline)
      return 'Kiln is offline. Import the plan when Kiln is online again.'
    return null
  }

  get importId(): string {
    return `${this.args.repo}/${this.args.plan}`
  }
  /** True when the team has an issue of this import, so the owner can delete it. */
  get imported(): boolean {
    void this.tracker.revision
    const prefix = `${this.importId}#`
    return this.tracker.team?.issues().issues.some(i => i.import?.startsWith(prefix)) ?? false
  }

  import = async (): Promise<void> => {
    const id = this.importId
    this.busy = true
    try {
      const report = await this.tracker.importPlan({
        id,
        title: this.args.title,
        items: this.args.items,
      })
      this.report = report && { id, lines: importLines(report, this.teamKey) }
    } finally {
      this.busy = false
    }
  }

  deleteImport = (): void => {
    const id = this.importId
    const result = this.tracker.deleteImport(id, `the delete of ${this.args.title}`)
    this.report = result && { id, lines: deleteLines(result) }
  }

  <template>
    {{#if this.shown}}
      <div class='kiln-plan-import' data-test-kiln-plan-import>
        <div class='kiln-plan-import-actions'>
          <Button
            @variant='outline'
            disabled={{if this.message true this.busy}}
            data-test-kiln-plan-import-button
            {{on 'click' this.import}}
          >Import into the team</Button>
          {{#if this.imported}}
            <Button
              @variant='outline'
              disabled={{this.busy}}
              data-test-kiln-plan-import-delete
              {{on 'click' this.deleteImport}}
            >Delete the import</Button>
          {{/if}}
        </div>
        <ImportNotes
          @message={{this.message}}
          @lines={{this.lines}}
          @error={{this.tracker.error}}
        />
      </div>
    {{/if}}
  </template>
}
