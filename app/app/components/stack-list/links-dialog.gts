import type { TOC } from '@ember/component/template-only'
import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import { service } from '@ember/service'
import { on } from '@ember/modifier'
import { fn } from '@ember/helper'
import { Button, Dialog } from '@ember-joinery/ember'
import { Gap, GroupKind, linksMarkdown, type PrLinks, type PullRequest } from '@kiln/stacks'
import type ClipboardService from 'kiln/services/clipboard'
import type HostService from 'kiln/services/host'
import type StackListService from 'kiln/services/stack-list'
import LinksRows from './links-rows.gts'
import { gapText } from './links-text.ts'
import { positionOf } from './text.ts'

const isNoIssue = (links: PrLinks) => links.gap === Gap.NoIssue

/** Opens the first work item, or copies its link when this build does not open it. */
const FirstItemAction: TOC<{
  Args: {
    item: PrLinks['items'][number]
    opens: boolean
    copy: (name: string, url: string) => Promise<void>
  }
}> = <template>
  {{#if @opens}}
    <Button @as='a' href={{@item.url}} target='_blank' rel='noopener noreferrer'>Open
      {{@item.id}}</Button>
  {{else if @item.url}}
    <Button {{on 'click' (fn @copy @item.id @item.url)}}>Copy the link of
      {{@item.id}}</Button>
  {{/if}}
</template>

/**
 * The links dialog of a pull request (FR-7): the issue and where Kiln found it, the work items
 * and their PRD, the requirements and decisions, the ADRs and the project; or why it has a gap
 * mark. Open WI-n opens the published plan until the Documents tab (WI-5). The desktop app opens
 * only links to github.com (NFR-1), so there it copies the link of the work item.
 */
export default class LinksDialog extends Component {
  @service('stack-list') declare stackList: StackListService
  @service declare host: HostService
  @service declare clipboard: ClipboardService

  /** What the last action did. A live region reads it. */
  @tracked status = ''

  get isOpen(): boolean {
    return this.stackList.linksOpen !== null
  }

  get pr(): PullRequest | null {
    return this.stackList.linksOpen?.member.pr ?? null
  }

  get links(): PrLinks | null {
    return this.pr ? this.stackList.linksOf(this.pr) : null
  }

  /** The repo and the place of the pull request, for example "… · Stack #12, 2/4". */
  get hint(): string {
    const open = this.stackList.linksOpen
    if (!open) return ''
    const { member, group } = open
    if (group.kind === GroupKind.Single) return group.repo
    return `${group.repo} · ${group.label}, ${positionOf(member, group)}`
  }

  get gap(): string {
    const links = this.links
    return links?.gap && this.pr ? gapText(links.gap, links, this.pr.repo) : ''
  }

  get firstItem(): PrLinks['items'][number] | null {
    return this.links?.items[0] ?? null
  }

  get opensFirstItem(): boolean {
    return this.host.opensUrl(this.firstItem?.url ?? null)
  }

  setOpen = (open: boolean): void => {
    if (open) return
    this.status = ''
    this.stackList.closeLinks()
  }

  copyMarkdown = async (): Promise<void> => {
    if (!this.pr || !this.links) return
    await this.clipboard.write(linksMarkdown(this.pr, this.links))
    this.status = 'Copied the links as Markdown.'
  }

  copyLink = async (name: string, url: string): Promise<void> => {
    await this.clipboard.write(url)
    this.status = `Copied the link of ${name}.`
  }

  <template>
    <Dialog @name='links' @open={{this.isOpen}} @onOpenChange={{this.setOpen}} as |d|>
      <d.Content class='kiln-links-dialog' data-test-kiln-links-dialog>
        {{#if this.pr}}
          <d.Header>
            <d.Title>#{{this.pr.number}} {{this.pr.title}}</d.Title>
            <d.Description data-test-kiln-links-hint>{{this.hint}}</d.Description>
          </d.Header>
          {{#if this.gap}}
            <p class='kiln-links-gap' data-test-kiln-links-gap>{{this.gap}}</p>
          {{/if}}
          {{#if this.links}}
            <LinksRows @links={{this.links}} />
          {{/if}}
          <p role='status' class='kiln-muted kiln-links-status'>{{this.status}}</p>
          <d.Footer @showCloseButton={{true}}>
            {{#if this.links}}
              <Button @variant='outline' {{on 'click' this.copyMarkdown}}>Copy as Markdown</Button>
              {{#if (isNoIssue this.links)}}
                <Button
                  @as='a'
                  @variant='outline'
                  href={{this.pr.url}}
                  target='_blank'
                  rel='noopener noreferrer'
                >Edit on GitHub</Button>
              {{/if}}
            {{/if}}
            {{#if this.firstItem}}
              <FirstItemAction
                @item={{this.firstItem}}
                @opens={{this.opensFirstItem}}
                @copy={{this.copyLink}}
              />
            {{/if}}
          </d.Footer>
        {{/if}}
      </d.Content>
    </Dialog>
  </template>
}
