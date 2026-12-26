// The REST calls of Kiln. tests/rest.test.ts checks each path, method, status and field against
// the description of @octokit/openapi 24.0.0 (FW-1). The documentation of each call is next to it.
import { Method } from './enums.ts'

export interface RestCall<Args extends unknown[]> {
  method: Method
  /** The path as the description has it. */
  template: string
  /** The status of the answer that Kiln reads. */
  status: number
  /** The fields that Kiln reads, by schema of the description. */
  reads: Record<string, string[]>
  path: (...args: Args) => string
}

const e = encodeURIComponent

/** A changed file of a pull request, a commit or a compare (the schema `diff-entry`). */
export interface DiffEntry {
  filename: string
  status: 'added' | 'removed' | 'modified' | 'renamed' | 'copied' | 'changed' | 'unchanged'
  additions: number
  deletions: number
  /** No patch for a binary file, or for a file that is too large. */
  patch?: string
  previous_filename?: string
  blob_url: string
}

export const REST = {
  /**
   * The installs of the Kiln GitHub App that the user can see, 100 on a page (Connections).
   * https://docs.github.com/rest/apps/installations#list-app-installations-accessible-to-the-user-access-token
   */
  userInstallations: {
    method: Method.Get,
    template: '/user/installations',
    status: 200,
    reads: {
      installation: ['id', 'account', 'target_type', 'repository_selection', 'created_at'],
      'simple-user': ['login'],
    },
    path: (page: number) => `/user/installations?per_page=100&page=${page}`,
  } satisfies RestCall<[number]>,

  /**
   * The repositories of one install that the user can see. Kiln reads only `total_count`, so it
   * asks for one repository.
   * https://docs.github.com/rest/apps/installations#list-repositories-accessible-to-the-user-access-token
   */
  installationRepositories: {
    method: Method.Get,
    template: '/user/installations/{installation_id}/repositories',
    status: 200,
    reads: {},
    path: (installationId: number) =>
      `/user/installations/${installationId}/repositories?per_page=1`,
  } satisfies RestCall<[number]>,

  /**
   * The files of a pull request, with their patches, 100 on a page (3,000 at most).
   * https://docs.github.com/rest/pulls/pulls#list-pull-requests-files
   */
  pullFiles: {
    method: Method.Get,
    template: '/repos/{owner}/{repo}/pulls/{pull_number}/files',
    status: 200,
    reads: {
      'diff-entry': [
        'filename',
        'status',
        'additions',
        'deletions',
        'patch',
        'previous_filename',
        'blob_url',
      ],
    },
    path: (owner: string, repo: string, number: number, page: number) =>
      `/repos/${e(owner)}/${e(repo)}/pulls/${number}/files?per_page=100&page=${page}`,
  } satisfies RestCall<[string, string, number, number]>,

  /**
   * One commit, with its files and their patches: Files changed at one commit (FR-11), and the
   * patch ID of a commit (DEC-21).
   * https://docs.github.com/rest/commits/commits#get-a-commit
   */
  commit: {
    method: Method.Get,
    template: '/repos/{owner}/{repo}/commits/{ref}',
    status: 200,
    reads: { commit: ['sha', 'files'], 'diff-entry': ['filename', 'patch'] },
    path: (owner: string, repo: string, sha: string) =>
      `/repos/${e(owner)}/${e(repo)}/commits/${e(sha)}`,
  } satisfies RestCall<[string, string, string]>,

  /**
   * The log of one job, as plain text. GitHub answers 302 with the address of the file, and
   * `fetch` follows it. The id of a job is the id of its check run: in the example `job` of the
   * description, the job 399444496 has the check_run_url `.../check-runs/399444496`.
   * https://docs.github.com/rest/actions/workflow-jobs#download-job-logs-for-a-workflow-run
   */
  jobLog: {
    method: Method.Get,
    template: '/repos/{owner}/{repo}/actions/jobs/{job_id}/logs',
    status: 302,
    reads: {},
    path: (owner: string, repo: string, jobId: number) =>
      `/repos/${e(owner)}/${e(repo)}/actions/jobs/${jobId}/logs`,
  } satisfies RestCall<[string, string, number]>,

  /**
   * Two commits: the head of the last polish round and the head of the pull request (FR-15 of
   * the ladders and insights PRD). Spike FW-4: GitHub accepts the short SHA of a rung, and a SHA
   * that it cannot find gives 404. One commit on a page keeps the answer small.
   * https://docs.github.com/rest/commits/commits#compare-two-commits
   */
  compare: {
    method: Method.Get,
    template: '/repos/{owner}/{repo}/compare/{basehead}',
    status: 200,
    reads: { 'commit-comparison': ['status', 'ahead_by'] },
    path: (owner: string, repo: string, base: string, head: string) =>
      `/repos/${e(owner)}/${e(repo)}/compare/${e(base)}...${e(head)}?per_page=1`,
  } satisfies RestCall<[string, string, string, string]>,

  /**
   * Merges a pull request (Kiln plan WI-6, three-pane plan TP-9). Kiln sends the head SHA that it
   * shows, so GitHub refuses the merge (409) when the head moved. The default merge method of the
   * repo applies. https://docs.github.com/rest/pulls/pulls#merge-a-pull-request
   */
  merge: {
    method: Method.Put,
    template: '/repos/{owner}/{repo}/pulls/{pull_number}/merge',
    status: 200,
    reads: { 'pull-request-merge-result': ['sha', 'merged', 'message'] },
    path: (owner: string, repo: string, number: number) =>
      `/repos/${e(owner)}/${e(repo)}/pulls/${number}/merge`,
  } satisfies RestCall<[string, string, number]>,
} as const

/** The answer of `REST.merge`. */
export interface MergeAnswer {
  sha: string
  merged: boolean
  message: string
}

/** The answer of `REST.compare`: where the head is from the base. */
export interface CompareAnswer {
  status: 'diverged' | 'ahead' | 'behind' | 'identical'
  ahead_by: number
}

/** The answer of `REST.commit`. */
export interface CommitAnswer {
  sha: string
  files?: DiffEntry[]
}
