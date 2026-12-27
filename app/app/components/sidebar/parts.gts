import type { TOC } from '@ember/component/template-only'
import { on } from '@ember/modifier'
import { LinkTo } from '@ember/routing'
import { htmlSafe } from '@ember/template'
import { Button, Icon, Skeleton } from '@ember-joinery/ember'
import { Moon, Sun, type IconNode } from 'lucide'
import type InterviewsService from 'kiln/services/interviews'

/** The stroke of each line icon of the sidebar (finding 7 of the app polish). */
export const STROKE = 1.75

export interface NavLink {
  name: string
  /** A 16 px line icon of lucide: a typed character changes its size and weight with the font. */
  icon: IconNode
  route: string
  /** The models of the route, for a page with a dynamic segment. */
  models?: string[]
  query: Record<string, string>
  /** `page` on the page of the link, `true` on a page under it (board Main marks Stacks), else `false`. */
  current: 'page' | 'true' | 'false'
  /** The count (main links) or the words (tracker links) at the end. */
  meta: string
}

/**
 * The bars in the place of the stacks while Kiln reads the list for the first time (board Loading
 * A): the label, then the name and the place of each of three stacks.
 */
const TREE_SKELETON = (
  [
    ['30%', 10],
    ['46%', 14],
    ['68%', 12],
    ['78%', 14],
    ['44%', 12],
    ['56%', 14],
    ['72%', 12],
  ] as const
).map(([width, height]) => htmlSafe(`width: ${width}; height: ${height}px`))

/** The links of the lists, each with its count. */
export const NavList: TOC<{ Args: { links: NavLink[] } }> = <template>
  <ul class='kiln-nav' aria-label='Lists'>
    {{#each @links as |item|}}
      <li>
        <LinkTo
          @route={{item.route}}
          @query={{item.query}}
          class='kiln-nav-link'
          aria-current={{item.current}}
          data-test-kiln-nav-link
        >
          <Icon @icon={{item.icon}} @size={{16}} @strokeWidth={{STROKE}} data-test-kiln-nav-icon />
          <span class='kiln-nav-name'>{{item.name}}</span>
          {{#if item.meta}}<span class='kiln-nav-count'>{{item.meta}}</span>{{/if}}
        </LinkTo>
      </li>
    {{/each}}
  </ul>
</template>

/** The features of the interviews, each with its stage (design A). */
export const Features: TOC<{ Args: { list: InterviewsService['list'] } }> = <template>
  <ul class='kiln-nav kiln-nav-features' aria-label='Features'>
    {{#each @list as |feature|}}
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
</template>

/** The Tracker group: the team with its sync state, and the pages behind their flags. */
export const TrackerGroup: TOC<{ Args: { links: NavLink[]; state: string } }> = <template>
  <div class='kiln-nav-group'>
    <div class='kiln-nav-group-head'>
      <span class='kiln-nav-group-name' id='kiln-tracker-label'>Tracker</span>
      <span class='kiln-nav-group-state' data-test-kiln-tracker-state>{{@state}}</span>
    </div>
    <ul class='kiln-nav' aria-labelledby='kiln-tracker-label'>
      {{#each @links as |item|}}
        <li>
          <LinkTo
            @route={{item.route}}
            @models={{item.models}}
            class='kiln-nav-link'
            aria-current={{item.current}}
            data-test-kiln-nav-link
          >
            <Icon
              @icon={{item.icon}}
              @size={{16}}
              @strokeWidth={{STROKE}}
              data-test-kiln-nav-icon
            />
            <span class='kiln-nav-name'>{{item.name}}</span>
            {{#if item.meta}}<span class='kiln-nav-meta'>{{item.meta}}</span>{{/if}}
          </LinkTo>
        </li>
      {{/each}}
    </ul>
  </div>
</template>

export const TreeSkeleton: TOC<{ Args: object }> = <template>
  <div class='kiln-side-tree-skeleton' aria-hidden='true'>
    {{#each TREE_SKELETON as |style|}}
      <Skeleton class='kiln-skeleton' style={{style}} data-test-kiln-tree-skeleton />
    {{/each}}
  </div>
</template>

/** The user and the time of the list. With no user, an empty place. */
export const SidebarUser: TOC<{ Args: { login: string; initial: string; updated: string } }> =
  <template>
    {{#if @login}}
      <span class='kiln-avatar' aria-hidden='true'>{{@initial}}</span>
      <span class='kiln-sidebar-user'>
        <span class='kiln-sidebar-login'>{{@login}}</span>
        <span class='kiln-sidebar-updated'>{{@updated}}</span>
      </span>
    {{else}}
      <span class='kiln-sidebar-user'></span>
    {{/if}}
  </template>

export const ThemeButton: TOC<{ Args: { dark: boolean; label: string; onToggle: () => void } }> =
  <template>
    <Button
      @variant='ghost'
      @size='icon'
      class='kiln-sidebar-icon'
      aria-label={{@label}}
      data-test-kiln-theme
      {{on 'click' @onToggle}}
    >{{#if @dark}}<Icon @icon={{Sun}} @size={{16}} @strokeWidth={{STROKE}} />{{else}}<Icon
          @icon={{Moon}}
          @size={{16}}
          @strokeWidth={{STROKE}}
        />{{/if}}</Button>
  </template>
