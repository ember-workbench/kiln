// The rows of the Tree view (board Stacks): a row for each group, then its pull requests, top
// first. The sidebar names the repos, so a group has no repo row over it. A single pull request
// has no group row: it is a row under a row of its repo.
import { GroupKind, type Group, type Member } from '@kiln/stacks'

export type TreeRow =
  | { kind: 'repo'; id: string; repo: string; count: number; group: Group; children: TreeRow[] }
  | { kind: 'group'; id: string; group: Group; children: TreeRow[] }
  | { kind: 'pr'; id: string; group: Group; member: Member }

export function treeRows(groups: Group[]): TreeRow[] {
  const rows: TreeRow[] = []
  const repos = new Map<string, Extract<TreeRow, { kind: 'repo' }>>()
  for (const group of groups) {
    const prs = group.members.map(member => prRow(group, member))
    if (group.kind !== GroupKind.Single) {
      rows.push({ kind: 'group', id: `group:${group.key}`, group, children: prs })
      continue
    }
    let repo = repos.get(group.repo)
    if (repo === undefined) {
      const id = `repo:${group.repo}`
      repo = {
        kind: 'repo',
        id,
        repo: group.repo,
        count: 0,
        group: { ...group, key: id },
        children: [],
      }
      repos.set(group.repo, repo)
      rows.push(repo)
    } else {
      // The group of a repo row has the single pull requests of each of its groups.
      const members = [...repo.group.members, ...group.members]
      repo.group = { ...repo.group, members, size: members.length, mergeLine: null }
    }
    repo.children.push(...prs)
    repo.count += group.members.length
  }
  return rows
}

/** The group of a row: its own group, or the single pull requests of a repo row. */
export const groupOfRow = (row: TreeRow): Group => row.group

function prRow(group: Group, member: Member): TreeRow {
  return { kind: 'pr', id: `pr:${member.pr.id}`, group, member }
}

export const childrenOf = (row: TreeRow): TreeRow[] | undefined =>
  row.kind === 'pr' ? undefined : row.children
