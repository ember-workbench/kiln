import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import { on } from '@ember/modifier'
import { waitForPromise } from '@ember/test-waiters'
import type { ComponentLike } from '@glint/template'
import { Search } from 'lucide'
import { Button, Icon } from '@ember-joinery/ember'

type Panel = ComponentLike<{
  Args: { open: boolean; onOpenChange: (open: boolean) => void }
}>

/**
 * The search button of the bar (board Bar). The dialog loads on the first open, so the scripts
 * of the page stay in NFR-1.
 */
export default class BarSearch extends Component {
  @tracked open = false
  @tracked Panel: Panel | null = null

  setOpen = (open: boolean): void => {
    this.open = open
  }

  show = (): Promise<void> =>
    waitForPromise(
      (async () => {
        this.Panel ??= (await import('kiln/components/bar-search-panel')).default
        this.open = true
      })(),
    )

  <template>
    <Button
      @variant='outline'
      @size='icon-sm'
      class='kiln-bar-search'
      aria-label='Search pull requests, plans and pages'
      data-no-drag
      data-test-kiln-search
      {{on 'click' this.show}}
    ><Icon @icon={{Search}} @size={{16}} /></Button>
    {{#if this.Panel}}
      <this.Panel @open={{this.open}} @onOpenChange={{this.setOpen}} />
    {{/if}}
  </template>
}
