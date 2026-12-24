import ShellToolbar from 'kiln/components/shell/toolbar'
import Component from '@glimmer/component'
import { fn } from '@ember/helper'
import { on } from '@ember/modifier'
import type RouterService from '@ember/routing/router-service'
import { service } from '@ember/service'
import { LinkTo } from '@ember/routing'
import { asButton, Breadcrumb, Collapsible, Icon } from '@ember-joinery/ember'
import { LatticeGrid } from '@ember-lattice/ember'
import { ChevronRight } from 'lucide'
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
import StoryStick from 'kiln/components/story-stick/index'
import type StickPlanController from 'kiln/controllers/stick-plan'
import { stackModels } from 'kiln/components/stack-list/group-head'
import LadderStrip, { barsOf } from 'kiln/components/stack-list/ladder-strip'
import { toneOf } from 'kiln/components/stack-list/card-head'
import LinkOut from 'kiln/components/stack-list/link-out'
import { prModels } from 'kiln/components/stack-list/text'
import type { PrdCard } from 'kiln/prd-page'
import type StackListService from 'kiln/services/stack-list'

/** One pull request of a requirement row: its number, its state chip and its health. */
interface ReqPr {
  key: string
  /** "#141", or an empty text when no pull request covers the requirement. */
  number: string
  word: string
  tone: string
  health: string
}

interface ReqRow {
  id: string
  title: string
  items: string
  prs: ReqPr[]
}

const reqId = (req: ReqRow) => req.id
const prsText = (req: ReqRow) => req.prs.map(pr => `${pr.number} ${pr.word}`.trim()).join(' ')
const healthText = (req: ReqRow) => req.prs.map(pr => pr.health).join(' ')

/** One row of "Polish ladders of the plan": a pull request of a work item and its ladder. */
interface LadderRow {
  key: string
  id: string
  title: string
  member: Member
  about: string
}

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

/** One decision of the plan: an ADR of its pull requests, or a decision of the PRD page. */
interface DecisionRow {
  id: string
  title: string
  /** What it covers and where it is, for example "Covers FR-3. In #144.". */
  note: string
}

const AND = new Intl.ListFormat('en', { type: 'conjunction' })

/** "In #141 and #142.", or an empty text with no pull request. */
const inPrs = (members: Member[]) => {
  const numbers = [...new Set(members.map(member => member.pr.number))].sort((a, b) => a - b)
  return numbers.length ? `In ${AND.format(numbers.map(n => `#${n}`))}.` : ''
}

interface PlanCard {
  id: string
  title: string
  reqs: string
  after: string
  /** The three estimates in words, for example "3 to 13 days, likely 5", or an empty text. */
  points: string
  members: Member[]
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

/** The sections of the list "On this page", by the id of their heading. */
const SECTIONS = [
  { id: 'kiln-plan-forecast', text: 'Forecast' },
  { id: 'kiln-stick-title', text: 'Story stick' },
  { id: 'kiln-plan-work', text: 'Work items' },
  { id: 'kiln-plan-reqs', text: 'Requirements' },
  { id: 'kiln-plan-ladders', text: 'Polish ladders' },
  { id: 'kiln-plan-decisions', text: 'Decisions' },
]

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

  sections = SECTIONS

