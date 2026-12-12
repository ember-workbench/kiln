import Component from '@glimmer/component'
import { service } from '@ember/service'
import { LinkTo } from '@ember/routing'
import { Badge, Icon } from '@ember-joinery/ember'
import { Lightbulb } from 'lucide'
import { insightBadge } from '@kiln/stacks'
import type StackListService from 'kiln/services/stack-list'

/**
 * The link to the Coder insights screen of a repo (FR-23), when the repo has groups.
 * In the Tree, only the badge shows, and the name of the link is for screen readers. It has the
 * badge "1 insight" when the repo has an insight pull request that the user did not see (FR-25):
 * an icon and the word, as the signals have.
 */
export default class InsightsLink extends Component<{ Args: { repo: string; inGrid?: boolean } }> {
  @service('stack-list') declare stackList: StackListService

  /** The repo row of the Tree has little room, so it shows the link only with the badge. */
  get shown(): boolean {
    if (this.args.inGrid) return this.badge !== null
    return this.stackList.insightsOf(this.args.repo).length > 0
  }

  get badge(): string | null {
    const count = this.stackList.newInsightsOf(this.args.repo).length
    return count > 0 ? insightBadge(count) : null
  }

  get models(): string[] {
    return this.args.repo.split('/')
  }

  <template>
    {{#if this.shown}}
      {{! In the Tree the link is a tab stop, unlike the chips: Enter on a repo row expands or
        collapses it, and no other screen has this link (NFR-8). It shows only with the badge. }}
      <LinkTo
        @route='insights'
        @models={{this.models}}
        class='kiln-insights-link'
        data-test-kiln-insights-link
      >
        <span class={{if @inGrid 'kiln-sr-only'}} data-test-kiln-insights-link-label>Coder insights</span>
        {{#if this.badge}}
          <Badge @variant='outline' class='kiln-insight-badge' data-test-kiln-insight-badge><Icon
              @icon={{Lightbulb}}
            />{{this.badge}}</Badge>
        {{/if}}
      </LinkTo>
    {{/if}}
  </template>
}
