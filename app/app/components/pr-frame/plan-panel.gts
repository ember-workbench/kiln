import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import { service } from '@ember/service'
import { Check, Circle } from 'lucide'
import { Icon, Skeleton, Tabs } from '@ember-joinery/ember'
import type { PrFrame } from '@kiln/pr'
import { unavailableNote } from '@kiln/host'
import { workItemsOf, type ItemLink, type PrLinks } from '@kiln/stacks'
import type HostService from 'kiln/services/host'
import type StackListService from 'kiln/services/stack-list'
import LinkOut from 'kiln/components/stack-list/link-out'
import LinksRows from 'kiln/components/stack-list/links-rows'
import { gapText } from 'kiln/components/stack-list/links-text'

/** One acceptance criterion of a requirement that the work item covers, with its test. */
interface Criterion {
  req: string
  text: string
  /** The file of its test, for example "driver.test.ts", or an empty text. */
  test: string
}

/** The card of one work item of the pull request (board PullRequest, "Plan of #144"). */
interface PlanCard {
  item: ItemLink
  /** "PRD Playwright driver · 5 points · after WI-2 (#142) · issue HAR-62". */
  about: string
  covers: { req: string; text: string }[]
  criteria: Criterion[]
  decisions: { id: string; text: string }[]
}

const AND = new Intl.ListFormat('en', { type: 'conjunction' })
const fileOf = (path: string) => path.split('/').at(-1) ?? path

/**
 * The right column of the PR frame (board PullRequest): the tabs Plan and Claude. Plan has a card
 * for each work item of the pull request: the work item with its PRD, points, blockers and issue,
 * the requirements that it covers, the acceptance criteria with their tests, and the decisions,
 * from links.json (FR-7) and the PRD page of the plan. A pull request with no work item shows its
 * links. Claude says where the Claude panel works (FR-1).
 */
export default class PlanPanel extends Component<{ Args: { frame: PrFrame } }> {
  @service('stack-list') declare stackList: StackListService
  @service declare host: HostService

  @tracked tab = 'plan'

  setTab = (tab: string | string[]): void => {
    if (typeof tab === 'string') this.tab = tab
  }

  get links(): PrLinks | null {
    return this.stackList.linksOf(this.args.frame.pr)
  }

  get gap(): string {
    const links = this.links
    return links?.gap ? gapText(links.gap, links, this.args.frame.pr.repo) : ''
  }

  /** The number of the pull request of a work item of the plan, from the list, or null. */
  prOf(key: string): number | null {
    for (const group of this.stackList.list?.groups ?? [])
      for (const member of group.members)
        if (this.stackList.linksOf(member.pr)?.items.some(item => item.key === key))
          return member.pr.number
    return null
  }

  get cards(): PlanCard[] {
    const { repo } = this.args.frame.pr
    const links = this.links
    const repoLinks = this.stackList.repoLinks.get(repo)
    const docs = repoLinks?.state === 'ok' ? repoLinks.docs : null
    return (links?.items ?? []).map(item => {
      const page = this.stackList.prdPageOf(repo, item.prd.key)?.cards
      const planned = docs ? workItemsOf(docs.links, item.prd.key) : []
      const work = planned.find(entry => entry.id === item.id)
      const after = (work?.blockers ?? []).map(id => {
        const number = this.prOf(`${item.prd.key}#${id}`)
        return number === null ? id : `${id} (#${number})`
      })
      const median = work?.estimate?.median
      const about = [
        `PRD ${item.prd.title}`,
        median === undefined ? '' : `${median} ${median === 1 ? 'point' : 'points'}`,
        after.length ? `after ${AND.format(after)}` : '',
        links?.issue ? `issue ${links.issue.id}` : '',
      ]
      return {
        item,
        about: about.filter(Boolean).join(' · '),
        covers: item.reqs.map(req => {
          const card = page?.reqs.get(req)
          return { req, text: card?.text || card?.title || '' }
        }),
        criteria: item.reqs.flatMap(req => {
          const card = page?.reqs.get(req)
          return (card?.criteria ?? []).map((text, i) => ({
            req,
            text,
            test: card?.tests[i] ? fileOf(card.tests[i]) : '',
          }))
        }),
        decisions: [
          ...(links?.adrs ?? []).map(adr => ({ id: adr.label, text: `${adr.title}.` })),
          ...item.decisions.map(id => {
            const card = page?.decisions.get(id)
            return { id, text: card ? `${card.title}.` : '' }
          }),
        ],
      }
    })
  }

