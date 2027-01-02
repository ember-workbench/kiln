import Component from '@glimmer/component'
import { waitForPromise } from '@ember/test-waiters'
import { service } from '@ember/service'
import { on } from '@ember/modifier'
import { LinkTo } from '@ember/routing'
import { modifier } from 'ember-modifier'
import {
  ChartGantt,
  Eye,
  Flag as FlagIcon,
  Inbox,
  Layers,
  ListTodo,
  PanelLeft,
  Pencil,
  Settings2,
  X,
  type IconNode,
} from 'lucide'
import { Button, Icon } from '@ember-joinery/ember'
import type RouterService from '@ember/routing/router-service'
import {
  Features,
  NavList,
  STROKE,
  SidebarUser,
  ThemeButton,
  TrackerGroup,
  TreeSkeleton,
  type NavLink,
} from './parts.gts'
import SidebarAccount from 'kiln/components/sidebar/account'
import SidebarSearch from 'kiln/components/sidebar/search'
import SidebarTree from 'kiln/components/sidebar/tree'
import { GroupKind, plansOf, workItemsOf, type LinkedPlan, type RepoLinks } from '@kiln/stacks'
import { Flag } from 'kiln/enums'
import type FlagsService from 'kiln/services/flags'
import type HostService from 'kiln/services/host'
import type InterviewsService from 'kiln/services/interviews'
import type LiveryService from 'kiln/services/livery'
import type OperateService from 'kiln/services/operate'
import type PreferencesService from 'kiln/services/preferences'
import type ShellService from 'kiln/services/shell'
import type SidebarService from 'kiln/services/sidebar'
import type StickRangeService from 'kiln/services/stick-range'
import type StackListService from 'kiln/services/stack-list'
import type TrackerService from 'kiln/services/tracker'

/** The models of a link to a page with no dynamic segment. */
const NO_MODELS: string[] = []

const TIME = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' })
const ISSUE_ROUTES = new Set(['issues', 'planning', 'team-settings'])
const STICK_ROUTES = new Set(['issue-stick', 'stick', 'stick-plan'])
/** The pages of a stack and of its pull requests: board Main marks Stacks on them. */
const STACK_ROUTES = new Set(['stack', 'pr', 'polish-report'])
const INTERVIEW_ROUTES = new Set(['interviews', 'interview'])

interface FoundPlan {
  repo: string
  plan: LinkedPlan
  links: Extract<RepoLinks, { state: 'ok' }>
}

/** The newest plan with estimates. The folder of a plan starts with its date. */
function newestPlan(repoLinks: ReadonlyMap<string, RepoLinks>): FoundPlan | null {
  let found: FoundPlan | null = null
  for (const [repo, links] of repoLinks) {
    if (links.state !== 'ok') continue
    for (const plan of plansOf(links.docs.links))
      if (plan.estimated && (!found || plan.folder > found.plan.folder))
        found = { repo, plan, links }
  }
  return found
}

/** A link of the Tracker group. `on`: its page shows now. */
const trackerLink = ({
  on,
  models,
  ...link
}: {
  name: string
  icon: IconNode
  route: string
  on: boolean
  meta: string
  models?: string[] | undefined
}): NavLink => ({
  ...link,
  models: models ?? NO_MODELS,
  query: {},
  current: on ? 'page' : 'false',
})