  /** The address of this page: the app has its route in the hash, so a heading has no address. */
  get pageHref(): string {
    return `#${this.router.currentURL}`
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

  /** The state chip of a pull request of a work item card. */
  stateOf = (member: Member) => {
    const state = cardStateOf(member)
    return { word: state.word, tone: toneOf(state) }
  }

  /** The tone of the open chip of a ladder row: warn with open findings or a mark. */
  chipTone = (member: Member) => {
    const polish = member.signals.polish
    return polish.open > 0 || polish.mark ? 'warn' : 'ready'
  }

  /** The small bars of the ladder line of a card. */
  miniBars = (member: Member) => barsOf(member.signals.polish, 4, 16)

  /** The bars of a row of "Polish ladders of the plan". */
  rowBars = (member: Member) => barsOf(member.signals.polish, 8, 32)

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
            <nav class='kiln-plan-page-toc' aria-label='On this page'>
              <p class='kiln-stack-tile-name'>On this page</p>
              <ul>
                {{#each this.sections as |section|}}
                  <li><a
                      href={{this.pageHref}}
                      {{on 'click' (fn this.openSection section.id)}}
                      data-test-kiln-plan-page-section-link
                    >{{section.text}}</a></li>
                {{/each}}
              </ul>
            </nav>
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

              <section aria-labelledby='kiln-plan-work'>
                <div class='kiln-plan-page-head'>
                  <h2 id='kiln-plan-work' class='kiln-plan-page-h2'>Work items, in the order of the
                    stack</h2>
                  <p class='kiln-muted' data-test-kiln-plan-page-note>{{this.workNote}}</p>
                </div>
                <ul class='kiln-plan-page-items'>
                  {{#each this.cards key='id' as |card|}}
                    <li class='kiln-plan-page-item' data-test-kiln-plan-page-item>
                      <p class='kiln-plan-page-item-top kiln-muted'>
                        <code aria-hidden='true'>{{card.id}}</code>
                        <span>{{card.after}}</span>
                      </p>
                      <h3 class='kiln-stack-plan-item-title' data-test-kiln-plan-page-item-title>
                        <span class='kiln-sr-only'>{{card.id}}</span>
                        {{card.title}}
                      </h3>
                      {{#if card.points}}
                        <p data-test-kiln-plan-page-item-points>{{card.points}}</p>
                      {{/if}}
                      <p class='kiln-muted'>{{card.reqs}}</p>
                      {{#each card.members key='pr.id' as |member|}}
                        {{! One line for each pull request, as the board draws it. The line opens the full ladder. }}
                        <div class='kiln-plan-page-pr'>
                          <p class='kiln-plan-page-pr-line' data-test-kiln-plan-page-pr-line>
                            <LinkTo
                              @route='pr'
                              @models={{prModels member.pr}}
                              class='kiln-pr-title'
                              aria-label='#{{member.pr.number}} {{member.pr.title}}'
                              data-test-kiln-pr-title
                            ><span data-test-kiln-pr-number>#{{member.pr.number}}</span></LinkTo>
                            {{#let (this.stateOf member) as |state|}}
                              <span
                                class='kiln-stack-state'
                                data-state={{state.tone}}
                              >{{state.word}}</span>
                            {{/let}}
                          </p>
                          {{#if member.signals.polish.rounds}}
                            <Collapsible class='kiln-plan-page-ladder' as |c|>
                              <c.Trigger
                                class='kiln-plan-page-ladder-line'
                                data-test-kiln-plan-page-ladder-line
                              >
                                <span class='kiln-plan-page-minibars' aria-hidden='true'>
                                  {{#each (this.miniBars member) as |bar|}}
                                    <span
                                      data-last={{if bar.last 'true'}}
                                      style={{bar.style}}
                                    ></span>
                                  {{/each}}
                                </span>
                                <span
                                  data-test-kiln-plan-page-ladder-text
                                >{{member.signals.polish.lineText}}</span>
                                <span class='kiln-sr-only'>: the polish ladder of #{{member.pr.number}}</span>
                                <Icon @icon={{ChevronRight}} @size={{14}} class='kiln-chevron' />
                              </c.Trigger>
                              <c.Content><LadderStrip @member={{member}} /></c.Content>
                            </Collapsible>
                          {{else}}
                            <p class='kiln-muted kiln-plan-page-ladder-none'><span
                                data-test-kiln-plan-page-ladder-text
                              >{{member.signals.polish.lineText}}</span></p>
                          {{/if}}
                        </div>
                      {{else}}
                        <p data-test-kiln-plan-page-no-pr><span
                            class='kiln-stack-state'
                            data-state='none'
                          >No pull request</span></p>
                      {{/each}}
                    </li>
                  {{/each}}
                </ul>
              </section>

              <section aria-labelledby='kiln-plan-reqs'>
                <div class='kiln-plan-page-head'>
                  <h2 id='kiln-plan-reqs' class='kiln-plan-page-h2'>Requirements and where they
                    stand</h2>
                  {{#if this.reqNote}}
                    <p class='kiln-muted' data-test-kiln-plan-page-note>{{this.reqNote}}</p>
                  {{/if}}
                </div>
                {{#if this.prd.message}}
                  <p
                    class='kiln-muted'
                    data-test-kiln-plan-page-prd-message
                  >{{this.prd.message}}</p>
                {{/if}}
                {{#if this.requirements.length}}
                  <div class='kiln-plan-page-table'>
                    <LatticeGrid
                      @data={{this.requirements}}
                      @getRowId={{reqId}}
                      @label='Requirements'
                      @rowHeight='auto'
                      as |g|
                    >
                      <g.Column @id='id' @label='ID' @size={{80}} />
                      <g.Column @id='title' @label='Requirement' @size={{280}} @flex={{1}} />
                      <g.Column @id='items' @label='Work item' @size={{100}}>
                        <:cell as |c|><code>{{c.data.items}}</code></:cell>
                      </g.Column>
                      <g.Column @id='prs' @label='Pull request' @size={{160}} @value={{prsText}}>
                        <:cell as |c|><div class='kiln-plan-page-req-list'>
                            {{#each c.data.prs key='key' as |pr|}}
                              <span class='kiln-plan-page-req-pr'>
                                {{#if pr.number}}<code>{{pr.number}}</code>{{/if}}
                                <span
                                  class='kiln-stack-state'
                                  data-state={{pr.tone}}
                                >{{pr.word}}</span>
                              </span>
                            {{/each}}
                          </div></:cell>
                      </g.Column>
                      <g.Column @id='health' @label='Health' @size={{180}} @value={{healthText}}>
                        <:cell as |c|><div class='kiln-plan-page-req-list'>
                            {{#each c.data.prs key='key' as |pr|}}
                              <span class='kiln-plan-page-req-health'>{{pr.health}}</span>
                            {{/each}}
                          </div></:cell>
                      </g.Column>
                    </LatticeGrid>
                  </div>
                {{/if}}
              </section>

              <section aria-labelledby='kiln-plan-ladders'>
                <div class='kiln-plan-page-head'>
                  <h2 id='kiln-plan-ladders' class='kiln-plan-page-h2'>Polish ladders of the plan</h2>
                  <p class='kiln-muted' data-test-kiln-plan-page-note>One rung for each round. Each
                    report is a page of the knowledge base.</p>
                </div>
                {{! A list of rows: no Joinery or Lattice part draws a row of rungs. }}
                <ul class='kiln-plan-page-ladders'>
                  {{#each this.ladderRows key='key' as |row|}}
                    <li class='kiln-plan-page-ladder-row' data-test-kiln-plan-page-polish-row>
                      <div class='kiln-plan-page-ladder-name'>
                        <p data-test-kiln-plan-page-polish-name><code>{{row.id}}</code>
                          <b>{{row.title}}</b></p>
                        <p
                          class='kiln-muted'
                          data-test-kiln-plan-page-polish-about
                        >{{row.about}}</p>
                      </div>
                      {{#if row.member.signals.polish.rounds}}
                        <ol
                          class='kiln-ladder-rungs kiln-plan-page-ladder-rungs'
                          aria-label='Rounds of #{{row.member.pr.number}}'
                        >
                          {{#each (this.rowBars row.member) as |bar|}}
                            <li class='kiln-rung' data-last={{if bar.last 'true'}}>
                              <b class='kiln-rung-health'>{{bar.health}}</b>
                              <span
                                class='kiln-rung-bar'
                                style={{bar.style}}
                                aria-hidden='true'
                              ></span>
                              <span class='kiln-rung-label'>{{bar.round}}</span>
                            </li>
                          {{/each}}
                        </ol>
                        <p class='kiln-plan-page-ladder-end' data-test-kiln-plan-page-polish-health>
                          <span>{{row.member.signals.polish.healthText}}
                            {{row.member.signals.polish.deltaText}}</span>
                          <span
                            class='kiln-stack-state'
                            data-state={{this.chipTone row.member}}
                          >{{row.member.signals.polish.openChip}}</span>
                        </p>
                      {{else}}
                        <p class='kiln-plan-page-ladder-end' data-test-kiln-plan-page-polish-health>
                          <span>Not polished yet</span>
                          <span class='kiln-stack-state' data-state='draft'>No rounds</span>
                        </p>
                      {{/if}}
                    </li>
                  {{/each}}
                </ul>
              </section>

              <section aria-labelledby='kiln-plan-decisions'>
                <h2 id='kiln-plan-decisions' class='kiln-plan-page-h2'>Decisions</h2>
                <ul class='kiln-plan-page-items'>
                  {{#each this.decisions key='id' as |decision|}}
                    <li class='kiln-plan-page-item' data-test-kiln-plan-page-decision>
                      <p><code class='kiln-plan-page-decision-id'>{{decision.id}}</code></p>
                      <h3 class='kiln-stack-plan-item-title'>{{decision.title}}</h3>
                      {{#if decision.note}}
                        <p class='kiln-muted'>{{decision.note}}</p>
                      {{/if}}
                    </li>
                  {{/each}}
                </ul>
              </section>
            </div>
          </div>
        {{/if}}
      </article>
    </div>
  </template>
}
