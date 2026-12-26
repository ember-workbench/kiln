import type { TOC } from '@ember/component/template-only'
import { sourceText, type PrLinks } from '@kiln/stacks'
import LinkOut from './link-out.gts'
import { projectText, trackerWord } from './links-text.ts'

const unique = (values: string[]) => [...new Set(values)]
const reqsOf = (links: PrLinks) => unique(links.items.flatMap(item => item.reqs)).join(', ')
const decisionsOf = (links: PrLinks) =>
  unique(links.items.flatMap(item => item.decisions)).join(', ')
const hasRows = (links: PrLinks) => links.issue !== null || links.items.length > 0
const itemText = (item: { id: string; title: string }) => `${item.id} ${item.title}`
const adrText = (adr: { label: string; title: string }) => `${adr.label} ${adr.title}`

/** The work items with their PRD, and what they cover. */
const ItemRows: TOC<{ Args: { links: PrLinks } }> = <template>
  {{#each @links.items as |item|}}
    <dt data-test-kiln-links-term>Work item</dt>
    <dd data-test-kiln-links-value>
      <LinkOut @url={{item.url}} @text={{itemText item}} />
      <small>in the PRD
        <LinkOut @url={{item.prd.url}} @text={{item.prd.title}} /></small>
    </dd>
  {{/each}}
  {{#if @links.items.length}}
    <dt data-test-kiln-links-term>Covers</dt>
    <dd data-test-kiln-links-value>{{reqsOf @links}}</dd>
    {{#if (decisionsOf @links)}}
      <dt data-test-kiln-links-term>Decisions</dt>
      <dd data-test-kiln-links-value>{{decisionsOf @links}}</dd>
    {{/if}}
  {{/if}}
</template>

/**
 * The rows of the links of a pull request (FR-7): the issue and where Kiln found it, the work
 * items and their PRD, the requirements and decisions, the ADRs and the project. The links
 * dialog and the plan panel of the PR frame show them.
 */
const LinksRows: TOC<{ Args: { links: PrLinks } }> = <template>
  {{#if (hasRows @links)}}
    <dl class='kiln-links-dl'>
      {{#if @links.issue}}
        <dt data-test-kiln-links-term>Issue</dt>
        <dd data-test-kiln-links-value>
          <LinkOut @url={{@links.issue.url}} @text={{@links.issue.id}} />
          <small>{{sourceText @links.issue}}</small>
        </dd>
      {{/if}}
      <ItemRows @links={{@links}} />
      {{#if @links.adrs.length}}
        <dt data-test-kiln-links-term>ADRs</dt>
        <dd data-test-kiln-links-value>
          {{#each @links.adrs as |adr|}}
            <LinkOut @url={{adr.url}} @text={{adrText adr}} />
          {{/each}}
        </dd>
      {{/if}}
      {{#if @links.project}}
        <dt data-test-kiln-links-term>{{trackerWord @links.project}}</dt>
        <dd data-test-kiln-links-value>
          <LinkOut @url={{@links.project.url}} @text={{projectText @links.project}} />
        </dd>
      {{/if}}
    </dl>
  {{/if}}
</template>

export default LinksRows
