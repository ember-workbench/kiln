import Component from '@glimmer/component'
import { service } from '@ember/service'
import { Skeleton } from '@ember-joinery/ember'
import type { PrFrame } from '@kiln/pr'
import type { PrLinks } from '@kiln/stacks'
import type StackListService from 'kiln/services/stack-list'
import LinksRows from 'kiln/components/stack-list/links-rows'
import { gapText } from 'kiln/components/stack-list/links-text'

/** One acceptance criterion of a requirement that the pull request covers. */
interface Criterion {
  req: string
  text: string
}

/**
 * The plan panel of the PR frame (FR-9): the links of the pull request to its issue and its
 * plan (FR-7), as the links dialog of the list shows them, then the acceptance criteria of each
 * requirement that its work items cover, from the PRD page of the plan (board PullRequest).
 */
export default class PlanPanel extends Component<{ Args: { frame: PrFrame } }> {
  @service('stack-list') declare stackList: StackListService

  get links(): PrLinks | null {
    return this.stackList.linksOf(this.args.frame.pr)
  }

  get gap(): string {
    const links = this.links
    return links?.gap ? gapText(links.gap, links, this.args.frame.pr.repo) : ''
  }

  /** The criteria of the requirements of the work items, in the order of the work items. */
  get criteria(): Criterion[] {
    const { repo } = this.args.frame.pr
    const seen = new Set<string>()
    return (this.links?.items ?? []).flatMap(item => {
      const cards = this.stackList.prdPageOf(repo, item.prd.key)?.cards
      return item.reqs.flatMap(req => {
        if (seen.has(req)) return []
        seen.add(req)
        return (cards?.reqs.get(req)?.criteria ?? []).map(text => ({ req, text }))
      })
    })
  }

  <template>
    <aside class='kiln-plan-panel' aria-labelledby='kiln-plan-title' data-test-kiln-plan-panel>
      <h2 id='kiln-plan-title' class='kiln-plan-title'>Plan</h2>
      {{#if this.links}}
        {{#if this.gap}}
          <p class='kiln-links-gap'>{{this.gap}}</p>
        {{/if}}
        <LinksRows @links={{this.links}} />
        {{#if this.criteria.length}}
          <h3 class='kiln-plan-subtitle' id='kiln-plan-criteria'>Acceptance criteria</h3>
          <ul class='kiln-plan-criteria' aria-labelledby='kiln-plan-criteria'>
            {{#each this.criteria as |criterion|}}
              <li data-test-kiln-plan-criterion><b>{{criterion.req}}</b> {{criterion.text}}</li>
            {{/each}}
          </ul>
        {{/if}}
      {{else}}
        <Skeleton class='kiln-plan-skeleton' />
        <p class='kiln-muted'>Kiln reads the links of the repo.</p>
      {{/if}}
    </aside>
  </template>
}
