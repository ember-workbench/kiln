import ShellToolbar from 'kiln/components/shell/toolbar'
import Component from '@glimmer/component'
import type RouterService from '@ember/routing/router-service'
import { service } from '@ember/service'
import { LinkTo } from '@ember/routing'
import { asButton, Breadcrumb } from '@ember-joinery/ember'
import {
  cardStateOf,
  pageUrl,
  workItemsOf,
  type Group,
  type Member,
  type PlanWorkItem,
  type RepoDocs,
} from '@kiln/stacks'
import PlanForecast from 'kiln/components/plan-page/forecast'
import {
  Decisions,
  Ladders,
  Requirements,
  TableOfContents,
  WorkItems,
  type DecisionRow,
  type LadderRow,
  type PlanCard,
  type ReqPr,
  type ReqRow,
} from 'kiln/components/plan-page/sections'
import StoryStick from 'kiln/components/story-stick/index'
import type StickPlanController from 'kiln/controllers/stick-plan'
import { stackModels } from 'kiln/components/stack-list/group-head'
import { toneOf } from 'kiln/components/stack-list/card-head'
import LinkOut from 'kiln/components/stack-list/link-out'
import type { PrdCard } from 'kiln/prd-page'
import type StackListService from 'kiln/services/stack-list'

/** The row of a requirement that no pull request covers yet. */
const NO_PR: ReqPr = {
  key: 'none',
  number: '',
  word: 'No pull request',
  tone: 'none',
  health: 'No branch',
}

const reqPrOf = (member: Member): ReqPr => {
  const state = cardStateOf(member)
  return {
    key: member.pr.id,
    number: `#${member.pr.number}`,
    word: state.word,
    tone: toneOf(state),
    health: member.signals.polish.healthNote,
  }
}

const AND = new Intl.ListFormat('en', { type: 'conjunction' })

/** "In #141 and #142.", or an empty text with no pull request. */
const inPrs = (members: Member[]) => {
  const numbers = [...new Set(members.map(member => member.pr.number))].sort((a, b) => a - b)
  return numbers.length ? `In ${AND.format(numbers.map(n => `#${n}`))}.` : ''
}

/** The choices of the story stick of the page: the controller of the route keeps them in the URL. */
export type StickChoices = Pick<
  StickPlanController,
  'placeMode' | 'laneCount' | 'shown' | 'item' | 'setMode' | 'setLanes' | 'setView' | 'select'
>

const pointsOf = (item: PlanWorkItem): string => {
  const estimate = item.estimate
  if (!estimate) return ''
  const { min, median, max } = estimate
  return min != null && max != null ? `${min} to ${max} days, likely ${median}` : `${median} days`
}

/**
 * The Plan page (FR-19 of the ladders and insights PRD): one plan of the knowledge base of a repo,
 * with each work item, its pull requests and their polish ladders. The requirements table and the
 * decisions come from the PRD page at the head of the default branch (DEC-12). The ladders are the polish
 * signals of the list (FR-14), so the page makes no query of its own.
 * shortcut: only the pull requests of the Created list show; read the pull requests of the plan
 * by their issues when the owner wants the pull requests of other authors.
 */