/**
 * The sidebar of the three panes (board Sidebar): the head, the search (⌘K), the nav of the
 * lists, the Tracker group behind its flags, a line for each open stack, and the foot with the user,
 * the settings and the theme. Plans and Insights open from the stack page (DEC-5).
 *
 * The nav is plain links: the Joinery Sidebar parts need SidebarProvider, which turns the sidebar
 * into a sheet under 768 px of the window. Kiln does so under 600 px of the shell (FR-24): the
 * frame puts this component into a Joinery Sheet.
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
  @service('sidebar') declare reads: SidebarService
  @service('stick-range') declare stickRange: StickRangeService
  @service('stack-list') declare stackList: StackListService
  @service declare tracker: TrackerService

  /**
   * Reads the counts at the start, and again for each account: a sign-in after the start, or a
   * switch to another account. The modifier runs again when its argument changes.
   */
  readCounts = modifier((_element: HTMLElement, [account]: [string | null]) => {
    // After a tick: the reads must not make the modifier run again.
    if (account !== null) void waitForPromise(Promise.resolve().then(() => this.reads.read()))
  })

  get route(): string {
    return this.router.currentRouteName ?? ''
  }

  get list(): string {
    if (this.route !== 'index') return ''
    const query = this.router.currentURL?.split('#')[0]?.split('?')[1]
    return new URLSearchParams(query).get('list') ?? 'created'
  }

  get nav(): NavLink[] {
    const list = this.stackList.list
    return [
      ...this.#interviewsLink(),
      this.#listLink('Stacks', Layers, 'created', this.stackCount),
      this.#listLink('Inbox', Inbox, 'inbox', list?.inbox ?? 0),
      this.#listLink('Review requests', Eye, 'review-requests', list?.reviewRequests ?? 0),
    ]
  }

  /** The count of the open stacks of the user, as the sidebar lists them. */
  get stackCount(): number {
    const groups = this.stackList.created?.groups ?? []
    return groups.filter(group => group.kind !== GroupKind.Single).length
  }

  #listLink(name: string, icon: IconNode, kind: string, count: number): NavLink {
    const under = kind === 'created' && STACK_ROUTES.has(this.route)
    return {
      name,
      icon,
      route: 'index',
      query: { list: kind },
      current: this.list === kind ? 'page' : under ? 'true' : 'false',
      meta: count > 0 ? String(count) : '',
    }
  }

  /** Only a host that runs Foreman has the interviews (K-5): the desktop app. */
  #interviewsLink(): NavLink[] {
    if (this.interviews.port === null) return []
    const { route } = this
    const count = this.interviews.list.length
    return [
      {
        name: 'Interviews',
        icon: Pencil,
        route: 'interviews',
        query: {},
        current: route === 'interviews' ? 'page' : INTERVIEW_ROUTES.has(route) ? 'true' : 'false',
        meta: count > 0 ? String(count) : '',
      },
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
    const found = newestPlan(this.stackList.repoLinks)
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
    return [this.#issuesLink(), this.#stickLink(), this.#operateLink()].flatMap(link => link ?? [])
  }

  #issuesLink(): NavLink | null {
    if (!this.flags.on(Flag.Issues)) return null
    const count = this.tracker.listedCount
    return trackerLink({
      name: 'Issues',
      icon: ListTodo,
      route: 'issues',
      on: ISSUE_ROUTES.has(this.route),
      meta: count === null ? '' : `${count}`,
    })
  }

  /**
   * The median of the plan end of the plan that the link opens, in days (38 d). With no plan, the
   * link opens the issues stick or the plans, and counts the open issues.
   */
  #stickLink(): NavLink | null {
    const stories = this.flags.on(Flag.StoryStick)
    const issues = this.flags.on(Flag.IssueStick)
    if (!stories && !issues) return null
    const plan = stories ? this.firstPlan : null
    const days = plan ? plan.days : this.openDays
    return trackerLink({
      name: 'Story stick',
      icon: ChartGantt,
      route: plan ? 'stick-plan' : issues ? 'issue-stick' : 'stick',
      on: STICK_ROUTES.has(this.route),
      // The days of an estimate in hours are fractions.
      meta: days === null ? '' : `${Number(days.toFixed(2))} d`,
      models: plan?.models,
    })
  }

  #operateLink(): NavLink | null {
    if (!this.flags.on(Flag.Operate)) return null
    // The board counts the Benchdog flags: the flags that Kiln can step and halt.
    const flags = this.operate.answer?.flags.filter(flag => flag.source === 'benchdog').length
    return trackerLink({
      name: 'Operate',
      icon: FlagIcon,
      route: 'operate',
      on: this.route === 'operate',
      meta: flags ? `${flags} ${flags === 1 ? 'flag' : 'flags'}` : '',
    })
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
   * "Updated 9:02 AM": the time of the list. While Kiln reads the list for the first time: "Kiln
   * reads GitHub…" (board Loading A). While it updates the last list: "Showing 9:02 AM ·
   * updating…", then "Updated just now" (board Loading B). The account menu has the GitHub points.
   */
  get updated(): string {
    const list = this.stackList
    if (list.firstRead) return 'Kiln reads GitHub…'
    const at = list.updatedAt
    if (list.updating && at === null) return 'Kiln reads GitHub…'
    if (list.updating && at !== null) return `Showing ${TIME.format(at)} · updating…`
    if (list.justUpdated) return 'Updated just now'
    return at === null ? '' : `Updated ${TIME.format(at)}`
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
    {{! The sidebar is as high as the window and stays there while the page scrolls, so its foot is
      always in the window (finding 2 of the app polish). The stacks scroll between the two. }}
    <div class='kiln-sidebar-top' {{this.readCounts this.host.account}}>
      <div class='kiln-sidebar-head'>
        <SidebarAccount />
        {{#if this.shell.phone}}
          <Button
            @variant='ghost'
            @size='icon'
            class='kiln-sidebar-collapse'
            aria-label='Close the menu'
            {{on 'click' this.shell.closeMenu}}
          ><Icon @icon={{X}} @size={{20}} /></Button>
        {{else}}
          <Button
            @variant='ghost'
            @size='icon'
            class='kiln-sidebar-collapse'
            aria-label='Hide the sidebar (⌘B)'
            {{on 'click' this.shell.toggleSidebar}}
          ><Icon @icon={{PanelLeft}} @size={{16}} @strokeWidth={{STROKE}} /></Button>
        {{/if}}
      </div>
      {{#if this.host.ready}}
        <div class='kiln-sidebar-search'><SidebarSearch /></div>
        <NavList @links={{this.nav}} />
        {{#if this.interviews.list.length}}
          <Features @list={{this.interviews.list}} />
        {{/if}}
        {{#if this.trackerNav.length}}
          <TrackerGroup @links={{this.trackerNav}} @state={{this.trackerState}} />
        {{/if}}
        {{#if this.stackList.firstRead}}
          <TreeSkeleton />
        {{else}}
          <SidebarTree />
        {{/if}}
      {{else}}
        <div class='kiln-sidebar-fill'></div>
      {{/if}}
    </div>
    <div class='kiln-sidebar-foot' data-test-kiln-sidebar-foot>
      <SidebarUser @login={{this.login}} @initial={{this.initial}} @updated={{this.updated}} />
      <LinkTo @route='white-label' class='kiln-sidebar-icon' aria-label='Settings'><Icon
          @icon={{Settings2}}
          @size={{16}}
          @strokeWidth={{STROKE}}
        /></LinkTo>
      {{! A host app has the theme of the page. }}
      {{#unless this.host.app}}
        <ThemeButton
          @dark={{this.preferences.dark}}
          @label={{this.themeLabel}}
          @onToggle={{this.toggleTheme}}
        />
      {{/unless}}
    </div>
    {{#if this.builtOnKiln}}
      <p class='kiln-built-on' data-test-kiln-built-on>Built on Kiln</p>
    {{/if}}
  </template>
}
