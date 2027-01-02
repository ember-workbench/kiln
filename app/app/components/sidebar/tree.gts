import type { TOC } from '@ember/component/template-only'
import Component from '@glimmer/component'
import { service } from '@ember/service'
import { LinkTo } from '@ember/routing'
import { Check, Circle, RefreshCw, X, type IconNode } from 'lucide'
import { Icon } from '@ember-joinery/ember'
import type RouterService from '@ember/routing/router-service'
import {
  ChecksSignal,
  GroupKind,
  RestackSignal,
  isGreen,
  type Group,
  type Member,
} from '@kiln/stacks'
import { stackModels } from 'kiln/components/stack-list/group-head'
import { prModels } from 'kiln/components/stack-list/text'
import type StackListService from 'kiln/services/stack-list'

/** The one signal of a pull request in the sidebar: the worst first. */
interface Signal {
  icon: IconNode
  label: string
  kind: string
}

const FAIL: Signal = { icon: X, label: 'Checks fail', kind: 'fail' }
const RESTACK: Signal = { icon: RefreshCw, label: 'Needs restack', kind: 'restack' }
const RUN: Signal = { icon: Circle, label: 'Checks run', kind: 'run' }
const PASS: Signal = { icon: Check, label: 'Checks pass', kind: 'pass' }

export function signalOf({ signals }: Member): Signal | null {
  if (signals.checks === ChecksSignal.Fail) return FAIL
  if (signals.restack === RestackSignal.Needed) return RESTACK
  if (signals.checks === ChecksSignal.Running) return RUN
  if (signals.checks === ChecksSignal.Pass) return PASS
  return null
}

interface Row {
  member: Member
  signal: Signal | null
  models: (string | number)[]
  current: 'page' | 'false'
}

interface StackLine {
  key: string
  /** "joegaudet/ember-lattice Stack #12": the repo and the label of the stack, for a test. */
  id: string
  /** The name of the plan, or "Stack #12" with no plan. */
  name: string
  /** "ember-lattice #12": the repo and the number. */
  place: string
  failing: string
  ready: string
  route: 'stack' | 'pr'
  models: (string | number)[]
  /** `page` on the stack page, `true` on the page of one of its pull requests, else `false`. */
  current: 'page' | 'true' | 'false'
  /** The pull requests, top first, on the page of one of them. Else no row. */
  rows: Row[]
}

const count = (members: Member[], word: string) =>
  members.length ? `${members.length} ${word}` : ''
