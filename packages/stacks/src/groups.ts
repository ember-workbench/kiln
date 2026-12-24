import type { PullRequest } from './model.ts'
import { isGreen, signalsOf, type Signals } from './signals.ts'
import { GroupKind } from './enums.ts'

export interface Member {
  pr: PullRequest
  signals: Signals
  green: boolean
  /** 0 at the bottom of the group. In a stack or a chain, the position minus 1. */
  depth: number
  /** The id of the pull request below this one, or null at the bottom. */
  parent: string | null
}

/** One row group of the list (the entity STACK_GROUP of the plan). */
export interface Group {
  kind: GroupKind
  key: string
  repo: string
  label: string
  /** The branch that the bottom pull request targets. */
  base: string
  /** The number of pull requests of a GitHub stack, else the number of members. */
  size: number
  /** Top first. In a tree, the root is last. */
  members: Member[]
  /** The number of the highest pull request that can merge with each one below it. */
  mergeLine: number | null
}

export const NO_STACK_DATA = 'GitHub sent no stack data. The groups come from the branches.'

/**
 * Groups the pull requests of one list (FR-5). A pull request of a GitHub stack goes into that
 * stack at its position. Other pull requests on the head branch of an open pull request make a
 * branch chain, or a tree at a fork. The rest are single. The groups keep the order of the list.
 */
export function groupPullRequests(prs: PullRequest[]): {
  groups: Group[]
  notice: string | null
} {
  const noStackData = prs.length > 0 && prs.every(pr => pr.stack === undefined)
  const { stacks, rest } = byStack(prs)
  const byFirst = new Map<string, Group>()
  for (const [key, members] of stacks) byFirst.set(members[0]!.id, stackGroup(key, members))
  for (const group of branchGroups(rest)) byFirst.set(firstIn(prs, group), group)

  const groups: Group[] = []
  for (const pr of prs) {
    const group = byFirst.get(pr.id)
    if (group) groups.push(group)
  }
  return { groups, notice: noStackData ? NO_STACK_DATA : null }
}

/** The pull requests of each GitHub stack, and the ones that are in no stack. */
function byStack(prs: PullRequest[]) {
  const stacks = new Map<string, PullRequest[]>()
  const rest: PullRequest[] = []
  for (const pr of prs) {
    if (!pr.stack) {
      rest.push(pr)
      continue
    }
    const key = `${pr.repo}#stack-${pr.stack.number}`
    stacks.set(key, [...(stacks.get(key) ?? []), pr])
  }
  return { stacks, rest }
}

function stackGroup(key: string, prs: PullRequest[]): Group {
  const bottomUp = [...prs].sort((a, b) => a.stack!.position - b.stack!.position)
  const first = bottomUp[0]!
  const { number, base, size } = first.stack!
  return linear({ kind: GroupKind.Stack, key, label: `Stack #${number}`, base, size }, bottomUp)
}

type Head = Pick<Group, 'kind' | 'key' | 'label' | 'base' | 'size'>

function linear(head: Head, bottomUp: PullRequest[]): Group {
  const members = bottomUp.map((pr, i) => member(pr, i, i === 0 ? null : bottomUp[i - 1]!.id))
  let mergeLine: number | null = null
  for (const m of members) {
    if (!m.green) break
    mergeLine = m.pr.number
  }
  return { ...head, repo: bottomUp[0]!.repo, members: members.reverse(), mergeLine }
}

function member(pr: PullRequest, depth: number, parent: string | null): Member {
  return { pr, signals: signalsOf(pr), green: isGreen(pr), depth, parent }
}

/** The pull request below each one, by id: the one whose head branch is its base. */
function parentsOf(prs: PullRequest[]): Map<string, PullRequest> {
  // A pull request of a fork has a head branch in another repo, so no other one is based on it,
  // and it is based on no other one.
  const own = prs.filter(pr => !pr.isCrossRepository)
  const byHead = new Map(own.map(pr => [`${pr.repo}:${pr.head}`, pr]))
  const below = (pr: PullRequest) => byHead.get(`${pr.repo}:${pr.base}`)
  // Two pull requests on the branches of each other (main into dev, and dev into main) have no
  // bottom. So a pull request of such a loop has no parent, and stays in the list.
  const inLoop = (pr: PullRequest) => {
    const seen = new Set<PullRequest>()
    let next = below(pr)
    while (next !== undefined && next !== pr && !seen.has(next)) {
      seen.add(next)
      next = below(next)
    }
    return next === pr
  }
  const parents = new Map<string, PullRequest>()
  for (const pr of own) {
    const parent = below(pr)
    if (parent && !inLoop(pr)) parents.set(pr.id, parent)
  }
  return parents
}

/** The group of the pull requests on one root. `all` has the root first. */
function groupOf(root: PullRequest, all: Member[], isChain: boolean): Group {
  const head = { key: `${root.repo}@${root.head}#${root.number}`, base: root.base }
  if (all.length === 1)
    return {
      ...head,
      kind: GroupKind.Single,
      repo: root.repo,
      label: `#${root.number}`,
      size: 1,
      members: all,
      mergeLine: all[0]!.green ? root.number : null,
    }
  if (isChain)
    return linear(
      { ...head, kind: GroupKind.Chain, label: 'Branch chain', size: all.length },
      all.map(m => m.pr),
    )
  return {
    ...head,
    kind: GroupKind.Tree,
    repo: root.repo,
    label: 'Branch tree',
    size: all.length,
    members: all.reverse(),
    mergeLine: null,
  }
}

/** The branch chains, the trees and the singles of the pull requests with no GitHub stack. */
function branchGroups(prs: PullRequest[]): Group[] {
  const parents = parentsOf(prs)
  const children = new Map<string, PullRequest[]>()
  for (const pr of prs) {
    const parent = parents.get(pr.id)
    if (parent) children.set(parent.id, [...(children.get(parent.id) ?? []), pr])
  }
  const childrenOf = (pr: PullRequest) => children.get(pr.id) ?? []
  return prs
    .filter(pr => !parents.has(pr.id))
    .map(root => {
      const all: Member[] = []
      const walk = (pr: PullRequest, depth: number, parent: string | null) => {
        all.push(member(pr, depth, parent))
        for (const child of childrenOf(pr)) walk(child, depth + 1, pr.id)
      }
      walk(root, 0, null)
      return groupOf(
        root,
        all,
        all.every(m => childrenOf(m.pr).length <= 1),
      )
    })
}

function firstIn(prs: PullRequest[], group: Group): string {
  const ids = new Set(group.members.map(m => m.pr.id))
  return prs.find(pr => ids.has(pr.id))!.id
}
