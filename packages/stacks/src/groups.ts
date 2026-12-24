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
  const stacks = new Map<string, PullRequest[]>()
  const rest: PullRequest[] = []
  for (const pr of prs) {
    if (!noStackData && pr.stack) {
      const key = `${pr.repo}#stack-${pr.stack.number}`
      stacks.set(key, [...(stacks.get(key) ?? []), pr])
    } else {
      rest.push(pr)
    }
  }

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

function stackGroup(key: string, prs: PullRequest[]): Group {
  const bottomUp = [...prs].sort((a, b) => a.stack!.position - b.stack!.position)
  const first = bottomUp[0]!
  return linear(
    GroupKind.Stack,
    key,
    `Stack #${first.stack!.number}`,
    first.stack!.base,
    first.stack!.size,
    bottomUp,
  )
}

function linear(
  kind: GroupKind,
  key: string,
  label: string,
  base: string,
  size: number,
  bottomUp: PullRequest[],
): Group {
  const members = bottomUp.map((pr, i) => member(pr, i, i === 0 ? null : bottomUp[i - 1]!.id))
  let mergeLine: number | null = null
  for (const m of members) {
    if (!m.green) break
    mergeLine = m.pr.number
  }
  return {
    kind,
    key,
    repo: bottomUp[0]!.repo,
    label,
    base,
    size,
    members: members.reverse(),
    mergeLine,
  }
}

function member(pr: PullRequest, depth: number, parent: string | null): Member {
  return { pr, signals: signalsOf(pr), green: isGreen(pr), depth, parent }
}

/** The branch chains, the trees and the singles of the pull requests with no GitHub stack. */
function branchGroups(prs: PullRequest[]): Group[] {
  // A pull request of a fork has a head branch in another repo, so no other one is based on it,
  // and it is based on no other one.
  const sameRepo = (pr: PullRequest) => !pr.isCrossRepository
  const byHead = new Map<string, PullRequest>()
  for (const pr of prs) if (sameRepo(pr)) byHead.set(`${pr.repo}:${pr.head}`, pr)
  const below = (pr: PullRequest) =>
    sameRepo(pr) ? (byHead.get(`${pr.repo}:${pr.base}`) ?? null) : null
  // Two pull requests on the branches of each other (main into dev, and dev into main) have no
  // bottom. So a pull request of such a loop has no parent, and stays in the list.
  const inLoop = (pr: PullRequest) => {
    const seen = new Set<PullRequest>()
    let next = below(pr)
    while (next !== null && next !== pr && !seen.has(next)) {
      seen.add(next)
      next = below(next)
    }
    return next === pr
  }
  const parentOf = (pr: PullRequest) => (inLoop(pr) ? null : below(pr))
  const children = new Map<string, PullRequest[]>()
  for (const pr of prs) {
    const parent = parentOf(pr)
    if (parent) children.set(parent.id, [...(children.get(parent.id) ?? []), pr])
  }

  const groups: Group[] = []
  for (const root of prs.filter(pr => parentOf(pr) === null)) {
    const all: Member[] = []
    const walk = (pr: PullRequest, depth: number, parent: string | null) => {
      all.push(member(pr, depth, parent))
      for (const child of children.get(pr.id) ?? []) walk(child, depth + 1, pr.id)
    }
    walk(root, 0, null)
    const key = `${root.repo}@${root.head}#${root.number}`
    if (all.length === 1) {
      groups.push({
        kind: GroupKind.Single,
        key,
        repo: root.repo,
        label: `#${root.number}`,
        base: root.base,
        size: 1,
        members: all,
        mergeLine: all[0]!.green ? root.number : null,
      })
    } else if (all.every(m => (children.get(m.pr.id) ?? []).length <= 1)) {
      groups.push(
        linear(
          GroupKind.Chain,
          key,
          'Branch chain',
          root.base,
          all.length,
          all.map(m => m.pr),
        ),
      )
    } else {
      groups.push({
        kind: GroupKind.Tree,
        key,
        repo: root.repo,
        label: 'Branch tree',
        base: root.base,
        size: all.length,
        members: all.reverse(),
        mergeLine: null,
      })
    }
  }
  return groups
}

function firstIn(prs: PullRequest[], group: Group): string {
  const ids = new Set(group.members.map(m => m.pr.id))
  return prs.find(pr => ids.has(pr.id))!.id
}
