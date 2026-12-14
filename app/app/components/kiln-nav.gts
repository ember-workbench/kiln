import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import { service } from '@ember/service'
import { on } from '@ember/modifier'
import { LinkTo } from '@ember/routing'
import { Menu } from 'lucide'
import { Button, Icon, Sheet } from '@ember-joinery/ember'
import type RouterService from '@ember/routing/router-service'
import NavigationMenu, {
  navigationMenuTriggerStyle,
} from '@ember-joinery/ember/components/navigation-menu'
import { Flag } from 'kiln/enums'
import type FlagsService from 'kiln/services/flags'
import type HostService from 'kiln/services/host'
import type StackListService from 'kiln/services/stack-list'

interface NavLink {
  name: string
  route: string
  models: string[]
  query: Record<string, string>
  active: boolean
  /** The count of the badge, for example the review requests. 0 shows no badge. */
  count: number
}

const link = (
  name: string,
  route: string,
  models: string[],
  query: Record<string, string>,
  active: boolean,
  count = 0,
): NavLink => ({ name, route, models, query, active, count })

// The story stick is on the Plan page in the joined design, so its routes are Plans.
const PLAN_ROUTES = new Set(['plans', 'plan', 'stick', 'stick-plan'])
const ISSUE_ROUTES = new Set(['issues', 'issue-stick', 'planning', 'team-settings'])
const INSIGHT_ROUTES = new Set(['insights', 'cycles', 'estimates'])

/**
 * The nav of Kiln in the bar, in the order of the joined design (board Bar): the stack list, the
 * review requests with their count (FR-20), the plans (FR-19 of the ladders and insights PRD),
 * the issues, Insights and Operate. Issues and Operate show when their flag is on (Kiln Tracker
 * FR-2, FR-3 and WI-13). Insights opens the feature cycles when their flag is on, else the Coder
 * insights of the first repo of the list that has groups (FR-23). With no account, the bar has no
 * nav. On a phone, a menu button opens the same links in a sheet (FR-24).
 */
export default class KilnNav extends Component {
  @service declare flags: FlagsService
  @service declare host: HostService
  @service declare router: RouterService
  @service('stack-list') declare stackList: StackListService

  get shown(): boolean {
    return this.host.ready
  }

  get routeName(): string {
    return this.router.currentRouteName ?? ''
  }

  get onReviews(): boolean {
    return (
      this.routeName === 'index' &&
      this.router.currentRoute?.queryParams['list'] === 'review-requests'
    )
  }

  /** The owner and name of the first repo of the list with Coder insights groups, or null. */
  get insightsModels(): string[] | null {
    // The repo of the repo picker first.
    const picked = this.stackList.repo
    const repos = new Set([
      ...(picked ? [picked] : []),
      ...(this.stackList.list?.groups.map(group => group.repo) ?? []),
    ])
    for (const repo of repos) if (this.stackList.insightsOf(repo).length > 0) return repo.split('/')
    return null
  }

  /** The links of the nav, for the row of the bar and for the sheet of a phone. */
  get links(): NavLink[] {
    const route = this.routeName
    const onPlans = PLAN_ROUTES.has(route)
    const onIssues = ISSUE_ROUTES.has(route)
    const onInsights = INSIGHT_ROUTES.has(route)
    const onOperate = route === 'operate'
    const onStacks = !this.onReviews && !onPlans && !onIssues && !onInsights && !onOperate
    const links: NavLink[] = [
      link('Stacks', 'index', [], { list: 'created' }, onStacks),
      link(
        'Review requests',
        'index',
        [],
        { list: 'review-requests' },
        this.onReviews,
        this.stackList.list?.reviewRequests ?? 0,
      ),
      link('Plans', 'plans', [], {}, onPlans),
    ]
    if (this.flags.on(Flag.Issues)) links.push(link('Issues', 'issues', [], {}, onIssues))
    const insights = this.insightsModels
    if (this.flags.on(Flag.Cycles)) links.push(link('Insights', 'cycles', [], {}, onInsights))
    else if (insights) links.push(link('Insights', 'insights', insights, {}, onInsights))
    if (this.flags.on(Flag.Operate)) links.push(link('Operate', 'operate', [], {}, onOperate))
    return links
  }

  @tracked menuOpen = false

  setMenuOpen = (open: boolean) => (this.menuOpen = open)
  closeMenu = () => (this.menuOpen = false)

  linkStyle = navigationMenuTriggerStyle()

  <template>
    {{#if this.shown}}
      {{! The narrow bar of the Joinery shells (web-stacked): under 768 px of the shell the row of
        links hides, and this button opens a Sheet with the same links. }}
      <Sheet @name='nav' @open={{this.menuOpen}} @onOpenChange={{this.setMenuOpen}} as |s|>
        <Button
          @variant='ghost'
          @size='icon'
          class='kiln-nav-menu'
          aria-label='Open menu'
          data-no-drag
          data-test-kiln-nav-menu
          {{s.trigger}}
        ><Icon @icon={{Menu}} /></Button>
        <s.Content @side='left' class='kiln-nav-sheet' data-test-kiln-nav-sheet>
          <s.Header>
            <s.Title>Kiln</s.Title>
            <s.Description>The pages of Kiln.</s.Description>
          </s.Header>
          <nav aria-label='Kiln pages' class='kiln-nav-sheet-links'>
            {{#each this.links as |item|}}
              <LinkTo
                @route={{item.route}}
                @models={{item.models}}
                @query={{item.query}}
                aria-current={{if item.active 'page'}}
                data-test-kiln-nav-sheet-link
                {{on 'click' this.closeMenu}}
              >{{item.name}}
                {{#if item.count}}<span class='kiln-nav-count'>{{item.count}}</span>{{/if}}</LinkTo>
            {{/each}}
          </nav>
        </s.Content>
      </Sheet>
      <NavigationMenu @viewport={{false}} aria-label='Kiln' class='kiln-nav' data-no-drag as |n|>
        <n.List>
          {{#each this.links as |item|}}
            <n.Item>
              <LinkTo
                @route={{item.route}}
                @models={{item.models}}
                @query={{item.query}}
                class={{this.linkStyle}}
                data-test-kiln-nav-link
                {{n.link active=item.active}}
              >{{item.name}}
                {{#if item.count}}<span class='kiln-nav-count'>{{item.count}}</span>{{/if}}</LinkTo>
            </n.Item>
          {{/each}}
        </n.List>
      </NavigationMenu>
    {{/if}}
  </template>
}
