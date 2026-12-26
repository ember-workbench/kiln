// The polish ladder of each pull request (FR-13, NFR-5 and NFR-6 of the ladders and insights PRD).
// Kiln reads tree.json at the head commit of each pull request of a stack, with one ladders
// query, and finds the ladder of the branch in its artifacts. A head commit never changes, so the
// cache keeps each read of a head commit and folder for the session, in memory only.
import {
  defineValue,
  entries,
  httpsUrl,
  laddersQuery,
  list,
  nodes,
  num,
  one,
  orMissing,
  orNull,
  readLadders,
  readValue,
  text,
  type LadderItem,
  type Read,
} from '@kiln/github'
import type { GraphQLCall } from './load.ts'
import type { PullRequest } from './model.ts'

/**
 * One polish round. Only the fields that Kiln reads: the shape is Rung of
 * packages/cli/src/tree/core.ts of skillsaw.
 */
export interface Rung {
  round: number
  rounds: number | undefined
  date: string
  author: string
  /** The claude.ai link of the report, or the page key of the report page. */
  url: string
  /** The short SHA of the head after the round. */
  head: string
  /** The health before and after the round. */
  health: (number | null)[]
  /** The count of the open findings by severity. */
  open: Record<string, number>
  /** A short copy of each finding of the round. An older rung has none: undefined, not []. */
  findings: RungFinding[] | undefined
  /**
   * The review level of the round (`low`, `medium` or `high`, the `level` of polish-once). The
   * joined design shows it. shortcut: skillsaw does not write it yet; a rung with none shows no level.
   */
  level: string | undefined
}

/** One finding of a rung: RungFinding of packages/cli/src/tree/core.ts of skillsaw. */
export interface RungFinding {
  pass: string
  severity: string
  /** A metric ID, for example `CQ-CC`. */
  id: string | undefined
  file: string
  line: number | undefined
  /** fixed, accepted or not-fixed. */
  state: string
  finding: string
}

/** The rungs of one branch: Ladder of packages/cli/src/tree/core.ts of skillsaw. */
export interface Ladder {
  title: string
  branch: string
  pr: number | undefined
  prUrl: string | undefined
  state: string
  rungs: Rung[]
}

const RungFindingValue = defineValue<RungFinding>('rung-finding', {
  pass: text(),
  severity: text(),
  id: orMissing(text()),
  file: text(),
  line: orMissing(num()),
  state: text(),
  finding: text(),
})

const RungValue = defineValue<Rung>('rung', {
  round: num(),
  rounds: orMissing(num()),
  date: text(),
  author: text(),
  url: text(),
  head: text(),
  health: list(orNull(num())),
  open: entries(num()),
  // A bad finding drops, and the rung stays.
  findings: orMissing(nodes(one(RungFindingValue))),
  level: orMissing(text()),
})

const LadderValue = defineValue<Ladder>('ladder', {
  title: text(),
  branch: text(),
  pr: orMissing(num()),
  prUrl: orMissing(httpsUrl()),
  state: text(),
  rungs: nodes(one(RungValue)),
})

/** The ladders of tree.json. Kiln drops a bad ladder or a bad rung, and reads the others. */
export const TreeLaddersValue = defineValue<{ artifacts: Record<string, Ladder> | undefined }>(
  'tree-ladders',
  { artifacts: orMissing(entries(one(LadderValue))) },
)

type Ladders = Read<Record<string, Ladder>>

/** The ladders in the text of tree.json, or null when the file is missing or is not a tree. */
function laddersOf(tree: string | null): Ladders | null {
  if (tree === null) return null
  try {
    return readValue(TreeLaddersValue, JSON.parse(tree)).value.artifacts ?? null
  } catch {
    return null
  }
}

/** The ladder of a branch. With two ladders of one branch, the open one wins. */
function pick(ladders: Ladders | null, branch: string): Read<Ladder> | null {
  const found = Object.values(ladders ?? {}).filter(l => l.branch === branch)
  return found.find(l => l.state === 'open') ?? found[0] ?? null
}

/**
 * The ladder of a branch in the text of tree.json, or null. A file that is not a tree gives null,
 * not an error (FR-13). With two ladders of one branch, the open one wins.
 */
export function ladderOf(tree: string | null, branch: string): Read<Ladder> | null {
  return pick(laddersOf(tree), branch)
}

const DEFAULT_FOLDER = 'docs'

/**
 * The ladders of each tree.json that Kiln read in this session, by repo, head commit and folder.
 * Two pull requests can have one head commit, so the cache keeps the ladders of all branches, and
 * loadLadders picks the branch of each pull request. Memory only (NFR-6).
 */
export class LaddersCache {
  #byFile = new Map<string, Ladders | null>()

  static key(pr: PullRequest, folder: string): string {
    return `${pr.repo}@${pr.headOid}:${folder}`
  }

  has(key: string): boolean {
    return this.#byFile.has(key)
  }

  get(key: string): Ladders | null {
    return this.#byFile.get(key) ?? null
  }

  put(key: string, ladders: Ladders | null): void {
    this.#byFile.set(key, ladders)
  }

  clear(): void {
    this.#byFile.clear()
  }
}

function ladderItem(key: string, pr: PullRequest, folder: string): LadderItem {
  const [owner = '', repo = ''] = pr.repo.split('/')
  return { key, owner, repo, oid: pr.headOid, folder }
}

/** Reads the tree.json of each item with one query, and puts its ladders in the cache. */
async function readTrees(
  graphql: GraphQLCall,
  items: LadderItem[],
  cache: LaddersCache,
): Promise<void> {
  const { query, variables } = laddersQuery(items)
  const answer = await graphql(query, variables)
  const trees = readLadders(items, answer.data as Parameters<typeof readLadders>[1])
  for (const { key } of items) {
    const file = trees.get(key) ?? null
    // A cut file is not valid JSON, so it has no ladder.
    cache.put(key, file === null || file.truncated ? null : laddersOf(file.text))
  }
}

/**
 * The ladder of each pull request of one stack, by node id: one ladders query for the files that
 * the cache does not have, and no query when it has each one (NFR-5). Pull requests with one head
 * commit share one read. A fork gives null, because its head commit is not in the repo of the
 * base. A failed query throws, and the cache keeps nothing of it.
 */
export async function loadLadders(
  graphql: GraphQLCall,
  prs: readonly PullRequest[],
  cache: LaddersCache,
  folderOf: (repo: string) => string = () => DEFAULT_FOLDER,
): Promise<Map<string, Read<Ladder> | null>> {
  const own = prs.filter(pr => !pr.isCrossRepository)
  const keyOf = new Map(own.map(pr => [pr.id, LaddersCache.key(pr, folderOf(pr.repo))]))
  const due = new Map<string, LadderItem>()
  for (const pr of own) {
    const key = keyOf.get(pr.id)!
    if (cache.has(key) || due.has(key)) continue
    due.set(key, ladderItem(key, pr, folderOf(pr.repo)))
  }
  if (due.size > 0) await readTrees(graphql, [...due.values()], cache)
  return new Map(
    prs.map(pr => {
      const key = keyOf.get(pr.id)
      return [pr.id, key === undefined ? null : pick(cache.get(key), pr.head)]
    }),
  )
}
