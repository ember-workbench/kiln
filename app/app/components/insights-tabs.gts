import Component from '@glimmer/component'
import { service } from '@ember/service'
import { LinkTo } from '@ember/routing'
import { Badge } from '@ember-joinery/ember'
import { Flag } from 'kiln/enums'
import type FlagsService from 'kiln/services/flags'
import type StackListService from 'kiln/services/stack-list'

const eq = (a: unknown, b: unknown) => a === b

/**
 * The tabs of the Insights area (joined design, boards InsightsCycles and InsightsCoder): Feature
 * cycles when its flag is on, and the Coder insights of a repo. Each tab is a route, so the tabs
 * are a nav of links with `aria-current`, not a tab list with panels.
 */
export default class InsightsTabs extends Component<{
  Args: { current: 'cycles' | 'coder'; repo?: string }
}> {
  @service declare flags: FlagsService
  @service('stack-list') declare stackList: StackListService

  get cycles(): boolean {
    return this.flags.on(Flag.Cycles)
  }

  /** The repo of the Coder insights: the repo of the page, the picked repo, else the first with groups. */
  get repo(): string | null {
    if (this.args.repo) return this.args.repo
    const repos = [this.stackList.repo, ...(this.stackList.list?.groups ?? []).map(g => g.repo)]
    return repos.find(repo => repo && this.stackList.insightsOf(repo).length > 0) ?? null
  }

  get models(): string[] {
    return this.repo?.split('/') ?? []
  }

  get count(): number {
    return this.repo ? this.stackList.insightsOf(this.repo).length : 0
  }

  <template>
    <nav class='kiln-insights-tabs' aria-label='Insights'>
      {{#if this.cycles}}
        <LinkTo
          @route='cycles'
          aria-current={{if (eq @current 'cycles') 'page'}}
          data-test-kiln-insights-tab
        >Feature cycles</LinkTo>
      {{/if}}
      {{#if this.repo}}
        <LinkTo
          @route='insights'
          @models={{this.models}}
          aria-current={{if (eq @current 'coder') 'page'}}
          data-test-kiln-insights-tab
        >Coder insights
          <Badge @variant='secondary' class='kiln-count'>{{this.count}}</Badge></LinkTo>
      {{/if}}
    </nav>
  </template>
}
