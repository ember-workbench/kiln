import Component from '@glimmer/component'
import { service } from '@ember/service'
import { modifier } from 'ember-modifier'
import { Button, Collapsible, Icon } from '@ember-joinery/ember'
import { Check, ChevronRight, Circle, LoaderCircle, Minus, X } from 'lucide'
import { JobState, LOG_LINES, type CheckJob, type PrFrame } from '@kiln/pr'
import type HostService from 'kiln/services/host'
import type PrFrameService from 'kiln/services/pr-frame'

/** The icon of each state. The word next to it carries the meaning (NFR-7). */
const iconOf = (job: CheckJob): typeof Check =>
  JobState.match(job.state)
    .when([JobState.Failed], () => X)
    .when([JobState.Pending], () => LoaderCircle)
    .when([JobState.Cancelled], () => Minus)
    .when([JobState.Passed], () => Check)
    .when([JobState.Skipped, JobState.Neutral], () => Circle)
    .exhaustive()
const isFailing = (job: CheckJob) => job.state === JobState.Failed
const keyOf = (job: CheckJob) => `${job.id ?? ''}:${job.name}`

/**
 * The log of a failed job: its last 200 lines (FR-11). The desktop reads it; the PWA cannot,
 * because GitHub sends the file from another host (the capability `jobLogs`), so it links to
 * the job on GitHub.
 */
class JobLog extends Component<{ Args: { job: CheckJob; repo: string } }> {
  @service('pr-frame') declare prFrame: PrFrameService
  @service declare host: HostService

  get canRead(): boolean {
    return this.args.job.id !== null && (this.host.host?.capabilities().jobLogs ?? false)
  }

  get log(): { lines: string[] } | { error: string } | undefined {
    const id = this.args.job.id
    return id === null ? undefined : this.prFrame.logs.get(id)
  }

  get lines(): string[] | null {
    const log = this.log
    return log !== undefined && 'lines' in log ? log.lines : null
  }

  /** True for a log with no line. */
  get empty(): boolean {
    return this.lines?.length === 0
  }

  get error(): string | null {
    const log = this.log
    return log !== undefined && 'error' in log ? log.error : null
  }

  read = modifier((_element: HTMLElement, [job, repo]: [CheckJob, string]) => {
    if (job.id !== null && this.canRead) this.prFrame.readLog(repo, job.id)
  })

  <template>
    {{#if this.canRead}}
      <div class='kiln-job-log' {{this.read @job @repo}}>
        {{#if this.empty}}
          <p class='kiln-muted' data-test-kiln-check-log-note>The log is empty.</p>
        {{else if this.lines}}
          <p class='kiln-muted'>The last {{LOG_LINES}} lines of the log:</p>
          <pre class='kiln-log' tabindex='0' aria-label='The log of {{@job.name}}'>{{#each
              this.lines
              as |line|
            }}<span data-test-kiln-check-log-line>{{line}}</span>{{/each}}</pre>
        {{else if this.error}}
          <p class='kiln-muted' data-test-kiln-check-log-note>Kiln could not read the log:
            {{this.error}}</p>
        {{else}}
          <p class='kiln-muted' role='status'>Kiln reads the log.</p>
        {{/if}}
      </div>
    {{else}}
      <p class='kiln-muted' data-test-kiln-check-log-note>Kiln in the browser cannot read the log of
        a job. Open the log on GitHub.</p>
    {{/if}}
  </template>
}

/**
 * The Checks tab (FR-11): the jobs by workflow, the failed ones first. A failed job opens with
 * its annotations and the end of its log. Each job links to GitHub.
 */
export default class Checks extends Component<{ Args: { frame: PrFrame } }> {
  @service declare host: HostService

  opens = (url: string | null): boolean => this.host.opensUrl(url)

  <template>
    <section class='kiln-checks' aria-labelledby='kiln-checks-title' data-test-kiln-checks>
      <h2 id='kiln-checks-title' class='kiln-section-title'>Checks</h2>
      <p class='kiln-muted' data-test-kiln-checks-summary>{{@frame.checks.summary}}</p>
      {{#each @frame.checks.groups key='workflow' as |group|}}
        <section class='kiln-check-group' data-test-kiln-check-group>
          <h3 class='kiln-check-workflow' data-test-kiln-check-workflow>{{group.workflow}}</h3>
          <ul class='kiln-check-jobs'>
            {{#each group.jobs key='name' as |job|}}
              <Collapsible @as='li' @defaultOpen={{isFailing job}} @name={{keyOf job}} as |c|>
                <div
                  class='kiln-check-job'
                  data-state={{job.state.value}}
                  data-open={{if c.isOpen 'true' 'false'}}
                  data-test-kiln-check-job
                >
                  <c.Trigger class='kiln-check-job-toggle' data-test-kiln-check-job-toggle>
                    <Icon @icon={{ChevronRight}} @size={{14}} class='kiln-chevron' />
                    <Icon @icon={{iconOf job}} @size={{14}} class='kiln-check-icon' />
                    <span data-test-kiln-check-job-name>{{job.name}}
                      <span class='kiln-check-state'>{{job.state.value}}</span></span>
                  </c.Trigger>
                  <c.Content class='kiln-check-details'>
                    {{#if job.description}}
                      <p class='kiln-muted'>{{job.description}}</p>
                    {{/if}}
                    {{#if job.annotations.length}}
                      <ul class='kiln-annotations'>
                        {{#each job.annotations as |note|}}
                          <li data-level={{note.level.value}} data-test-kiln-check-annotation>
                            <code>{{note.path}}:{{note.line}}</code>
                            {{#if note.title}}<b>{{note.title}}</b>{{/if}}
                            {{note.message}}
                          </li>
                        {{/each}}
                      </ul>
                    {{/if}}
                    {{#if (isFailing job)}}
                      <JobLog @job={{job}} @repo={{@frame.pr.repo}} />
                    {{/if}}
                    {{#if (this.opens job.url)}}
                      <Button
                        @as='a'
                        @variant='outline'
                        @size='sm'
                        href={{job.url}}
                        target='_blank'
                        rel='noopener noreferrer'
                      >Open on GitHub</Button>
                    {{/if}}
                  </c.Content>
                </div>
              </Collapsible>
            {{/each}}
          </ul>
        </section>
      {{else}}
        <p class='kiln-muted'>This pull request has no checks.</p>
      {{/each}}
    </section>
  </template>
}
