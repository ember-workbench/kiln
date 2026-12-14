import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import { service } from '@ember/service'
import { on } from '@ember/modifier'
import { LinkTo } from '@ember/routing'
import { Dialog, Input, Label } from '@ember-joinery/ember'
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
 * The dialog of the search of the bar (board Bar): the plans and the pull requests of the list whose title has
 * each word, or whose number is the search ("#144" or "144"). A result opens the Plan page or the
 * PR frame. It searches only what the list already read, so it calls no network. The issues page
 * has its own palette (Kiln Tracker FR-22), which is too large for the scripts of the page (NFR-1).
 * The bar loads this dialog on the first open, so it is not in the scripts of the page either.
 */
export default class BarSearchPanel extends Component<{
  Args: { open: boolean; onOpenChange: (open: boolean) => void }
}> {
  @service('stack-list') declare stackList: StackListService

  @tracked words = ''

  setOpen = (open: boolean): void => {
    if (!open) this.words = ''
    this.args.onOpenChange(open)
  }

  close = (): void => this.setOpen(false)

  setWords = (words: string): void => {
    this.words = words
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

  <template>
    <Dialog @name='search' @open={{@open}} @onOpenChange={{this.setOpen}} as |d|>
      <d.Content @showCloseButton={{true}} class='kiln-search' data-test-kiln-search-dialog>
        <d.Header>
          <d.Title>Search</d.Title>
          <d.Description>The pull requests and the plans of your list.</d.Description>
        </d.Header>
        <Label for='kiln-search-words' class='kiln-sr-only'>Search</Label>
        <Input
          id='kiln-search-words'
          placeholder='A title or #144'
          autocomplete='off'
          @value={{this.words}}
          @onValueChange={{this.setWords}}
        />
        {{#if this.results.length}}
          <ul class='kiln-search-results'>
            {{#each this.results key='key' as |result|}}
              <li>
                <LinkTo
                  @route={{result.route}}
                  @models={{result.models}}
                  class='kiln-search-result'
                  data-test-kiln-search-result
                  {{on 'click' this.close}}
                >{{#if result.number}}<span
                      class='kiln-search-number'
                    >{{result.number}}</span>{{/if}}
                  {{result.title}}
                  <span class='kiln-muted'>{{result.note}}</span></LinkTo>
              </li>
            {{/each}}
          </ul>
        {{else if this.words}}
          <p class='kiln-muted' data-test-kiln-search-empty>No pull request or plan matches.</p>
        {{/if}}
      </d.Content>
    </Dialog>
  </template>
}
