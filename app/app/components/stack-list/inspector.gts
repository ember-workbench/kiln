import Component from '@glimmer/component'
import { service } from '@ember/service'
import { LinkTo } from '@ember/routing'
import { GroupKind, type Group } from '@kiln/stacks'
import type StackListService from 'kiln/services/stack-list'
import { nextStepParts, stackNumbers, type StepPart } from './text.ts'

const isPr = (part: StepPart) => part.kind === 'pr'
const isCheck = (part: StepPart) => part.kind === 'check'

/**
 * The inspector of the stack list (board Stacks): the name of the selected stack, the three
 * numbers (ready, failing, to restack), the next step, and the plan. The plan card links to the
 * Plan page (DEC-5 of the three-pane plan).
 */
export default class StackInspector extends Component<{ Args: { group: Group } }> {
  @service('stack-list') declare stackList: StackListService

  /**
   * The parts of the next step: each pull request number in bold, each check name in mono. The
   * names come from the PR queries that the session already made (the stack page or a PR page):
   * the inspector makes no query of its own, so the list stays at four queries (NFR-6).
   */
  get stepParts(): StepPart[] {
    return nextStepParts(this.args.group, this.stackList.failedChecks)
  }

  get title(): string {
    const { group } = this.args
    return group.kind === GroupKind.Single ? group.repo : group.label
  }

  get plan(): { title: string; models: [string, string, string]; rest: string } | null {
    const [line] = this.stackList.planOf(this.args.group)
    if (!line) return null
    const issues = new Set<string>()
    for (const member of this.args.group.members) {
      const issue = this.stackList.linksOf(member.pr)?.issue
      if (issue) issues.add(issue.id)
    }
    const [owner = '', repo = ''] = this.args.group.repo.split('/')
    const rest = [line.items.map(item => item.id).join(', '), [...issues].sort().join(', ')]
    return {
      title: line.prd.title,
      models: [owner, repo, line.prd.key],
      rest: rest.filter(Boolean).join(' · '),
    }
  }

  <template>
    <div class='kiln-inspector-head'>
      <h2 data-test-kiln-stack-inspector-title>{{this.title}}</h2>
    </div>
    <div class='kiln-inspector-body'>
      <section class='kiln-inspector-card kiln-stack-numbers' aria-label='Summary'>
        {{#each (stackNumbers @group) as |number|}}
          <p data-test-kiln-stack-inspector-number>
            <b data-tone={{number.tone}}>{{number.count}}</b>
            <span>{{number.word}}</span>
          </p>
        {{/each}}
      </section>
      <section class='kiln-inspector-card' aria-labelledby='kiln-stack-next-title'>
        <h3 id='kiln-stack-next-title' class='kiln-inspector-title'>Next step</h3>
        <p class='kiln-inspector-text' data-test-kiln-stack-inspector-next>{{#each
            this.stepParts
            as |part|
          }}{{#if (isPr part)}}<b>{{part.text}}</b>{{else if (isCheck part)}}<code
                class='kiln-step-check'
              >{{part.text}}</code>{{else}}{{part.text}}{{/if}}{{/each}}</p>
      </section>
      {{#if this.plan}}
        <section class='kiln-inspector-card' aria-labelledby='kiln-stack-plan-title'>
          <h3 id='kiln-stack-plan-title' class='kiln-inspector-title'>Plan</h3>
          <p class='kiln-inspector-text' data-test-kiln-stack-inspector-plan>
            <LinkTo
              @route='plan'
              @models={{this.plan.models}}
              data-test-kiln-stack-inspector-plan-link
            >{{this.plan.title}}</LinkTo>
            ·
            {{this.plan.rest}}
          </p>
        </section>
      {{/if}}
    </div>
  </template>
}
