import Component from '@glimmer/component'
import { service } from '@ember/service'
import { LinkTo } from '@ember/routing'
import { GroupKind, type Group, type Member } from '@kiln/stacks'
import type HostService from 'kiln/services/host'
import type StackListService from 'kiln/services/stack-list'
import { stackModels } from './group-head.gts'
import MergeAction, { mergeableOf } from './merge-action.gts'
import StackDrawing from './stack-drawing.gts'
import { nextStepParts, type StepPart } from './text.ts'

const isCheck = (part: StepPart) => part.kind === 'check'

interface Plan {
  title: string
  models: [string, string, string]
  items: string
  issues: string
}

/**
 * The panel of the stack list (the approved board of the app polish): the name of the selected
 * stack, the drawing of the stack, the next step with its Merge button, and the plan with its work
 * items and issues. Merge is the one filled button of the page (finding 6). The plan links to the
 * Plan page (DEC-5 of the three-pane plan).
 */
export default class StackInspector extends Component<{ Args: { group: Group } }> {
  @service('stack-list') declare stackList: StackListService
  @service declare host: HostService

  /**
   * The parts of the next step: each check name is in mono. The names come from the PR queries that
   * the session already made (the stack page or a PR page): the panel makes no query of its own, so
   * the list stays at four queries (NFR-6).
   */
  get stepParts(): StepPart[] {
    return nextStepParts(this.args.group, this.stackList.failedChecks)
  }

  get single(): boolean {
    return this.args.group.kind === GroupKind.Single
  }

  get title(): string {
    return this.single ? 'Not in a stack' : this.stackList.nameOf(this.args.group)
  }

  /** "#12" for a stack with the name of its plan, or the repo of the pull requests in no stack. */
  get place(): string {
    const { group } = this.args
    if (this.single) return group.repo.split('/').at(-1) ?? group.repo
    const number = stackModels(group)?.[2]
    return number && this.title !== group.label ? `#${number}` : ''
  }

  get mergeable(): Member | null {
    return this.single ? null : mergeableOf(this.args.group)
  }

  /** True while the demo merges: a second click sends no second merge. */
  get busy(): boolean {
    return this.stackList.merging !== null
  }

  get plan(): Plan | null {
    const [line] = this.stackList.planOf(this.args.group)
    if (!line) return null
    const issues = new Set<string>()
    for (const member of this.args.group.members) {
      const issue = this.stackList.linksOf(member.pr)?.issue
      if (issue) issues.add(issue.id)
    }
    const [owner = '', repo = ''] = this.args.group.repo.split('/')
    return {
      title: line.prd.title,
      models: [owner, repo, line.prd.key],
      items: line.items.map(item => item.id).join(', '),
      issues: [...issues].sort().join(', '),
    }
  }

  <template>
    <div class='kiln-inspector-head'>
      <h2><span data-test-kiln-stack-inspector-title>{{this.title}}</span>
        {{#if this.place}}<span
            class='kiln-inspector-place'
            data-test-kiln-stack-inspector-place
          >{{this.place}}</span>{{/if}}</h2>
    </div>
    <div class='kiln-panel'>
      <section class='kiln-panel-part' aria-label='Stack'>
        <StackDrawing @group={{@group}} />
      </section>
      <section class='kiln-panel-part kiln-panel-next' aria-label='Next step'>
        <p data-test-kiln-stack-inspector-next>{{#each this.stepParts as |part|}}{{#if
              (isCheck part)
            }}<code
                class='kiln-step-check'
              >{{part.text}}</code>{{else}}{{part.text}}{{/if}}{{/each}}</p>
        {{#if this.mergeable}}
          <MergeAction
            @mergeable={{this.mergeable}}
            @merges={{this.host.merges}}
            @busy={{this.busy}}
            @merge={{this.stackList.merge}}
            class='kiln-panel-merge'
          />
        {{/if}}
      </section>
      {{#if this.plan}}
        <section class='kiln-panel-part' aria-label='Plan'>
          <dl class='kiln-panel-plan' data-test-kiln-stack-inspector-plan>
            <dt>Plan</dt>
            <dd><LinkTo
                @route='plan'
                @models={{this.plan.models}}
                data-test-kiln-stack-inspector-plan-link
              >{{this.plan.title}}</LinkTo></dd>
            {{#if this.plan.items}}
              <dt>Work items</dt>
              <dd>{{this.plan.items}}</dd>
            {{/if}}
            {{#if this.plan.issues}}
              <dt>Issues</dt>
              <dd>{{this.plan.issues}}</dd>
            {{/if}}
          </dl>
        </section>
      {{/if}}
    </div>
  </template>
}
