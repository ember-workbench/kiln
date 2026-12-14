import Component from '@glimmer/component'
import type { TOC } from '@ember/component/template-only'
import { service } from '@ember/service'
import { LinkTo } from '@ember/routing'
import { htmlSafe } from '@ember/template'
import { Badge, Collapsible } from '@ember-joinery/ember'
import type { PrFrame } from '@kiln/pr'
import type StackListService from 'kiln/services/stack-list'
import { positionOf, prModels } from 'kiln/components/stack-list/text'
import { GroupKind, type Member, type PolishSignal } from '@kiln/stacks'
import type { Tab } from 'kiln/enums'
import { reviewSteps } from 'kiln/components/stack-page/review-todo'

/** One pull request of the stack rail. */
interface RailItem {
  number: number
  title: string
  position: string
  current: boolean
  models: [string, string, number, string]
  /** The member of the list, for the polish signal (FR-14), or null when the list has none. */
  member: Member | null
}

/** The bar of one round in the mini ladder: 14 px for a health of 100, 2 px at the least. */
const barsOf = (polish: PolishSignal) =>
  polish.healths.map((health, i) => ({
    last: i === polish.healths.length - 1,
    style: htmlSafe(`block-size: ${Math.max(2, Math.round(((health ?? 0) / 100) * 14))}px`),
  }))

/**
 * The mini ladder of a pull request of the rail (board PullRequest): a bar for each round and
 * "87 · 3 rounds". Joinery and Lattice have no bar strip this small, so the bars are plain CSS.
 */
const MiniLadder: TOC<{ Args: { polish: PolishSignal } }> = <template>
  <span class='kiln-rail-ladder' data-test-kiln-rail-ladder>
    <span class='kiln-rail-bars' aria-hidden='true'>
      {{#each (barsOf @polish) as |bar|}}
        <span
          class='kiln-rail-bar'
          data-last={{if bar.last 'true'}}
          style={{bar.style}}
          data-test-kiln-rail-bar
        ></span>
      {{/each}}
    </span>
    {{@polish.railText}}
  </span>
</template>

/** The base of the stack and its reviews to do (board PullRequest), or null. */
interface RailTodo {
  base: string
  text: string
}

/** The list of the rail: a link for each pull request of the stack. */
const RailNav: TOC<{ Args: { label: string; items: RailItem[]; todo?: RailTodo | null } }> =
  <template>
    <nav class='kiln-rail' aria-label={{@label}} data-test-kiln-rail>
      <h2 class='kiln-rail-title' data-test-kiln-rail-title>{{@label}}
        <span class='kiln-muted'>· {{@items.length}} pull requests</span></h2>
      <ol class='kiln-rail-list'>
        {{#each @items key='number' as |item|}}
          <li class='kiln-rail-item' data-test-kiln-rail-item>
            <LinkTo
              @route='pr'
              @models={{item.models}}
              class='kiln-rail-pr'
              aria-current={{if item.current 'page'}}
              data-test-kiln-rail-pr
            >
              <Badge @variant='secondary' class='kiln-pos'>{{item.position}}</Badge>
              <span class='kiln-rail-text'>#{{item.number}} {{item.title}}</span>
            </LinkTo>
            {{#if item.member}}
              <MiniLadder @polish={{item.member.signals.polish}} />
            {{/if}}
          </li>
        {{/each}}
      </ol>
      {{#if @todo}}
        <p class='kiln-rail-todo' data-test-kiln-rail-todo>
          <code>{{@todo.base}}</code>
          <span>{{@todo.text}}</span>
        </p>
      {{/if}}
    </nav>
  </template>

/**
 * The stack rail of the PR frame (FR-9): the pull requests of the stack, top first. A click
 * swaps the pull request in place and keeps the tab. A GitHub stack comes from the answer of
 * the pull request; a branch chain comes from the groups of the list. With `@menu`, the rail is
 * in a stack menu, as on a phone (FR-24) and next to the file list (FR-25): a button with the
 * place, for example "Stack #12, 2 of 4", opens it.
 */
export default class StackRail extends Component<{
  Args: { frame: PrFrame; tab: Tab; menu?: boolean }
}> {
  @service('stack-list') declare stackList: StackListService

  get label(): string {
    const { frame } = this.args
    if (frame.pr.stack) return `Stack #${frame.pr.stack.number}`
    return this.stackList.memberOf(frame.pr.repo, frame.pr.number)?.group.label ?? ''
  }

  get items(): RailItem[] {
    const { frame, tab } = this.args
    const repo = { repo: frame.pr.repo }
    if (frame.rail.length > 0) {
      const size = frame.pr.stack?.size ?? frame.rail.length
      return frame.rail.map(entry => ({
        number: entry.number,
        title: entry.title,
        position: `${entry.position}/${size}`,
        current: entry.number === frame.pr.number,
        models: prModels({ ...repo, number: entry.number }, tab),
        member: this.stackList.memberOf(frame.pr.repo, entry.number)?.member ?? null,
      }))
    }
    const found = this.stackList.memberOf(frame.pr.repo, frame.pr.number)
    if (found === null || found.group.kind === GroupKind.Single) return []
    const { group } = found
    return group.members.map(member => ({
      number: member.pr.number,
      title: member.pr.title,
      position: positionOf(member, group),
      current: member.pr.number === frame.pr.number,
      models: prModels(member.pr, tab),
      member,
    }))
  }

  /** "main" and "2 to do: re-review #142, then review #144." of the stack, or null. */
  get todo(): RailTodo | null {
    const { frame } = this.args
    const found = this.stackList.memberOf(frame.pr.repo, frame.pr.number)
    if (found === null || found.group.kind === GroupKind.Single) return null
    const steps = reviewSteps(found.group.members)
    if (steps.length === 0) return null
    return { base: found.group.base, text: `${steps.length} to do: ${steps.join(', then ')}.` }
  }

  /** The label and the place of the pull request, for example "Stack #12, 2 of 4". */
  get menuText(): string {
    const current = this.items.find(item => item.current)
    if (current === undefined) return this.label
    const [position, size] = current.position.split('/')
    return `${this.label}, ${position} of ${size}`
  }

  <template>
    {{#if this.items.length}}
      {{#if @menu}}
        <Collapsible class='kiln-stack-menu' as |c|>
          <c.Trigger class='kiln-stack-menu-toggle' data-test-kiln-stack-menu>
            {{this.menuText}}
          </c.Trigger>
          <c.Content>
            <RailNav @label={{this.label}} @items={{this.items}} @todo={{this.todo}} />
          </c.Content>
        </Collapsible>
      {{else}}
        <RailNav @label={{this.label}} @items={{this.items}} @todo={{this.todo}} />
      {{/if}}
    {{/if}}
  </template>
}
