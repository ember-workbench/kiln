import type { TOC } from '@ember/component/template-only'
import { on } from '@ember/modifier'
import { LinkTo } from '@ember/routing'
import { ChevronLeft, RefreshCw } from 'lucide'
import { asButton, Button, Icon } from '@ember-joinery/ember'
import LinkOut from 'kiln/components/stack-list/link-out'

/** The title row of a pull request on a phone (FR-24): the way back to its stack, and its place. */
export const BackLink: TOC<{
  Args: { stack: { text: string; models: [string, string, string] } | null; position: string }
}> = <template>
  {{#if @stack}}
    <LinkTo
      @route='stack'
      @models={{@stack.models}}
      class='kiln-pr-back'
      aria-label='Back to {{@stack.text}}'
      data-test-kiln-pr-back
    ><Icon @icon={{ChevronLeft}} @size={{20}} /><span>{{@stack.text}}</span></LinkTo>
  {{else}}
    <LinkTo
      @route='index'
      class='kiln-pr-back'
      aria-label='Back to Stacks'
      data-test-kiln-pr-back
    ><Icon @icon={{ChevronLeft}} @size={{20}} /><span>Stacks</span></LinkTo>
  {{/if}}
  {{#if @position}}
    <span class='kiln-pr-place' data-test-kiln-pr-frame-position>{{@position}}</span>
  {{/if}}
</template>

/** The bar at the bottom of a pull request on a phone (FR-24): the actions of the toolbar. */
export const BottomBar: TOC<{ Args: { url: string; onRefresh: () => void } }> = <template>
  <div class='kiln-pr-bottom'>
    <LinkOut
      @url={{@url}}
      @text='Open on GitHub'
      class='kiln-pr-bottom-main'
      data-test-kiln-pr-bottom-action
      {{asButton variant='outline'}}
    />
    <Button
      @variant='outline'
      @size='icon'
      class='kiln-pr-bottom-refresh'
      aria-label='Refresh'
      data-test-kiln-pr-bottom-action
      {{on 'click' @onRefresh}}
    ><Icon @icon={{RefreshCw}} @size={{18}} /></Button>
  </div>
</template>
