import Component from '@glimmer/component'
import { service } from '@ember/service'
import { LinkTo } from '@ember/routing'
import { ChevronDown } from 'lucide'
import { Collapsible, Icon } from '@ember-joinery/ember'
import type RouterService from '@ember/routing/router-service'
import { ChecksSignal, GroupKind, RestackSignal, type Group, type Member } from '@kiln/stacks'
import { prModels } from 'kiln/components/stack-list/text'
import type StackListService from 'kiln/services/stack-list'

/** The one signal of a pull request in the tree (board Sidebar): the worst first. */
interface Signal {
  glyph: string
  label: string
  kind: string
}

const FAIL: Signal = { glyph: '✕', label: 'Checks fail', kind: 'fail' }
const RESTACK: Signal = { glyph: '↻', label: 'Needs restack', kind: 'restack' }
const RUN: Signal = { glyph: '◌', label: 'Checks run', kind: 'run' }
const PASS: Signal = { glyph: '✓', label: 'Checks pass', kind: 'pass' }

export function signalOf({ signals }: Member): Signal | null {
  if (signals.checks === ChecksSignal.Fail) return FAIL
  if (signals.restack === RestackSignal.Needed) return RESTACK
  if (signals.checks === ChecksSignal.Running) return RUN
  if (signals.checks === ChecksSignal.Pass) return PASS
  return null
}

interface Row {
  member: Member
  /** "3/4" in a stack, else an empty text. */
  position: string
  signal: Signal | null
  models: (string | number)[]
}

interface StackRows {
  /** "Stack #12" for a GitHub stack, else null: the pull requests have no stack head. */
  name: string | null
  meta: string
  models: (string | number)[]
  rows: Row[]
}

interface RepoRows {
  repo: string
  meta: string
  stacks: StackRows[]
}

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`

/** The owner, the repo and the number of a GitHub stack, for its route. */
function stackModels(group: Group): (string | number)[] {
  const number = /#stack-(\d+)$/.exec(group.key)?.[1]
  return number ? [...group.repo.split('/'), Number(number)] : []
}

function stackRows(group: Group): StackRows {
  const isStack = group.kind === GroupKind.Stack
  return {
    name: isStack ? group.label : null,
    meta: isStack ? `${group.size} into ${group.base}` : '',
    models: isStack ? stackModels(group) : [],
    rows: group.members.map(member => ({
      member,
      position: isStack ? `${member.depth + 1}/${group.size}` : '',
      signal: signalOf(member),
      models: prModels(member.pr),
    })),
  }
}

/**
 * The tree of the sidebar (board Sidebar): each repo of the list, its stacks and their pull
 * requests, with the position, the title and one signal. The heads of the repos and the stacks
 * stay at the top while the tree scrolls. A repo head hides and shows its stacks. A pull request
 * opens its page, and the tree marks the pull request of the page.
 *
 * It is plain links in a Joinery Collapsible for each repo: the rows are links to pages, not the
 * cells of a Lattice grid, and the Joinery Sidebar menu needs SidebarProvider (see the sidebar).
 */
export default class SidebarTree extends Component {
  @service declare router: RouterService
  @service('stack-list') declare stackList: StackListService

  get repos(): RepoRows[] {
    const byRepo = new Map<string, StackRows[]>()
    for (const group of this.stackList.created?.groups ?? []) {
      const stacks = byRepo.get(group.repo) ?? []
      stacks.push(stackRows(group))
      byRepo.set(group.repo, stacks)
    }
    return [...byRepo].map(([repo, stacks]) => ({
      repo,
      meta: plural(stacks.filter(stack => stack.name !== null).length, 'stack'),
      stacks,
    }))
  }

  /** The repo and the number of the pull request of the page, for example "a/b#229". */
  get current(): string | null {
    const route = this.router.currentRoute
    const params = route?.params ?? {}
    if (!route || !/^(pr|polish-report)$/.test(route.name)) return null
    return `${params['owner']}/${params['repo']}#${params['number']}`
  }

  isCurrent = (row: Row): boolean =>
    this.current === `${row.member.pr.repo}#${row.member.pr.number}`

  <template>
    <div class='kiln-side-tree' data-test-kiln-side-tree>
      {{#each this.repos key='repo' as |repo|}}
        <Collapsible @defaultOpen={{true}} class='kiln-side-tree-repo' as |c|>
          <button
            type='button'
            class='kiln-side-tree-repo-head'
            data-test-kiln-tree-repo={{repo.repo}}
            data-test-kiln-tree-line
            {{c.trigger}}
          >
            <Icon @icon={{ChevronDown}} @size={{12}} class='kiln-side-tree-chevron' />
            <span class='kiln-side-tree-repo-name'>{{repo.repo}}</span>
            <span class='kiln-side-tree-meta'>{{repo.meta}}</span>
          </button>
          <c.Content>
            {{#each repo.stacks as |stack|}}
              <div class='kiln-side-tree-stack'>
                {{#if stack.name}}
                  <LinkTo
                    @route='stack'
                    @models={{stack.models}}
                    class='kiln-side-tree-stack-head'
                    data-test-kiln-tree-stack='{{repo.repo}} {{stack.name}}'
                    data-test-kiln-tree-line
                  >
                    <span class='kiln-side-tree-stack-name'>{{stack.name}}</span>
                    <span class='kiln-side-tree-meta'>{{stack.meta}}</span>
                  </LinkTo>
                {{/if}}
                <ul class='kiln-side-tree-prs'>
                  {{#each stack.rows key='member.pr.id' as |row|}}
                    <li>
                      <LinkTo
                        @route='pr'
                        @models={{row.models}}
                        class='kiln-side-tree-pr'
                        aria-current={{if (this.isCurrent row) 'page' 'false'}}
                        data-test-kiln-tree-line
                        data-test-kiln-tree-pr
                      >
                        <span class='kiln-side-tree-pos'>{{row.position}}</span>
                        <span class='kiln-side-tree-title'>#{{row.member.pr.number}}
                          {{row.member.pr.title}}</span>
                        {{#if row.signal}}
                          <span
                            class='kiln-side-tree-signal'
                            data-signal={{row.signal.kind}}
                            role='img'
                            aria-label={{row.signal.label}}
                            title={{row.signal.label}}
                          >{{row.signal.glyph}}</span>
                        {{/if}}
                      </LinkTo>
                    </li>
                  {{/each}}
                </ul>
              </div>
            {{/each}}
          </c.Content>
        </Collapsible>
      {{/each}}
    </div>
  </template>
}
