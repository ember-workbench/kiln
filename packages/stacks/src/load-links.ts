// Reads the knowledge base of each repo of the list (FR-7): one links query for the repos, then
// one more for the repos whose config puts the knowledge base in another folder. The query costs
// 1 point, and the cache reads a repo again only after 15 minutes (NFR-6).
import { linksQuery, readLinks, type LinksFiles, type LinksRepo } from '@kiln/github'
import { parseLinks, repoDocs, treeFolder, type RepoLinks } from './links.ts'
import type { GraphQLCall } from './load.ts'
import { liveryOfConfig } from './livery.ts'

const DEFAULT_FOLDER = 'docs'

function toRepo(nameWithOwner: string, folder: string): LinksRepo & { key: string } {
  const [owner = '', name = ''] = nameWithOwner.split('/')
  return { key: nameWithOwner, owner, name, folder }
}

/** The livery block of the config of the repo (FR-7 of the three-pane PRD), when it has one. */
function withLivery<T extends RepoLinks>(links: T, files: LinksFiles): T {
  const livery = liveryOfConfig(files.config?.text ?? null)
  return Object.keys(livery).length > 0 ? { ...links, livery } : links
}

function fromFiles(folder: string, files: LinksFiles | null): RepoLinks {
  if (files === null) return { state: 'error', message: 'GitHub did not give the repo.' }
  if (files.links === null) return withLivery({ state: 'none' }, files)
  return docsOf(folder, files, files.links)
}

function docsOf(
  folder: string,
  files: LinksFiles,
  file: NonNullable<LinksFiles['links']>,
): RepoLinks {
  if (file.truncated) return { state: 'error', message: 'links.json is too large to read.' }
  try {
    const links = parseLinks(file.text)
    const docs = repoDocs({
      folder,
      links,
      tree: files.tree?.text ?? null,
      config: files.config?.text ?? null,
    })
    return withLivery({ state: 'ok', docs }, files)
  } catch (error) {
    return { state: 'error', message: error instanceof Error ? error.message : String(error) }
  }
}

async function read(
  graphql: GraphQLCall,
  repos: (LinksRepo & { key: string })[],
): Promise<{ repo: LinksRepo & { key: string }; files: LinksFiles | null }[] | string> {
  const { query, variables } = linksQuery(repos)
  try {
    const answer = await graphql(query, variables)
    const files = readLinks(repos, answer.data as Parameters<typeof readLinks>[1])
    return repos.map((repo, i) => ({ repo, files: files[i] ?? null }))
  } catch (error) {
    return error instanceof Error ? error.message : String(error)
  }
}

/** The links of each repo, by owner/name. A read that fails gives an error for its repos. */
export async function loadLinks(
  graphql: GraphQLCall,
  repos: string[],
): Promise<Map<string, RepoLinks>> {
  const result = new Map<string, RepoLinks>()
  if (repos.length === 0) return result
  const again: (LinksRepo & { key: string })[] = []

  const first = await read(
    graphql,
    repos.map(repo => toRepo(repo, DEFAULT_FOLDER)),
  )
  if (typeof first === 'string') {
    for (const repo of repos) result.set(repo, { state: 'error', message: first })
    return result
  }
  for (const { repo, files } of first) {
    const folder = treeFolder(files?.config?.text ?? null)
    if (files !== null && folder !== DEFAULT_FOLDER) again.push(toRepo(repo.key, folder))
    else result.set(repo.key, fromFiles(DEFAULT_FOLDER, files))
  }

  if (again.length > 0) {
    const second = await read(graphql, again)
    for (const repo of again)
      result.set(
        repo.key,
        typeof second === 'string'
          ? { state: 'error', message: second }
          : fromFiles(repo.folder, second.find(r => r.repo.key === repo.key)?.files ?? null),
      )
  }
  return result
}

/** A repo whose read is older than this is read again. */
export const LINKS_MAX_AGE_MS = 15 * 60_000

/** The links of the repos, with the time of each read. */
export class LinksCache {
  #entries = new Map<string, { at: number; links: RepoLinks }>()

  /** The repos to read: new ones, ones older than 15 minutes, and ones whose read failed. */
  due(repos: string[], now: number): string[] {
    return repos.filter(repo => {
      const entry = this.#entries.get(repo)
      return !entry || entry.links.state === 'error' || now - entry.at >= LINKS_MAX_AGE_MS
    })
  }

  put(links: Map<string, RepoLinks>, now: number): void {
    for (const [repo, value] of links) this.#entries.set(repo, { at: now, links: value })
  }

  /** A copy of the links of each repo. */
  all(): Map<string, RepoLinks> {
    return new Map([...this.#entries].map(([repo, entry]) => [repo, entry.links]))
  }

  clear(): void {
    this.#entries.clear()
  }
}
