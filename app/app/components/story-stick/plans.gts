import Component from '@glimmer/component'
import { LinkTo } from '@ember/routing'
import { htmlSafe } from '@ember/template'
import { Empty, Skeleton } from '@ember-joinery/ember'
import {
  asItem,
  ItemContent,
  ItemDescription,
  ItemTitle,
} from '@ember-joinery/ember/components/item'
import { plansOf, type LinkedPlan, type RepoLinks } from '@kiln/stacks'

/** A plan of one repo, with the parts of its route. */
interface RepoPlan extends LinkedPlan {
  repo: string
  owner: string
  name: string
}

const COUNT = new Intl.NumberFormat('en')

/** The widths of the titles of the skeleton items, so they read as lines of text. */
const SKELETON_ITEMS = ['42%', '56%', '34%'].map(width => htmlSafe(`width: ${width}; height: 14px`))
const itemsText = (count: number) => `${COUNT.format(count)} work ${count === 1 ? 'item' : 'items'}`

/** The route that a plan opens: its story stick, or its Plan page (FR-19). */
type PlanRoute = 'stick-plan' | 'plan'

/**
 * The plans of the knowledge bases of the repos of the list, in the order of the repos, then of
 * the plans. With `@route='plan'`, each one opens its Plan page (FR-19 of the ladders and insights
 * PRD). Else each one opens its story stick (Kiln Tracker FR-7).
 */
export default class StickPlans extends Component<{
  Args: {
    repoLinks: ReadonlyMap<string, RepoLinks>
    route?: PlanRoute
    /** True while Kiln reads the list for the first time: skeleton items show (board Loading A). */
    loading?: boolean
  }
}> {
  get route(): PlanRoute {
    return this.args.route ?? 'stick-plan'
  }

  get onPlanPage(): boolean {
    return this.route === 'plan'
  }

  /** The models of the route of a plan: the stick takes the folder, the Plan page the key. */
  modelsOf = (plan: RepoPlan): string[] => [
    plan.owner,
    plan.name,
    this.onPlanPage ? plan.key : plan.folder,
  ]

  get plans(): RepoPlan[] {
    const plans: RepoPlan[] = []
    const repos = [...this.args.repoLinks].sort(([a], [b]) => a.localeCompare(b))
    for (const [repo, links] of repos) {
      if (links.state !== 'ok') continue
      const [owner = '', name = ''] = repo.split('/')
      for (const plan of plansOf(links.docs.links)) plans.push({ ...plan, repo, owner, name })
    }
    return plans
  }

  <template>
    <section class='kiln-stick-plans' data-test-kiln-stick-plans>
      {{#if this.onPlanPage}}
        <p class='kiln-muted'>
          The plans in the knowledge bases of the repos of your stacks. Open a plan to see its work
          items, their pull requests and their polish ladders.
        </p>
      {{else}}
        <p class='kiln-muted'>
          The plans in the knowledge bases of the repos of your stacks. Open a plan to see its work
          items on an axis of estimated days.
        </p>
      {{/if}}
      {{#if this.plans.length}}
        <ul class='kiln-stick-plan-list'>
          {{#each this.plans as |plan|}}
            <li>
              <LinkTo
                @route={{this.route}}
                @models={{this.modelsOf plan}}
                data-test-kiln-stick-plan
                {{asItem variant='outline' size='sm'}}
              >
                <ItemContent>
                  <ItemTitle>{{plan.title}}</ItemTitle>
                  <ItemDescription>{{plan.repo}} · {{itemsText plan.items}}</ItemDescription>
                </ItemContent>
              </LinkTo>
            </li>
          {{/each}}
        </ul>
      {{else if @loading}}
        <ul class='kiln-stick-plan-list' aria-hidden='true' data-test-kiln-stick-plans-skeleton>
          {{#each SKELETON_ITEMS as |width|}}
            <li class='kiln-stick-plan-skeleton'>
              <Skeleton class='kiln-skeleton' style={{width}} />
              <Skeleton class='kiln-skeleton kiln-stick-plan-skeleton-meta' />
            </li>
          {{/each}}
        </ul>
      {{else}}
        <Empty class='kiln-empty' data-test-kiln-stick-plans-empty as |e|>
          <e.Header>
            <e.Title>No plan yet</e.Title>
            <e.Description>
              Kiln reads the plans from the links.json of the knowledge base of each repo in your
              stacks.
            </e.Description>
          </e.Header>
        </Empty>
      {{/if}}
    </section>
  </template>
}