export default class PlanPage extends Component<{
  Args: { repo: string; planKey: string; stick: StickChoices }
}> {
  @service('stack-list') declare stackList: StackListService
  @service declare router: RouterService

  get docs(): RepoDocs | null {
    const links = this.stackList.repoLinks.get(this.args.repo)
    return links?.state === 'ok' ? links.docs : null
  }

  get title(): string {
    return this.docs?.links.pages[this.args.planKey]?.title ?? this.args.planKey
  }

  get prdUrl(): string | null {
    return this.docs ? pageUrl(this.docs, this.args.planKey) : null
  }

  /** The groups of the list in the repo of the plan. */
  get groups(): Group[] {
    return (this.stackList.list?.groups ?? []).filter(group => group.repo === this.args.repo)
  }

  /** The pull requests of the list that link one work item, by `prd/<folder>#WI-n`. */
  get membersByItem(): Map<string, Member[]> {
    const byItem = new Map<string, Member[]>()
    for (const group of this.groups)
      for (const member of group.members)
        for (const item of this.stackList.linksOf(member.pr)?.items ?? [])
          byItem.set(item.key, [...(byItem.get(item.key) ?? []), member])
    return byItem
  }

  get cards(): PlanCard[] {
    const docs = this.docs
    if (!docs) return []
    const byItem = this.membersByItem
    return workItemsOf(docs.links, this.args.planKey).map(item => {
      const key = `${this.args.planKey}#${item.id}`
      return {
        id: item.id,
        title: item.title,
        reqs: (docs.links.items[key]?.reqs ?? []).join(' · '),
        after: item.blockers.length ? `after ${item.blockers.join(', ')}` : 'No blocker',
        points: pointsOf(item),
        members: byItem.get(key) ?? [],
      }
    })
  }

  get items(): PlanWorkItem[] {
    return this.docs ? workItemsOf(this.docs.links, this.args.planKey) : []
  }

  /** The folder of the plan: the story stick takes the key without `prd/`. */
  get folder(): string {
    return this.args.planKey.replace(/^prd\//, '')
  }

  get links() {
    return this.stackList.repoLinks.get(this.args.repo)
  }

  /** The address of this page: the app has its route in the hash, so a heading has no address. */
  get pageHref(): string {
    const query = this.router.currentURL?.split('#')[0]?.split('?')[1]
    const path = this.router.urlFor('plan', ...this.args.repo.split('/'), this.args.planKey)
    return query ? `${path}?${query}` : path
  }

  /** Goes to a heading of the page, and moves the focus to it, as a link to an ID does. */
  openSection = (id: string, event: Event): void => {
    event.preventDefault()
    const heading = document.getElementById(id)
    if (!heading) return
    heading.tabIndex = -1
    heading.focus()
    heading.scrollIntoView()
  }

  /** The counts of the PRD and its epic, for example "9 FRs · 3 NFRs · 5 work items · epic HAR-58". */
  get meta(): string {
    const reqs = [...(this.prd?.cards?.reqs.keys() ?? [])]
    const count = (prefix: string) => reqs.filter(id => id.startsWith(prefix)).length
    const epic = this.docs?.links.pages[this.args.planKey]?.tracker?.url ?? ''
    const key = /[A-Z][A-Z0-9]*-\d+/.exec(epic)?.[0]
    return [
      reqs.length ? `${count('FR-')} FRs` : '',
      reqs.length ? `${count('NFR-')} NFRs` : '',
      `${this.cards.length} work items`,
      key ? `epic ${key}` : '',
    ]
      .filter(Boolean)
      .join(' · ')
  }

  get prd() {
    return this.stackList.prdPageOf(this.args.repo, this.args.planKey)
  }

  /** The status, the owner and the last update of the PRD page, or null with no page. */
  get prdMeta() {
    const meta = this.prd?.cards?.meta
    if (!meta) return null
    const byline = [meta.owner, meta.updated ? `updated ${meta.updated}` : ''].filter(Boolean)
    return { status: meta.status, byline: byline.join(' · ') }
  }

  /** The paragraph under the title (board Plan): what the page shows, and its stack. */
  get intro(): string {
    const what =
      'when what is left lands, how the work items line up, and the pull request and polish ladder of each work item.'
    const number = this.stack?.models[2]
    return number ? `The plan of Stack #${number}: ${what}` : `The plan: ${what}`
  }

  /** Each requirement of the PRD page, with the work items that cover it and their pull requests. */
  get requirements(): ReqRow[] {
    const cards = this.prd?.cards
    if (!cards) return []
    const byItem = this.membersByItem
    const work = [...cards.work.values()]
    return [...cards.reqs.values()].map(req => {
      const items = work.filter(item => item.reqs.includes(req.id)).map(item => item.id)
      const members = items.flatMap(id => byItem.get(`${this.args.planKey}#${id}`) ?? [])
      const unique = [...new Map(members.map(member => [member.pr.id, member])).values()]
      return {
        id: req.id,
        // The statement of the requirement, as the board shows it; the heading when it has none.
        title: req.text || req.title,
        items: items.join(' '),
        prs: unique.length ? unique.map(reqPrOf) : [NO_PR],
      }
    })
  }

  /** A row for each pull request of the plan, in the order of the work items (board Plan). */
  get ladderRows(): LadderRow[] {
    return this.cards.flatMap(card =>
      card.members.map(member => ({
        key: member.pr.id,
        id: card.id,
        title: card.title,
        member,
        about: [
          `#${member.pr.number}`,
          ...(member.signals.polish.level ? [`level ${member.signals.polish.level}`] : []),
          member.signals.polish.rounds
            ? member.signals.polish.statusText
            : cardStateOf(member).word,
        ].join(' · '),
      })),
    )
  }

  /** The ADRs that the pull requests of the plan link, then the decisions of the PRD page (board Plan). */
  get decisions(): DecisionRow[] {
    const members = [...this.membersByItem.values()].flat()
    const adrs = new Map<string, { title: string; members: Member[] }>()
    for (const member of members)
      for (const adr of this.stackList.linksOf(member.pr)?.adrs ?? []) {
        const entry = adrs.get(adr.label) ?? { title: adr.title, members: [] }
        entry.members.push(member)
        adrs.set(adr.label, entry)
      }
    const decided = (card: PrdCard) =>
      members.filter(member =>
        (this.stackList.linksOf(member.pr)?.items ?? []).some(
          item => item.prd.key === this.args.planKey && item.decisions.includes(card.id),
        ),
      )
    return [
      ...[...adrs].map(([id, adr]) => ({ id, title: adr.title, note: inPrs(adr.members) })),
      ...[...(this.prd?.cards?.decisions.values() ?? [])].map(card => ({
        id: card.id,
        title: card.title,
        note: [card.reqs.length ? `Covers ${card.reqs.join(', ')}.` : '', inPrs(decided(card))]
          .filter(Boolean)
          .join(' '),
      })),
    ]
  }

  /** "Each one is one pull request. 4 of 5 have one." */
  get workNote(): string {
    const withPr = this.cards.filter(card => card.members.length > 0).length
    return `Each one is one pull request. ${withPr} of ${this.cards.length} have one.`
  }

  /** "7 of 9 FRs and 3 of 3 NFRs have a pull request." */
  get reqNote(): string {
    const rows = this.requirements
    const of = (prefix: string) => {
      const all = rows.filter(row => row.id.startsWith(prefix))
      const covered = all.filter(row => row.prs.some(pr => pr.number !== '')).length
      return all.length ? `${covered} of ${all.length} ${prefix.slice(0, -1)}s` : ''
    }
    const parts = [of('FR-'), of('NFR-')].filter(Boolean)
    return parts.length ? `${parts.join(' and ')} have a pull request.` : ''
  }

  /** The route models of the first GitHub stack with a pull request of the plan, or null. */
  get stack(): { label: string; models: [string, string, string] } | null {
    const prs = new Set([...this.membersByItem.values()].flat().map(member => member.pr.id))
    for (const group of this.groups) {
      const models = stackModels(group)
      if (models && group.members.some(member => prs.has(member.pr.id)))
        return { label: `Open Stack #${models[2]}`, models }
    }
    return null
  }

  /** Why the page shows no work item, or null. */
  get message(): string | null {
    const links = this.stackList.repoLinks.get(this.args.repo)
    if (links === undefined) return `Kiln cannot read the knowledge base of ${this.args.repo}.`
    if (links.state === 'error') return links.message
    if (links.state === 'none') return `${this.args.repo} has no knowledge base.`
    if (this.cards.length === 0)
      return `The knowledge base of ${this.args.repo} has no plan ${this.args.planKey}.`
    return null
  }

  <template>
    <div class='kiln-page' data-test-kiln-plan-page>
      <ShellToolbar><Breadcrumb class='kiln-crumbs' as |b|>
          <b.List>
            <b.Item data-test-kiln-plan-page-crumb>
              <LinkTo @route='plans' {{b.link}}>Plans</LinkTo>
            </b.Item>
            <b.Separator>/</b.Separator>
            <b.Item data-test-kiln-plan-page-crumb>{{@repo}}</b.Item>
            <b.Separator>/</b.Separator>
            <b.Item data-test-kiln-plan-page-crumb><b.Page>{{this.title}}</b.Page></b.Item>
          </b.List>
        </Breadcrumb></ShellToolbar>
      <article class='kiln-plan-page'>
        <p class='kiln-plan-page-overline' data-test-kiln-plan-page-overline>
          <span class='kiln-stack-overline-words'>Product requirements</span>
          {{#if this.prdMeta.status}}
            <span class='kiln-stack-state' data-state='ready'>{{this.prdMeta.status}}</span>
          {{/if}}
          {{#if this.prdMeta.byline}}<span class='kiln-muted'>{{this.prdMeta.byline}}</span>{{/if}}
        </p>
        <h1 class='kiln-stack-title' data-test-kiln-plan-page-title>{{this.title}}</h1>
        <p class='kiln-plan-page-intro' data-test-kiln-plan-page-intro>{{this.intro}}</p>
        <div class='kiln-plan-page-actions'>
          {{#if this.stack}}
            <LinkTo
              @route='stack'
              @models={{this.stack.models}}
              data-test-kiln-plan-page-stack
              {{asButton}}
            >
              {{this.stack.label}}
            </LinkTo>
          {{/if}}
          {{#if this.prdUrl}}
            <LinkOut
              @url={{this.prdUrl}}
              @text='Read the full PRD'
              {{asButton variant='outline'}}
            />
          {{/if}}
          {{#unless this.message}}
            <span class='kiln-muted' data-test-kiln-plan-page-meta>{{this.meta}}</span>
          {{/unless}}
        </div>
        {{#if this.message}}
          <p class='kiln-muted' data-test-kiln-plan-page-message>{{this.message}}</p>
        {{else}}
          <div class='kiln-plan-page-body'>
            {{! A list of anchor links: no Joinery part is a table of contents of one page. }}
            <TableOfContents @href={{this.pageHref}} @onOpen={{this.openSection}} />
            <div class='kiln-plan-page-main'>
              <section aria-labelledby='kiln-plan-forecast'>
                <div class='kiln-plan-page-head'>
                  <h2 id='kiln-plan-forecast' class='kiln-plan-page-h2'>Forecast</h2>
                  <p class='kiln-muted' data-test-kiln-plan-page-note>Lengths of time, not dates.</p>
                </div>
                <PlanForecast @items={{this.items}} />
              </section>

              <StoryStick
                @repo={{@repo}}
                @plan={{this.folder}}
                @links={{this.links}}
                @mode={{@stick.placeMode}}
                @lanes={{@stick.laneCount}}
                @view={{@stick.shown}}
                @selected={{@stick.item}}
                @onModeChange={{@stick.setMode}}
                @onLanesChange={{@stick.setLanes}}
                @onViewChange={{@stick.setView}}
                @onSelect={{@stick.select}}
                @inPage={{true}}
              />

              <WorkItems @cards={{this.cards}} @note={{this.workNote}} />

              <Requirements
                @rows={{this.requirements}}
                @note={{this.reqNote}}
                @message={{this.prd.message}}
              />

              <Ladders @rows={{this.ladderRows}} />

              <Decisions @decisions={{this.decisions}} />
            </div>
          </div>
        {{/if}}
      </article>
    </div>
  </template>
}
