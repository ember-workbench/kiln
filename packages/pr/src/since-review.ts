// The commits since your last review (FR-11, DEC-21). When the pull request still has the
// reviewed commit, they are the commits after it. When a force push took it out, Kiln compares
// patch IDs: a commit with the patch ID of a commit before the review is a restacked copy, and
// is not new. FW-2 checks the rule on real stacks before WI-4.
import { PR_HISTORY_QUERY, REST, type CommitAnswer, type PrHistoryData } from '@kiln/github'
import type { GraphQLPort, RestPort } from './load.ts'
import type { PrFrame } from './model.ts'

export type SinceReview =
  { state: 'none' } | { state: 'known'; oids: string[] } | { state: 'patch-ids'; reviewed: string }

/** What Kiln knows of the commits since the last review of the viewer, with no more call. */
export function sinceReview(frame: PrFrame): SinceReview {
  const reviewed = frame.reviewedOid
  if (reviewed === null) return { state: 'none' }
  const index = frame.commits.findIndex(commit => commit.oid === reviewed)
  if (index < 0) return { state: 'patch-ids', reviewed }
  return { state: 'known', oids: frame.commits.slice(index + 1).map(commit => commit.oid) }
}

export interface PatchFile {
  filename: string
  patch?: string
  status?: string
}

async function sha256(text: string): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('')
}

/**
 * The patch ID of a commit, as `git patch-id` makes it: the patch with no line number and no
 * white space, so the same change at other lines gives the same ID. A file with no patch counts
 * by its name and its status.
 */
export function patchId(files: PatchFile[]): Promise<string> {
  const text = [...files]
    .sort((a, b) => a.filename.localeCompare(b.filename))
    .map(file =>
      file.patch === undefined
        ? `${file.filename}:${file.status ?? ''}`
        : [
            `diff ${file.filename}`,
            ...file.patch
              .split('\n')
              .map(line => (line.startsWith('@@') ? '@@' : line.replace(/\s+/g, ''))),
          ].join('\n'),
    )
    .join('\n')
  return sha256(text)
}

/** Patch IDs by repo and SHA. A commit never changes, so the cache keeps each ID. */
const PATCH_IDS = new Map<string, Promise<string>>()

function patchIdOf(rest: RestPort, repo: string, sha: string): Promise<string> {
  const key = `${repo}@${sha}`
  let id = PATCH_IDS.get(key)
  if (id === undefined) {
    const [owner = '', name = ''] = repo.split('/')
    id = rest(REST.commit.method, REST.commit.path(owner, name, sha), {}).then(answer =>
      patchId((answer.data as CommitAnswer).files ?? []),
    )
    id.catch(() => PATCH_IDS.delete(key))
    PATCH_IDS.set(key, id)
  }
  return id
}

/** The commits of the pull request whose patch was not in the history of the reviewed commit. */
export async function loadSinceReview(
  graphql: GraphQLPort,
  rest: RestPort,
  frame: PrFrame,
): Promise<string[]> {
  const since = sinceReview(frame)
  if (since.state === 'none') return []
  if (since.state === 'known') return since.oids
  const repo = `${frame.owner}/${frame.name}`
  const answer = await graphql(PR_HISTORY_QUERY, {
    owner: frame.owner,
    name: frame.name,
    oid: since.reviewed,
    first: frame.commits.length + 10,
  })
  const history = (answer.data as PrHistoryData).repository?.object?.history?.nodes ?? []
  const old = new Set(await Promise.all(history.map(commit => patchIdOf(rest, repo, commit.oid))))
  const current = await Promise.all(
    frame.commits.map(async commit => ({
      oid: commit.oid,
      id: await patchIdOf(rest, repo, commit.oid),
    })),
  )
  return current.filter(commit => !old.has(commit.id)).map(commit => commit.oid)
}
