import Component from '@glimmer/component'
import { service } from '@ember/service'
import { fn } from '@ember/helper'
import { ChevronDown } from 'lucide'
import { Button, DropdownMenu, Icon } from '@ember-joinery/ember'
import type RouterService from '@ember/routing/router-service'
import type StackListService from 'kiln/services/stack-list'

/**
 * The repo picker of the bar (board Bar): the repo of the page, else the picked repo, else the
 * first repo of the list. Its menu has each repo of the list. A pick sets the repo of Insights,
 * and on the Coder insights screen it opens the screen of that repo.
 */
export default class RepoPicker extends Component {
  @service declare router: RouterService
  @service('stack-list') declare stackList: StackListService

  get repos(): string[] {
    return [...new Set(this.stackList.list?.groups.map(group => group.repo) ?? [])]
  }

  /** The owner and repo of the route of the page, for example a stack page, or null. */
  get routeRepo(): string | null {
    const params = this.router.currentRoute?.params ?? {}
    return params['owner'] && params['repo'] ? `${params['owner']}/${params['repo']}` : null
  }

  get repo(): string {
    return this.routeRepo ?? this.stackList.repo ?? this.repos[0] ?? ''
  }

  pick = (repo: string): void => {
    this.stackList.repo = repo
    if (this.router.currentRouteName === 'insights')
      void this.router.transitionTo('insights', ...(repo.split('/') as [string, string]))
  }

  <template>
    {{#if this.repo}}
      <DropdownMenu @name='repo' as |m|>
        <Button
          @variant='outline'
          @size='sm'
          class='kiln-repo-picker'
          aria-label='Repository: {{this.repo}}'
          data-no-drag
          data-test-kiln-repo-picker
          {{m.trigger}}
        >{{this.repo}}<Icon @icon={{ChevronDown}} @size={{14}} /></Button>
        <m.Content>
          <m.Label>Repositories of your stacks</m.Label>
          {{#each this.repos as |repo|}}
            <m.Item @onSelect={{fn this.pick repo}}>{{repo}}</m.Item>
          {{/each}}
        </m.Content>
      </DropdownMenu>
    {{/if}}
  </template>
}
