import Component from '@glimmer/component'
import { waitForPromise } from '@ember/test-waiters'
import { service } from '@ember/service'
import { on } from '@ember/modifier'
import { LinkTo } from '@ember/routing'
import { modifier } from 'ember-modifier'
import { Moon, PanelLeft, Settings, Sun } from 'lucide'
import { htmlSafe } from '@ember/template'
import { Button, Icon, Skeleton } from '@ember-joinery/ember'
import type RouterService from '@ember/routing/router-service'
import SidebarAccount from 'kiln/components/sidebar/account'
import SidebarSearch from 'kiln/components/sidebar/search'
import SidebarTree from 'kiln/components/sidebar/tree'
import { plansOf, workItemsOf, type LinkedPlan, type RepoLinks } from '@kiln/stacks'
import { Flag } from 'kiln/enums'
import type FlagsService from 'kiln/services/flags'
import type HostService from 'kiln/services/host'
import type InterviewsService from 'kiln/services/interviews'
import type LiveryService from 'kiln/services/livery'
import { OperateState, type default as OperateService } from 'kiln/services/operate'
import type PreferencesService from 'kiln/services/preferences'
import type ShellService from 'kiln/services/shell'
import type StickRangeService from 'kiln/services/stick-range'
import type StackListService from 'kiln/services/stack-list'
import type TrackerService from 'kiln/services/tracker'

interface NavLink {
  name: string
  glyph: string
  route: string
  /** The models of the route, for a page with a dynamic segment. */
  models?: string[]
  query: Record<string, string>
  /** `page` on the page of the link, `true` on a page under it (board Main marks Stacks), else `false`. */
  current: 'page' | 'true' | 'false'
  /** The count of the badge (main links) or the words at the end (tracker links). */
  meta: string
}

/** The models of a link to a page with no dynamic segment. */
const NO_MODELS: string[] = []

/**
 * The bars in the place of the tree while Kiln reads the list for the first time (board Sidebar,
 * the loading mode): a repo head, then the lines of its stacks, each line 14 px from the start.
 */
const TREE_SKELETON = (
  [
    ['62%', 12, 0],
    ['40%', 10, 14],
    ['86%', 14, 14],
    ['78%', 14, 14],
    ['82%', 14, 14],
    ['56%', 12, 0],
    ['74%', 14, 14],
  ] as const
).map(([width, height, indent]) =>
  htmlSafe(`width: ${width}; height: ${height}px; margin-inline-start: ${indent}px`),
)

const TIME = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' })
const COUNT = new Intl.NumberFormat('en')
const ISSUE_ROUTES = new Set(['issues', 'planning', 'team-settings'])
const STICK_ROUTES = new Set(['issue-stick', 'stick', 'stick-plan'])
/** The pages of a stack and of its pull requests: board Main marks Stacks on them. */
const STACK_ROUTES = new Set(['stack', 'pr', 'polish-report'])
const INTERVIEW_ROUTES = new Set(['interviews', 'interview'])

/**
 * The sidebar of the three panes (board Sidebar): the head, the search (⌘K), the nav of the
 * lists, the Tracker group behind its flags, the tree of the stacks, and the foot with the user,
 * the settings and the theme. Plans and Insights open from the stack page (DEC-5).
 *
 * The nav is plain links: the Joinery Sidebar parts need SidebarProvider, which turns the sidebar
 * into a sheet under 768 px, and the panes must stack under 600 px instead (FR-24).
 */
export default class KilnSidebar extends Component {
  @service declare flags: FlagsService
  @service declare livery: LiveryService
  @service declare host: HostService
  @service declare interviews: InterviewsService
  @service declare operate: OperateService
  @service declare preferences: PreferencesService
  @service declare router: RouterService
  @service declare shell: ShellService
  @service('stick-range') declare stickRange: StickRangeService
  @service('stack-list') declare stackList: StackListService
  @service declare tracker: TrackerService

