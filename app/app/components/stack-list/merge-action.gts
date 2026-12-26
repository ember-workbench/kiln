import type { TOC } from '@ember/component/template-only'
import { fn } from '@ember/helper'
import { on } from '@ember/modifier'
import { asButton, Button } from '@ember-joinery/ember'
import { CardState, cardStateOf, type Group, type Member } from '@kiln/stacks'
import LinkOut from './link-out.gts'
import type StackListService from 'kiln/services/stack-list'

/** The pull request at the base of a group, when it is ready to merge: only the base can merge. */
export function mergeableOf(group: Group | null): Member | null {
  const bottom = group?.members.at(-1)
  return bottom && cardStateOf(bottom) === CardState.ReadyToMerge ? bottom : null
}

/**
 * The button that merges the pull request at the base. Kiln plan WI-6 (the merge box) is not built,
 * so it opens the merge box of GitHub. Only the demo merges in its store (TP-9). The two look the
 * same. The toolbar of the stack page and the panel of the Stacks page have it.
 */
const MergeAction: TOC<{
  Args: {
    mergeable: Member
    /** True in the demo, which merges in its store. */
    merges: boolean
    busy: boolean
    merge: StackListService['merge']
  }
  Element: HTMLElement
}> = <template>
  {{#if @merges}}
    <Button
      disabled={{@busy}}
      data-test-kiln-stack-merge
      ...attributes
      {{on 'click' (fn @merge @mergeable.pr)}}
    >Merge #{{@mergeable.pr.number}}</Button>
  {{else}}
    <LinkOut
      @url={{@mergeable.pr.url}}
      @text='Merge #{{@mergeable.pr.number}}'
      data-test-kiln-stack-merge
      ...attributes
      {{asButton}}
    />
  {{/if}}
</template>

export default MergeAction
