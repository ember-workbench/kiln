import Service, { service } from '@ember/service'
import { tracked } from '@glimmer/tracking'
import { waitForPromise } from '@ember/test-waiters'
import { waitFor } from '@switchyard-ts/core'
import { machine } from '@switchyard-ts/ember'
import {
  diffFiles,
  loadCommitFiles,
  loadJobLog,
  loadPr,
  loadPullFiles,
  loadSinceReview,
  PrLoad,
  PrLoadState,
  sinceReview,
  type DiffFile,
  type FrameCommit,
  type PrFrame,
  type PrRef,
  type PrRequest,
} from '@kiln/pr'
import type HostService from 'kiln/services/host'
import type StackListService from 'kiln/services/stack-list'

export type { PrRef } from '@kiln/pr'

/** What the frame offers for a pull request that the account cannot read (FR-9). */
export type Offer = { kind: 'account'; login: string } | { kind: 'install'; url: string }

export interface Problem {
  account: string
  offers: Offer[]
}

const sameRef = (a: PrRef | null, b: PrRef | null) =>
  a !== null && b !== null && a.owner === b.owner && a.repo === b.repo && a.number === b.number

const sinceKey = (frame: PrFrame) =>
  `${frame.pr.repo}#${frame.pr.number}@${frame.headOid}:${frame.reviewedOid}`

/** The files of a pull request at its head, or of one commit. */
const filesKey = (frame: PrFrame, commit: FrameCommit | null) =>
  commit === null
    ? `${frame.pr.repo}#${frame.pr.number}@${frame.headOid}`
    : `${frame.pr.repo}@${commit.oid}`

/** The files of a range, or the message of a read that failed. */
export type FilesRead = { files: DiffFile[] } | { error: string }

const refOf = (frame: PrFrame): PrRef => ({
  owner: frame.owner,
  repo: frame.name,
  number: frame.pr.number,
})

/**
 * The pull request of the PR frame (FR-9): one query for each pull request and account (NFR-6).
 * A change of tab reads nothing. The load is a Switchyard machine (rebuild FR-9): while the frame
 * reads another pull request, it keeps the last one and is busy, and a new open stops the old
 * read. The list gives the restack signal and the head branches, when it has them.
 */
export default class PrFrameService extends Service {
  @service declare host: HostService
  @service('stack-list') declare stackList: StackListService

  /** The load of the pull request. It stops when the service goes. */
  load = machine(
    this,
    new PrLoad<Offer[]>({
      read: (request, signal) => this.#read(request, signal),
      offers: request => this.#offers(request.account ?? ''),
    }),
  )

  /** The commits since the last review of the viewer, by pull request and head (FR-11). */
  @tracked since: Map<string, string[]> = new Map()
  /** The last lines of the log of each job that Kiln read, or the message of a failed read. */
  @tracked logs: Map<number, { lines: string[] } | { error: string }> = new Map()
  /** The files of each range that Kiln read (FR-12): the pull request, or one commit. */
  @tracked files: Map<string, FilesRead> = new Map()

  #comparing = new Set<string>()
  #reading = new Set<number>()
  #readingFiles = new Set<string>()

  /** The pull request that the route asks for. */
  get ref(): PrRef | null {
    return this.load.matches(PrLoadState.Empty) ? null : (this.load.request?.ref ?? null)
  }

  /** The last pull request that Kiln read. It can be another one while Kiln reads. */
  get frame(): PrFrame | null {
    return this.load.matches(PrLoadState.Empty) ? null : this.load.frame
  }

  /** The account cannot read the pull request of the route. */
  get problem(): Problem | null {
    if (!this.load.matches(PrLoadState.CannotRead)) return null
    return { account: this.load.request?.account ?? '', offers: this.load.offers ?? [] }
  }

  /** The message of a read that failed for another reason. */
  get error(): string | null {
    return this.load.matches(PrLoadState.Failed) ? this.load.error : null
  }

  get busy(): boolean {
    return this.load.matches(PrLoadState.Loading)
  }

  /** True when the frame shows the pull request of the route. */
  get current(): boolean {
    const frame = this.frame
    return frame !== null && sameRef(refOf(frame), this.ref)
  }

  /**
   * Shows a pull request. It reads it only when the frame does not have it, or does not read it
   * now, for this account. A new open stops the read of another pull request.
   */
  open(ref: PrRef): Promise<void> {
    const request: PrRequest = { ref, account: this.host.account }
    const now = this.load.request
    const same = now !== null && sameRef(now.ref, ref) && now.account === request.account
    if (same && (this.load.matches(PrLoadState.Shown) || this.load.matches(PrLoadState.Loading)))
      return Promise.resolve()
    this.load.open(request)
    return waitFor(this.load, load => !load.matches(PrLoadState.Loading)).then(() => {})
  }

  /** Reads the pull request of the frame again (Refresh). The frame stays until the answer. */
  refresh(): Promise<void> {
    if (!this.load.matches(PrLoadState.Shown)) return Promise.resolve()
    this.load.refresh()
    return waitFor(this.load, load => !load.matches(PrLoadState.Loading)).then(() => {})
  }

