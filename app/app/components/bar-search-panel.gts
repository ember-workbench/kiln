import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import { service } from '@ember/service'
import { on } from '@ember/modifier'
import type RouterService from '@ember/routing/router-service'
import { Command, CommandDialog } from '@ember-joinery/ember'
import { plansOf } from '@kiln/stacks'
import type StackListService from 'kiln/services/stack-list'
import { prModels } from 'kiln/components/stack-list/text'

interface Result {
  key: string
  title: string
  /** The words after the title: "Plan · joegaudet/harnessed", or the repo of a pull request. */
  note: string
  /** "#144" for a pull request, else an empty text. */
  number: string
  route: string
  models: (string | number)[]
}

/** The most results that the dialog shows. */
const MAX = 8

/**
 * The dialog of the search of the sidebar (board Sidebar, ⌘K): the plans and the pull requests of the list whose title has
 * each word, or whose number is the search ("#144" or "144"). A result opens the Plan page or the
 * PR frame. It searches only what the list already read, so it calls no network. The issues page
 * has its own palette (Kiln Tracker FR-22), which is too large for the scripts of the page (NFR-1).
 * The sidebar loads this dialog on the first open, so it is not in the scripts of the page either.
 */
export default class BarSearchPanel extends Component<{
  Args: { open: boolean; onOpenChange: (open: boolean) => void }
}> {
  @service declare router: RouterService
  @service('stack-list') declare stackList: StackListService

  @tracked words = ''

  setOpen = (open: boolean): void => {
    if (!open) this.words = ''
    this.args.onOpenChange(open)
  }

  close = (): void => this.setOpen(false)

  typed = (event: Event): void => {
    this.words = (event.target as HTMLInputElement).value
  }

  get empty(): boolean {
    return this.words.trim() !== '' && this.results.length === 0
  }

  get all(): Result[] {
    const plans: Result[] = []
    for (const [repo, links] of this.stackList.repoLinks) {
      if (links.state !== 'ok') continue
      const [owner = '', name = ''] = repo.split('/')
      for (const plan of plansOf(links.docs.links))
        plans.push({
          key: `${repo}:${plan.key}`,
          title: plan.title,
          note: `Plan · ${repo}`,
          number: '',
          route: 'plan',
          models: [owner, name, plan.key],
        })
    }
    const prs = (this.stackList.list?.groups ?? []).flatMap(group =>
      group.members.map(({ pr }) => ({
        key: pr.id,
        title: pr.title,
        note: pr.repo,
        number: `#${pr.number}`,
        route: 'pr',
        models: prModels(pr),
      })),
    )
    return [...plans, ...prs]
  }

  get results(): Result[] {
    const words = this.words.toLowerCase().split(/\s+/).filter(Boolean)
    if (words.length === 0) return []
    const number = /^#?(\d+)$/.exec(this.words.trim())?.[1]
    return this.all
      .filter(result =>
        number
          ? result.number === `#${number}`
          : words.every(word => result.title.toLowerCase().includes(word)),
      )
      .slice(0, MAX)
  }

  /** The page of a result, from the search or the keys. */
  go = (result: Result): void => {
    this.close()
    void this.router.transitionTo(result.route, ...result.models)
  }

  pick = (key: string): void => {
    const result = this.results.find(result => result.key === key)
    if (result) this.go(result)
  }

  <template>
    {{! The Joinery CommandDialog gives the keys of a command menu. Kiln filters the results itself:
      the words must all be in the title, or the search is a number. }}
    <CommandDialog
      @open={{@open}}
      @onOpenChange={{this.setOpen}}
      @title='Search'
      @description='The pull requests and the plans of your list.'
      @showCloseButton={{true}}
      class='kiln-search'
      data-test-kiln-search-dialog
    >
      <Command @shouldFilter={{false}} @onSelect={{this.pick}} as |c|>
        <c.Input
          aria-label='Search'
          placeholder='A title or #144'
          autocomplete='off'
          {{on 'input' this.typed}}
        />
        <c.List @label='Results'>
          {{#each this.results key='key' as |result|}}
            <c.Item
              @value={{result.key}}
              class='kiln-search-result'
              data-test-kiln-search-result
            >{{#if result.number}}<span class='kiln-search-number'>{{result.number}}</span>{{/if}}
              {{result.title}}
              <span class='kiln-muted'>{{result.note}}</span></c.Item>
          {{/each}}
        </c.List>
        {{#if this.empty}}
          <p class='kiln-muted kiln-search-empty' data-test-kiln-search-empty>No pull request or
            plan matches.</p>
        {{/if}}
      </Command>
    </CommandDialog>
  </template>
}
