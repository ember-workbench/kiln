import Component from '@glimmer/component'
import { service } from '@ember/service'
import { on } from '@ember/modifier'
import { Button } from '@ember-joinery/ember'
import type { Group, Member } from '@kiln/stacks'
import type StackListService from 'kiln/services/stack-list'
import { chipsOf, type Chip } from './links-text.ts'

/** The Tree has a row of 52 px: the covers text is only on a card. */
const showCovers = (covers: string, inGrid?: boolean) => covers !== '' && !inGrid

const variantOf = (chip: Chip) => (chip.kind === 'gap' ? 'ghost' : 'outline')

/**
 * The link chips of a pull request (FR-7): its issue, its work items and their ADRs, or a gap
 * mark. Each chip opens the links dialog. In the Tree, the grid has the focus, so a chip is not
 * a tab stop: Enter on the row opens the dialog.
 */
export default class LinksChips extends Component<{
  Args: { member: Member; group: Group; inGrid?: boolean }
}> {
  @service('stack-list') declare stackList: StackListService

  get chips(): Chip[] {
    const links = this.stackList.linksOf(this.args.member.pr)
    return links ? chipsOf(links) : []
  }

  /**
   * "covers FR-3, FR-4": the functional requirements of the work items of the pull request, as
   * the cards of the design canvas show them. The plan panel lists the NFRs too.
   */
  get covers(): string {
    const reqs = (this.stackList.linksOf(this.args.member.pr)?.items ?? [])
      .flatMap(i => i.reqs)
      .filter(req => req.startsWith('FR-'))
    return reqs.length ? `covers ${[...new Set(reqs)].join(', ')}` : ''
  }

  open = (): void => {
    this.stackList.openLinks(this.args.member, this.args.group)
  }

  <template>
    {{#if this.chips.length}}
      <span class='kiln-links' data-test-kiln-links>
        {{#each this.chips key='label' as |chip|}}
          <Button
            @variant={{variantOf chip}}
            @size='xs'
            class='kiln-chip'
            data-kind={{chip.kind}}
            aria-label={{chip.label}}
            tabindex={{if @inGrid '-1'}}
            data-test-kiln-link-chip
            {{on 'click' this.open}}
          >{{chip.text}}</Button>
        {{/each}}
        {{#if (showCovers this.covers @inGrid)}}
          <span class='kiln-covers' data-test-kiln-covers>{{this.covers}}</span>
        {{/if}}
      </span>
    {{/if}}
  </template>
}