  /**
   * Reads the counts at the start, and again for each account: a sign-in after the start, or a
   * switch to another account. The modifier runs again when its argument changes.
   */
  readCounts = modifier((_element: HTMLElement, [account]: [string | null]) => {
    // After a tick: the reads of #readCounts must not make the modifier run again.
    if (account !== null) void waitForPromise(Promise.resolve().then(() => this.#readCounts()))
  })

  /**
   * The tree needs the list, and the Tracker group shows the team, its sync state and the counts
   * (board Sidebar). So the sidebar reads the list, opens the team and reads Operate when their
   * flags are on, as their pages do.
   */
  async #readCounts(): Promise<void> {
    // A link to a page other than the list: the tree needs the list too.
    if (this.host.ready && this.stackList.list === null && this.stackList.error === null)
      await this.stackList.load()
    await this.flags.loading
    const port = this.host.ready ? this.host.host?.tracker : undefined
    if (port && this.flags.on(Flag.Issues) && !this.tracker.source) await this.tracker.open(port)
    if (this.host.ready && this.flags.on(Flag.Operate) && this.operate.state === OperateState.Idle)
      await this.operate.load()
  }

  get route(): string {
    return this.router.currentRouteName ?? ''
  }

  get list(): string {
    if (this.route !== 'index') return ''
    const list = this.router.currentRoute?.queryParams['list']
    return typeof list === 'string' ? list : 'created'
  }

  get nav(): NavLink[] {
    const list = this.stackList.list
    const link = (name: string, glyph: string, kind: string, count: number): NavLink => ({
      name,
      glyph,
      route: 'index',
      query: { list: kind },
      current:
        this.list === kind
          ? 'page'
          : kind === 'created' && STACK_ROUTES.has(this.route)
            ? 'true'
            : 'false',
      meta: count > 0 ? String(count) : '',
    })
    // Only a host that runs Foreman has the interviews (K-5): the desktop app.
    const interviews: NavLink[] =
      this.interviews.port === null
        ? []
        : [
            {
              name: 'Interviews',
              glyph: '✎',
              route: 'interviews',
              query: {},
              current:
                this.route === 'interviews'
                  ? 'page'
                  : INTERVIEW_ROUTES.has(this.route)
                    ? 'true'
                    : 'false',
              meta: this.interviews.list.length > 0 ? String(this.interviews.list.length) : '',
            },
          ]
    return [
      ...interviews,
      link('Stacks', '≡', 'created', 0),
      link('Inbox', '↧', 'inbox', list?.inbox ?? 0),
      link('Review requests', '◎', 'review-requests', list?.reviewRequests ?? 0),
    ]
  }

  /** The issues of the team, when the tracker has opened it. */
  get issues() {
    void this.tracker.revision
    return this.tracker.team?.issues().issues ?? null
  }

  /** The key of the team and its sync state, for example "HAR · Synced". */
  get trackerState(): string {
    void this.tracker.revision
    const key = this.tracker.team?.team().key
    if (!key) return ''
    const sync = this.tracker.sync.value
    return `${key} · ${sync.charAt(0).toUpperCase()}${sync.slice(1)}`
  }

  /** The issues that are not finished (not Done, In release, Live or Canceled). */
  get openIssues() {
    const issues = this.issues
    const workflow = this.tracker.team?.team().workflow
    if (!issues || !workflow) return null
    const finished = new Set(
      workflow.filter(state => state.category.finished).map(state => state.id),
    )
    return issues.filter(issue => !finished.has(issue.state))
  }

  /** The likely days of the open issues, as the stick places them. */
  get openDays(): number | null {
    return this.openIssues?.reduce((sum, issue) => sum + (issue.estimate.median ?? 0), 0) ?? null
  }

  /**
   * The plan that the link Story stick opens (board Stick shows one plan): the newest plan with
   * estimates in the knowledge bases of the repos. The folder of a plan starts with its date. Null
   * with no such plan.
   */
  get firstPlan(): { models: string[]; days: number | null } | null {
    let found: {
      repo: string
      plan: LinkedPlan
      links: Extract<RepoLinks, { state: 'ok' }>
    } | null = null
    for (const [repo, links] of this.stackList.repoLinks) {
      if (links.state !== 'ok') continue
      for (const plan of plansOf(links.docs.links)) {
        if (plan.estimated && (!found || plan.folder > found.plan.folder))
          found = { repo, plan, links }
      }
    }
    if (!found) return null
    const [owner = '', name = ''] = found.repo.split('/')
    // The same request as the chart, so the worker runs it one time for the sidebar and the page.
    const items = workItemsOf(found.links.docs.links, found.plan.key)
    const range = this.stickRange.of({ items, mode: 'blockers', remaining: false })
    return {
      models: [owner, name, found.plan.folder],
      days: range ? Math.round(range.p50) : null,
    }
  }

  get trackerNav(): NavLink[] {
    const links: NavLink[] = []
    const link = (
      name: string,
      glyph: string,
      route: string,
      on: boolean,
      meta: string,
      models?: string[],
    ) =>
      links.push({
        name,
        glyph,
        route,
        models: models ?? NO_MODELS,
        query: {},
        current: on ? 'page' : 'false',
        meta,
      })
    if (this.flags.on(Flag.Issues))
      link(
        'Issues',
        '▤',
        'issues',
        ISSUE_ROUTES.has(this.route),
        this.tracker.listedCount === null ? '' : `${this.tracker.listedCount}`,
      )
    if (this.flags.on(Flag.StoryStick) || this.flags.on(Flag.IssueStick)) {
      // The median of the plan end of the plan that the link opens, in days (38 d). With no plan,
      // the link opens the issues stick or the plans, and counts the open issues.
      const plan = this.flags.on(Flag.StoryStick) ? this.firstPlan : null
      const days = plan ? plan.days : this.openDays
      const route = plan ? 'stick-plan' : this.flags.on(Flag.IssueStick) ? 'issue-stick' : 'stick'
      link(
        'Story stick',
        '▬',
        route,
        STICK_ROUTES.has(this.route),
        // The days of an estimate in hours are fractions.
        days === null ? '' : `${Number(days.toFixed(2))} d`,
        plan?.models,
      )
    }
    if (this.flags.on(Flag.Operate)) {
      // The board counts the Benchdog flags: the flags that Kiln can step and halt.
      const flags = this.operate.answer?.flags.filter(flag => flag.source === 'benchdog').length
      link(
        'Operate',
        '⚑',
        'operate',
        this.route === 'operate',
        flags ? `${flags} ${flags === 1 ? 'flag' : 'flags'}` : '',
      )
    }
    return links
  }

  get login(): string {
    return this.host.appAccount ?? this.host.account ?? ''
  }

  /**
   * The avatar: the initials of the name of the account (board Sidebar: "JG"), or the first
   * letter of the login. Kiln loads no image from GitHub.
   */
  get initial(): string {
    const name = this.host.accounts.find(account => account.login === this.login)?.name
    const words = name?.split(/\s+/).filter(Boolean) ?? [this.login]
    return words
      .slice(0, 2)
      .map(word => word.charAt(0).toUpperCase())
      .join('')
  }

  /**
   * "Updated 9:02 AM · 4,988 points": the time of the list and the GitHub points left. While Kiln
   * reads the list for the first time: "Kiln reads GitHub…" (board Loading A). While it updates
   * the last list: "Showing 9:02 AM · updating…", then "Updated just now" (board Loading B).
   */
  get updated(): string {
    const list = this.stackList
    if (list.firstRead) return 'Kiln reads GitHub…'
    const at = list.updatedAt
    if (list.updating && at !== null) return `Showing ${TIME.format(at)} · updating…`
    const points = this.host.pointsLeft
    return [
      list.justUpdated ? 'Updated just now' : at === null ? null : `Updated ${TIME.format(at)}`,
      points === null || points === undefined ? null : `${COUNT.format(points)} points`,
    ]
      .filter(Boolean)
      .join(' · ')
  }

  /** The note "Built on Kiln" under a livery of another name, when the team keeps it (TP-8). */
  get builtOnKiln(): boolean {
    return this.livery.builtOnKiln && this.livery.livery.name !== 'Kiln'
  }

  get themeLabel(): string {
    return this.preferences.dark ? 'Use the light theme' : 'Use the dark theme'
  }

  toggleTheme = (): void => {
    this.preferences.setDark(!this.preferences.dark)
  }

  <template>
    {{! The head, the nav and the tree stay at the top while the page scrolls. The foot is at the
      end of the page, as the boards draw it (TP-10). }}
    <div class='kiln-sidebar-top' {{this.readCounts this.host.account}}>
      <div class='kiln-sidebar-head'>
        <SidebarAccount />
        <Button
          @variant='ghost'
          @size='icon'
          class='kiln-sidebar-collapse'
          aria-label='Hide the sidebar (⌘B)'
          {{on 'click' this.shell.toggleSidebar}}
        ><Icon @icon={{PanelLeft}} @size={{18}} /></Button>
      </div>
      {{#if this.host.ready}}
        <div class='kiln-sidebar-search'><SidebarSearch /></div>
        <ul class='kiln-nav' aria-label='Lists'>
          {{#each this.nav as |item|}}
            <li>
              <LinkTo
                @route={{item.route}}
                @query={{item.query}}
                class='kiln-nav-link'
                aria-current={{item.current}}
                data-test-kiln-nav-link
              >
                <span class='kiln-nav-glyph' data-glyph={{item.glyph}}></span>
                <span class='kiln-nav-name'>{{item.name}}</span>
                {{#if item.meta}}<span class='kiln-nav-count'>{{item.meta}}</span>{{/if}}
              </LinkTo>
            </li>
          {{/each}}
        </ul>
        {{#if this.interviews.list.length}}
          {{! The features of the interviews, each with its stage (design A). }}
          <ul class='kiln-nav kiln-nav-features' aria-label='Features'>
            {{#each this.interviews.list as |feature|}}
              <li>
                <LinkTo
                  @route='interview'
                  @model={{feature.id}}
                  class='kiln-nav-link'
                  data-test-kiln-feature-link
                >
                  <span class='kiln-nav-name'>{{feature.text}}</span>
                  <span class='kiln-nav-meta'>{{feature.stage}}</span>
                </LinkTo>
              </li>
            {{/each}}
          </ul>
        {{/if}}
        {{#if this.trackerNav.length}}
          <div class='kiln-nav-group'>
            <div class='kiln-nav-group-head'>
              <span class='kiln-nav-group-name' id='kiln-tracker-label'>Tracker</span>
              <span
                class='kiln-nav-group-state'
                data-test-kiln-tracker-state
              >{{this.trackerState}}</span>
            </div>
            <ul class='kiln-nav' aria-labelledby='kiln-tracker-label'>
              {{#each this.trackerNav as |item|}}
                <li>
                  <LinkTo
                    @route={{item.route}}
                    @models={{item.models}}
                    class='kiln-nav-link'
                    aria-current={{item.current}}
                    data-test-kiln-nav-link
                  >
                    <span class='kiln-nav-glyph' data-glyph={{item.glyph}}></span>
                    <span class='kiln-nav-name'>{{item.name}}</span>
                    {{#if item.meta}}<span class='kiln-nav-meta'>{{item.meta}}</span>{{/if}}
                  </LinkTo>
                </li>
              {{/each}}
            </ul>
          </div>
        {{/if}}
        {{#if this.stackList.firstRead}}
          <div class='kiln-side-tree-skeleton' aria-hidden='true'>
            {{#each TREE_SKELETON as |style|}}
              <Skeleton class='kiln-skeleton' style={{style}} data-test-kiln-tree-skeleton />
            {{/each}}
          </div>
        {{else}}
          <SidebarTree />
        {{/if}}
      {{else}}
        <div class='kiln-sidebar-fill'></div>
      {{/if}}
    </div>
    <div class='kiln-sidebar-foot' data-test-kiln-sidebar-foot>
      {{#if this.login}}
        <span class='kiln-avatar' aria-hidden='true'>{{this.initial}}</span>
        <span class='kiln-sidebar-user'>
          <span class='kiln-sidebar-login'>{{this.login}}</span>
          <span class='kiln-sidebar-updated'>{{this.updated}}</span>
        </span>
      {{else}}
        <span class='kiln-sidebar-user'></span>
      {{/if}}
      <LinkTo @route='white-label' class='kiln-sidebar-icon' aria-label='Settings'><Icon
          @icon={{Settings}}
          @size={{17}}
        /></LinkTo>
      <Button
        @variant='ghost'
        @size='icon'
        class='kiln-sidebar-icon'
        aria-label={{this.themeLabel}}
        data-test-kiln-theme
        {{on 'click' this.toggleTheme}}
      >{{#if this.preferences.dark}}<Icon @icon={{Sun}} @size={{17}} />{{else}}<Icon
            @icon={{Moon}}
            @size={{17}}
          />{{/if}}</Button>
    </div>
    {{#if this.builtOnKiln}}
      <p class='kiln-built-on' data-test-kiln-built-on>Built on Kiln</p>
    {{/if}}
  </template>
}