  async #read(request: PrRequest, signal: AbortSignal): Promise<PrFrame> {
    const { ref } = request
    const repo = `${ref.owner}/${ref.repo}`
    const fromList = this.stackList.memberOf(repo, ref.number)
    const { frame } = await loadPr(this.host.graphql, repo, ref.number, {
      heads: this.stackList.headsOf(repo),
      behindBy: fromList?.member.pr.behindBy ?? null,
      signal,
    })
    // The links, then the ladder of the Polish tab (FR-16). The list read the ladders of its pull
    // requests, so a pull request of the list needs no query (NFR-5).
    void this.stackList.readLadder(fromList?.member.pr ?? frame.pr)
    // The PRD pages of its plans, for the acceptance criteria of the plan panel.
    void this.stackList.readPlanPagesOf(fromList?.member.pr ?? frame.pr)
    return frame
  }

  /**
   * The desktop offers the other accounts of gh and of the app. The PWA has one account, and it
   * sees only the repos of the Kiln GitHub App: it links the page where the user installs it.
   */
  async #offers(account: string): Promise<Offer[]> {
    const others: Offer[] = this.host.accounts
      .filter(other => other.login !== account)
      .map(other => ({ kind: 'account', login: other.login }))
    const url = await this.host.installUrl()
    return url === null ? others : [...others, { kind: 'install', url }]
  }

  /**
   * The commits of the frame since the last review of the viewer, or null while Kiln compares
   * the patches of a restacked pull request (DEC-21). With no review, none.
   */
  sinceOf(frame: PrFrame): string[] | null {
    const since = sinceReview(frame)
    if (since.state === 'none') return []
    if (since.state === 'known') return since.oids
    return this.since.get(sinceKey(frame)) ?? null
  }

  /** Compares the patches of the commits, when a force push took out the reviewed commit. */
  compare = (frame: PrFrame): void => {
    const key = sinceKey(frame)
    if (sinceReview(frame).state !== 'patch-ids' || this.since.has(key) || this.#comparing.has(key))
      return
    this.#comparing.add(key)
    void waitForPromise(
      loadSinceReview(this.host.graphql, this.host.rest, frame)
        .then(oids => {
          this.since = new Map(this.since).set(key, oids)
        })
        // A failed compare shows no line: the commits stay in their order.
        .catch(() => {
          this.since = new Map(this.since).set(key, [])
        })
        .finally(() => this.#comparing.delete(key)),
    )
  }

  /** Reads the end of the log of a job, one time (FR-11). Only the desktop can (`jobLogs`). */
  readLog = (repo: string, jobId: number): void => {
    if (this.logs.has(jobId) || this.#reading.has(jobId)) return
    this.#reading.add(jobId)
    void waitForPromise(
      loadJobLog(this.host.rest, repo, jobId)
        .then(lines => ({ lines }))
        .catch((error: unknown) => ({
          error: error instanceof Error ? error.message : String(error),
        }))
        .then(log => {
          this.logs = new Map(this.logs).set(jobId, log)
          this.#reading.delete(jobId)
        }),
    )
  }

  /** The files of the range: all the changes, or one commit. Undefined until Kiln reads them. */
  filesOf(frame: PrFrame, commit: FrameCommit | null): FilesRead | undefined {
    return this.files.get(filesKey(frame, commit))
  }

  /**
   * Reads the files of the range with their patches, one time for each head (FR-12). The files
   * of a pull request come from pulls/list-files, and those of a commit from repos/get-commit.
   */
  readFiles = (frame: PrFrame, commit: FrameCommit | null): void => {
    const key = filesKey(frame, commit)
    if (this.files.has(key) || this.#readingFiles.has(key)) return
    this.#readingFiles.add(key)
    const read =
      commit === null
        ? loadPullFiles(this.host.rest, frame.pr.repo, frame.pr.number)
        : loadCommitFiles(this.host.rest, frame.pr.repo, commit.oid)
    void waitForPromise(
      read
        .then((entries): FilesRead => ({ files: diffFiles(entries) }))
        .catch((error: unknown): FilesRead => ({
          error: error instanceof Error ? error.message : String(error),
        }))
        .then(files => {
          this.files = new Map(this.files).set(key, files)
          this.#readingFiles.delete(key)
        }),
    )
  }

  /** Reads the files of a range again, after a read that failed. */
  retryFiles = (frame: PrFrame, commit: FrameCommit | null): void => {
    const files = new Map(this.files)
    files.delete(filesKey(frame, commit))
    this.files = files
    this.readFiles(frame, commit)
  }

  /** No pull request: after a sign-out, the frame of the old account goes. */
  clear(): void {
    this.load.clear()
    this.since = new Map()
    this.logs = new Map()
    this.files = new Map()
  }
}

declare module '@ember/service' {
  interface Registry {
    'pr-frame': PrFrameService
  }
}
