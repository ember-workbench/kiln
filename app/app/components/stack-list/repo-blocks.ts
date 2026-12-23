import type { Group } from '@kiln/stacks'

/** The groups of one repo, in the order of the list, for the Cards and the Graph views. */
export interface RepoBlock {
  repo: string
  groups: Group[]
  /** The pull requests of all the groups of the repo. */
  count: number
}

/** One block for each repo (board Stacks has one header for each repo), in the order of the list. */
export function repoBlocks(groups: Group[]): RepoBlock[] {
  const blocks = new Map<string, RepoBlock>()
  for (const group of groups) {
    const block = blocks.get(group.repo) ?? { repo: group.repo, groups: [], count: 0 }
    block.groups.push(group)
    block.count += group.members.length
    blocks.set(group.repo, block)
  }
  return [...blocks.values()]
}