const repoName = (repo: string) => repo.split('/').at(-1) ?? repo
const shownOnPr = /^(pr|polish-report)$/
/** The repo and the number in the URL of the page of a pull request or of a stack. */
const IDS = /\/(?:pr|stack)\/([^/]+\/[^/]+)\/(\d+)(?=[/?#]|$)/

const PrLink: TOC<{ Args: { row: Row } }> = <template>
  <LinkTo
    @route='pr'
    @models={{@row.models}}
    class='kiln-side-pr'
    aria-current={{@row.current}}
    title={{@row.member.pr.title}}
    data-signal={{@row.signal.label}}
    data-test-kiln-tree-line
    data-test-kiln-tree-pr
  >
    <span class='kiln-side-pr-title'><span
        class='kiln-side-pr-number'
      >#{{@row.member.pr.number}}</span>
      {{@row.member.pr.title}}</span>
    {{#if @row.signal}}
      <Icon
        @icon={{@row.signal.icon}}
        @size={{14}}
        @strokeWidth={{1.75}}
        @label={{@row.signal.label}}
        class='kiln-side-signal'
        data-kind={{@row.signal.kind}}
      />
    {{/if}}
  </LinkTo>
</template>

const StackLink: TOC<{ Args: { stack: StackLine } }> = <template>
  <LinkTo
    @route={{@stack.route}}
    @models={{@stack.models}}
    class='kiln-side-stack'
    aria-current={{@stack.current}}
    data-test-kiln-tree-stack={{@stack.id}}
    data-test-kiln-tree-line
  >
    <span class='kiln-side-stack-name'>{{@stack.name}}</span>
    <span class='kiln-side-stack-meta'>{{@stack.place}}{{#if @stack.failing}},
        <span class='kiln-side-stack-failing'>{{@stack.failing}}</span>{{/if}}{{#if @stack.ready}},
        {{@stack.ready}}{{/if}}</span>
  </LinkTo>
</template>

/**
 * The open stacks of the sidebar (finding 4 of the app polish): one line for each stack, with the
 * name of its plan, its place, and how many of its pull requests fail and are ready. The Stacks
 * page lists the pull requests, so the sidebar does not list them again. On the page of a pull
 * request, its stack also shows its pull requests, top first, and marks the one of the page.
 *
 * It is plain links: the rows are links to pages, not the cells of a Lattice grid, and the Joinery
 * Sidebar menu needs SidebarProvider (see the sidebar).
 */
export default class SidebarTree extends Component {
  @service declare router: RouterService
  @service('stack-list') declare stackList: StackListService

  get groups(): Group[] {
    return this.stackList.created?.groups ?? []
  }

  /** The pull request of the page, for example "a/b#229", or null on another page. */
  get currentPr(): string | null {
    return shownOnPr.test(this.router.currentRouteName ?? '') ? this.#pageKey('#') : null
  }

  /** The stack of the page, for example "a/b#stack-12", or null on another page. */
  get currentStack(): string | null {
    return this.router.currentRouteName === 'stack' ? this.#pageKey('#stack-') : null
  }

  /** The key of the page from its URL: the router of an engine has no `currentRoute`. */
  #pageKey(mark: string): string | null {
    const ids = IDS.exec(this.router.currentURL ?? '')
    return ids && `${ids[1]}${mark}${ids[2]}`
  }

  holdsCurrent(group: Group): boolean {
    return group.members.some(({ pr }) => `${pr.repo}#${pr.number}` === this.currentPr)
  }

  rowsOf(group: Group): Row[] {
    return group.members.map(member => ({
      member,
      signal: signalOf(member),
      models: prModels(member.pr),
      current: `${member.pr.repo}#${member.pr.number}` === this.currentPr ? 'page' : 'false',
    }))
  }

  get stacks(): StackLine[] {
    return this.groups.filter(group => group.kind !== GroupKind.Single).map(this.lineOf)
  }

  lineOf = (group: Group): StackLine => {
    const models = stackModels(group)
    const open = this.holdsCurrent(group)
    return {
      key: group.key,
      id: `${group.repo} ${group.label}`,
      name: this.stackList.nameOf(group),
      place: models ? `${repoName(group.repo)} #${models[2]}` : repoName(group.repo),
      failing: count(
        group.members.filter(member => member.signals.checks === ChecksSignal.Fail),
        'failing',
      ),
      ready: count(
        group.members.filter(member => isGreen(member.pr)),
        'ready',
      ),
      // A chain of branches has no page: its line opens its pull request at the base.
      route: models ? 'stack' : 'pr',
      models: models ?? prModels(group.members.at(-1)!.pr),
      current: group.key === this.currentStack ? 'page' : open ? 'true' : 'false',
      rows: open ? this.rowsOf(group) : [],
    }
  }

  /** The pull request of the page when it is in no stack: the sidebar shows it under the stacks. */
  get single(): Row | null {
    const group = this.groups.find(
      group => group.kind === GroupKind.Single && this.holdsCurrent(group),
    )
    return group ? (this.rowsOf(group)[0] ?? null) : null
  }

  <template>
    <div class='kiln-side-tree' data-test-kiln-side-tree>
      {{#if this.stacks.length}}
        <p class='kiln-side-label' id='kiln-side-stacks'>Open stacks</p>
        <ul class='kiln-side-stacks' aria-labelledby='kiln-side-stacks'>
          {{#each this.stacks key='key' as |stack|}}
            <li>
              <StackLink @stack={{stack}} />
              {{#if stack.rows.length}}
                <ul class='kiln-side-prs' aria-label='Pull requests of {{stack.name}}'>
                  {{#each stack.rows key='member.pr.id' as |row|}}
                    <li><PrLink @row={{row}} /></li>
                  {{/each}}
                </ul>
              {{/if}}
            </li>
          {{/each}}
        </ul>
      {{/if}}
      {{#if this.single}}
        <p class='kiln-side-label' id='kiln-side-single'>Not in a stack</p>
        <ul class='kiln-side-prs kiln-side-single' aria-labelledby='kiln-side-single'>
          <li><PrLink @row={{this.single}} /></li>
        </ul>
      {{/if}}
    </div>
  </template>
}