  /** Where the Claude panel works. The desktop has its capability, and the panel comes with WI-7. */
  get claudeNote(): string {
    const caps = this.host.host?.capabilities()
    const note = caps ? unavailableNote('claude', caps) : null
    return note ? `${note}.` : 'The Claude panel comes with WI-7 of the Kiln plan.'
  }

  <template>
    <aside
      class='kiln-plan-panel'
      aria-label='The plan of the pull request'
      data-test-kiln-plan-panel
    >
      <Tabs @value={{this.tab}} @onValueChange={{this.setTab}} @name='plan-panel' as |t|>
        <t.List class='kiln-plan-tabs' aria-label='Plan and Claude'>
          <t.Trigger @value='plan' data-test-kiln-plan-tab>Plan</t.Trigger>
          <t.Trigger @value='claude' data-test-kiln-plan-tab>Claude</t.Trigger>
        </t.List>
        <t.Content @value='plan' class='kiln-plan-card'>
          {{#if this.links}}
            {{#if this.gap}}
              <p class='kiln-links-gap'>{{this.gap}}</p>
            {{/if}}
            {{#each this.cards key='item.key' as |card|}}
              <h2 class='kiln-plan-title' data-test-kiln-plan-title>Plan of #{{@frame.pr.number}}</h2>
              <section class='kiln-plan-section'>
                <h3 class='kiln-plan-subtitle'>Work item</h3>
                <p class='kiln-plan-work' data-test-kiln-plan-work-item>
                  <code>{{card.item.id}}</code>
                  <b>{{card.item.title}}</b></p>
                <p class='kiln-muted' data-test-kiln-plan-work-about>{{card.about}}</p>
              </section>
              {{#if card.covers.length}}
                <section class='kiln-plan-section'>
                  <h3 class='kiln-plan-subtitle'>Covers</h3>
                  <ul class='kiln-plan-list'>
                    {{#each card.covers as |cover|}}
                      <li data-test-kiln-plan-cover><code>{{cover.req}}</code> {{cover.text}}</li>
                    {{/each}}
                  </ul>
                </section>
              {{/if}}
              {{#if card.criteria.length}}
                <section class='kiln-plan-section'>
                  <h3 class='kiln-plan-subtitle'>Acceptance criteria</h3>
                  <ul class='kiln-plan-criteria'>
                    {{#each card.criteria as |criterion|}}
                      <li data-tested={{if criterion.test 'true' 'false'}}>
                        {{#if criterion.test}}
                          <Icon @icon={{Check}} @size={{14}} class='kiln-plan-mark' />
                        {{else}}
                          <Icon @icon={{Circle}} @size={{14}} class='kiln-plan-mark' />
                        {{/if}}
                        <span>
                          <span data-test-kiln-plan-criterion><b>{{criterion.req}}</b>
                            {{criterion.text}}</span>
                          <span class='kiln-plan-test' data-test-kiln-plan-criterion-test>{{if
                              criterion.test
                              criterion.test
                              'No test yet'
                            }}</span>
                        </span>
                      </li>
                    {{/each}}
                  </ul>
                </section>
              {{/if}}
              {{#if card.decisions.length}}
                <section class='kiln-plan-section'>
                  <h3 class='kiln-plan-subtitle'>Decisions</h3>
                  <ul class='kiln-plan-list'>
                    {{#each card.decisions as |decision|}}
                      <li data-test-kiln-plan-decision><code>{{decision.id}}</code>
                        {{decision.text}}</li>
                    {{/each}}
                  </ul>
                </section>
              {{/if}}
              {{#if card.item.url}}
                <LinkOut
                  @url={{card.item.url}}
                  @text='Open {{card.item.id}} in the PRD'
                  class='kiln-plan-open'
                />
              {{/if}}
            {{else}}
              <h2 class='kiln-plan-title' data-test-kiln-plan-title>Plan</h2>
              <LinksRows @links={{this.links}} />
            {{/each}}
          {{else}}
            <Skeleton class='kiln-plan-skeleton' />
            <p class='kiln-muted'>Kiln reads the links of the repo.</p>
          {{/if}}
        </t.Content>
        <t.Content @value='claude' class='kiln-plan-card'>
          <p class='kiln-muted' data-test-kiln-claude-note>{{this.claudeNote}}</p>
        </t.Content>
      </Tabs>
    </aside>
  </template>
}
