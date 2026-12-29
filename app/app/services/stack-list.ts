import Service, { service } from '@ember/service'
import type Owner from '@ember/owner'
import { registerDestructor } from '@ember/destroyable'
import { tracked } from '@glimmer/tracking'
import { waitForPromise } from '@ember/test-waiters'
import type RouterService from '@ember/routing/router-service'
import {
  CompareCache,
  LaddersCache,
  createRefresher,
  GroupKind,
  type GraphQLCall,
  knownKeys,
  LinksCache,
  loadLinks,
  loadList,
  loadLadders,
  loadPolish,
  insightHint,
  insightRows,
  newInsights,
  planLines,
  prLinks,
  type Group,
  type InsightHint,
  type InsightRow,
  type Ladder,
  type LoadedList,
  type Member,
  type PlanLine,
  type PolishSignal,
  type PrLinks,
  type PullRequest,
  type Refresher,
  type RepoLinks,
  withPolish,
} from '@kiln/stacks'
import { toast } from '@ember-joinery/ember'
import {
  FIRST_LIST_QUERY,
  GitHubError,
  GitHubErrorKind,
  Method,
  REST,
  insightStatesQuery,
  pageQuery,
  readInsightStates,
  readPage,
  type ListKind,
  type PrState,
  type Read,
} from '@kiln/github'
import { JobState, loadPr } from '@kiln/pr'
import { ListLoad, LoadState } from '@kiln/host'
import type { CachedAnswer, CachedList } from '@kiln/web'
import { machine } from '@switchyard-ts/ember'
import { parsePrdPage, type PrdCards } from 'kiln/prd-page'
import type ClockService from 'kiln/services/clock'
import type HostService from 'kiln/services/host'
import type PreferencesService from 'kiln/services/preferences'

/** The read of the report page of a polish round: its HTML, or the message of a read that failed. */
export type ReportRead = { text: string; message: null } | { text: null; message: string }

/** The read of a PRD page: its cards, or the message of a read that gave none (FR-18). */
export type PrdRead = { cards: PrdCards; message: null } | { cards: null; message: string }

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error)

// Each read of the frame writes the ladder again, so the key has no head commit.
const ladderKey = (pr: { repo: string; number: number }) => `${pr.repo}#${pr.number}`

/**
 * The Created list of the account, and its refresh (FR-5): when the window gets the focus, each
 * 60 seconds while the page is visible, and with Refresh. A read that fails keeps the last list.
 * After the list, the links of its repos (FR-7): a repo is read again after 15 minutes, or with
 * Refresh (NFR-6). After the links, the polish ladders of the pull requests (FR-14, FR-15).
 */
export default class StackListService extends Service {
  @service declare host: HostService
  @service declare clock: ClockService
  @service declare router: RouterService
  @service declare preferences: PreferencesService

  /** The list that the page reads: Created, or Review requests (FR-20). */
  @tracked kind: ListKind = 'created'

  /**
   * The load of the list: one statechart with the states Empty, Cached, Loading, Loaded and
   * Failed (boards Loading A and Loading B). The machine stops when the service goes.
   */
  readonly loading = machine(this, new ListLoad<LoadedList>())

  // The templates read these copies of the machine. The machine lives in `@kiln/host`, so its
  // fields are not tracked, and each transition copies them here.
  /** The state of the load. */
  @tracked loadState: LoadState = LoadState.Empty
  /** The list that shows: from GitHub, or the last list of the account from the cache. */
  @tracked list: LoadedList | null = null
  /** The Created list while another list shows: the sidebar tree always has it (board Sidebar). */
  @tracked createdList: LoadedList | null = null
  /** The message of the last read that failed, or null. */
  @tracked error: string | null = null
  /** The time of the list that shows, in ms: when GitHub gave it. */
  @tracked updatedAt: number | null = null
  /** The time of the list that the last read replaced, or null after a first read. */
  @tracked replacedAt: number | null = null

  constructor(owner: Owner) {
    super(owner)
    const stop = this.loading.subscribe(load => {
      this.loadState = load.state
      this.list = load.list
      this.error = load.error
      this.updatedAt = load.at
      this.replacedAt = load.replaced
    })
    registerDestructor(this, stop)
  }

  /** The repo that the repo picker of the bar picked (owner/name), or null. */
  @tracked repo: string | null = null

  /** The reads of links that run now: the plans of the Story stick wait for them. */
  @tracked linksReading = 0

  /** The links of each repo of the list, by owner/name. */
  @tracked repoLinks: Map<string, RepoLinks> = new Map()
  /** The pull request of the links dialog, or null. */
  @tracked linksOpen: { member: Member; group: Group } | null = null

  #refresher: Refresher | null = null
  #unlisten: (() => void) | null = null
  #links = new LinksCache()
  #ladders = new LaddersCache()
  #compares = new CompareCache()
  /** The ladder of each pull request that the PR frame read, by repo and number (FR-16). */
  @tracked frameLadders: Map<string, Read<Ladder> | null> = new Map()
  /** The live state of each recorded open insight pull request, by repo (FR-23). */
  @tracked insightStates: Map<string, ReadonlyMap<number, PrState>> = new Map()
  /** The PRD pages that the stack page read, by repo and path. In memory only (NFR-8 of Kiln). */
  @tracked prdPages: Map<string, PrdRead> = new Map()
  /** The keys of the PRD pages whose read threw. The next visit reads them again. */
  #failedPages = new Set<string>()
  /** The polish signal of each pull request, by node id. */
  #polish = new Map<string, PolishSignal>()
  /** Refresh reads the links again, with the list. */
  #forceLinks = false

  /** The count of clears: a read that started before the last clear changes nothing. */
  #generation = 0

  /** No list: the read that runs is stale, and the load goes back to Empty. */
  #reset(): void {
    this.#generation++
    this.#reading = null
    this.loading.clear()
  }

  /** The read in progress, by account and list, so a second caller waits for it (NFR-6). */
  #reading: { key: string; read: Promise<void> } | null = null

  /**
   * Reads the list of the account. An answer for an account that is not current is dropped. A
   * call while the same list reads waits for that read, unless Refresh asks for a new one.
   */
  load = (): Promise<void> => {
    const key = `${this.host.account}|${this.kind}`
    const reading = this.#reading
    if (reading?.key === key) {
      if (!this.#forceLinks) return reading.read
      // Refresh while a read runs: a new read, and the answer of the old one changes nothing.
      this.#generation++
    }
    const read = this.#load().finally(() => {
      if (this.#reading?.read === read) this.#reading = null
    })
    this.#reading = { key, read }
    return read
  }

  async #load(): Promise<void> {
    const account = this.host.account
    const kind = this.kind
    const generation = this.#generation
    // A clear, another account or another list since the start: this read changes nothing.
    const stale = () =>
      generation !== this.#generation || account !== this.host.account || kind !== this.kind
    const forceLinks = this.#forceLinks
    this.#forceLinks = false
    // A repeat visit: the last list of the account shows at once (board Loading B).
    if (this.loadState === LoadState.Empty) await waitForPromise(this.#restore(account, kind))
    if (stale()) return
    // The chips and the plans of the cached list: the links of its repos, read again after 15
    // minutes (FR-7), while the update runs.
    if (this.loadState === LoadState.Cached)
      void waitForPromise(this.#readLinks(account, false)).catch(() => undefined)
    if (this.loading.can.read) this.loading.read()
    else this.loading.refresh()
    try {
      const answers: CachedAnswer[] = []
      // A first visit has no list to show, so its first rows come before the full list.
      const showFirstRows = (rows: LoadedList) => {
        if (!stale() && this.loading.can.firstRows) this.loading.firstRows(rows)
      }
      const list = await waitForPromise(
        loadList(
          this.#recorded(answers),
          kind,
          this.loading.list === null ? showFirstRows : undefined,
        ),
      )
      if (stale()) return
      const at = this.#now()
      // The last polish signals stay on the rows until the next read of the ladders.
      this.refreshed = forceLinks
      this.loading.done({ ...list, groups: withPolish(list.groups, this.#polish) }, at)
      await waitForPromise(this.#keep(account, kind, { at, answers }))
    } catch (error) {
      if (!stale()) await this.#failed(account, error)
      return
    }
    if (kind !== 'created' && this.createdList === null) await this.#readCreated(account)
    await waitForPromise(this.#readLinks(account, forceLinks))
    await waitForPromise(this.#readPolish(account))
  }

  async #failed(account: string | null, error: unknown): Promise<void> {
    // GitHub refused the token or the access: the last lists of the account must not show.
    if (error instanceof GitHubError && error.kind === GitHubErrorKind.Auth && account !== null)
      await waitForPromise(this.#forget(account))
    this.loading.fail(messageOf(error))
  }

  /**
   * True while Kiln reads the list for the first time: an account, no list and no error yet. The
   * three panes then show skeleton bars (board Loading A).
   */
  get firstRead(): boolean {
    const state = this.loadState
    return (
      this.host.ready &&
      this.list === null &&
      (state === LoadState.Empty || state === LoadState.Loading)
    )
  }

  /**
   * True when the full list that shows came from GitHub in this session, not from the cache. The
   * first rows are not a full list. A route that does work on the list once reads it first when it
   * is not fresh.
   */
  get fresh(): boolean {
    const state = this.loadState
    return (
      this.updatedAt !== null &&
      !this.loading.cached &&
      (state === LoadState.Loaded || state === LoadState.Failed)
    )
  }

  /** True while the plans of the Story stick wait for the list or for the links of its repos. */
  get plansLoading(): boolean {
    return this.firstRead || (this.repoLinks.size === 0 && (this.updating || this.linksReading > 0))
  }

  /** True while a list shows that Kiln updates: the bar under the toolbar (board Loading B). */
  get updating(): boolean {
    const state = this.loadState
    return (state === LoadState.Cached || state === LoadState.Loading) && this.list !== null
  }

  /** True when Refresh asked for the last read: the user gets an answer to the click. */
  @tracked refreshed = false

  /**
   * True when an update replaced the list of the cache (board Loading B), or when Refresh read the
   * list: "Updated just now", until the next read of the timer.
   */
  get justUpdated(): boolean {
    return this.loadState === LoadState.Loaded && (this.replacedAt !== null || this.refreshed)
  }

  #now(): number {
    return this.clock.clock.now()
  }

  /** The GraphQL call of the account, which keeps each answer for the cache. */
  #recorded(answers: CachedAnswer[]): GraphQLCall {
    return async (query, variables) => {
      const answer = await this.host.graphql(query, variables)
      // The replay of the cache asks for the full list only.
      if (query !== FIRST_LIST_QUERY) answers.push({ query, variables, answer })
      return answer
    }
  }

  /**
   * Shows the last list of the account from the cache (board Loading B). The cached answers read
   * through the same strict values as an answer of GitHub, so a bad list shows nothing.
   */
  async #restore(account: string | null, kind: ListKind): Promise<void> {
    const cache = this.host.listCache
    if (cache === null || account === null) return
    try {
      const cached = await cache.get(account, kind, this.#now())
      if (cached === null) return
      const replay: GraphQLCall = async (query, variables) => {
        const key = JSON.stringify(variables)
        const hit = cached.answers.find(
          a => a.query === query && JSON.stringify(a.variables) === key,
        )
        if (hit === undefined) throw new Error('The cache has no answer for this query.')
        return hit.answer
      }
      const list = await loadList(replay, kind)
      if (account !== this.host.account || kind !== this.kind || list.login !== account) return
      this.loading.fromCache({ ...list, groups: withPolish(list.groups, this.#polish) }, cached.at)
    } catch {
      // A list that does not read shows nothing: the read of GitHub follows.
    }
  }

  /** Keeps the answers of the list for the next visit. A cache that fails changes nothing. */
  async #keep(account: string | null, kind: ListKind, list: CachedList): Promise<void> {
    const cache = this.host.listCache
    // After Sign out, a read that ends late keeps nothing.
    if (cache === null || account === null || this.host.isSignedOut(account)) return
    if (account !== this.host.account) return
    try {
      await cache.put(account, kind, list)
    } catch {
      // IndexedDB is blocked or full: the next visit reads GitHub first.
    }
  }

  /** Deletes the last lists of the account. A cache that fails changes nothing. */
  async #forget(account: string): Promise<void> {
    try {
      await this.host.listCache?.forget(account)
    } catch {
      // IndexedDB is blocked: the next read tries again.
    }
  }

  /** The stacks of the user: the list of the sidebar tree on each list (board Sidebar). */
  get created(): LoadedList | null {
    return this.kind === 'created' ? this.list : this.createdList
  }

  /** Reads the Created list once, while another list shows. A failed read leaves no tree. */
  async #readCreated(account: string | null): Promise<void> {
    try {
      const list = await waitForPromise(loadList(this.host.graphql, 'created'))
      if (account !== this.host.account) return
      this.createdList = { ...list, groups: withPolish(list.groups, this.#polish) }
    } catch {
      // The tree stays empty; the next load tries again.
    }
  }

  /**
   * The polish signal of each pull request of a repo with a knowledge base (FR-14, FR-15): one
   * ladders query, then one compare call for each ladder. The caches keep each head commit.
   * shortcut: a repo with no links.json on its default branch gets no ladder read; read each repo
   * when a ladder can come before the knowledge base.
   */
  async #readPolish(account: string | null): Promise<void> {
    const list = this.list
    if (list === null) return
    const folders = new Map<string, string>()
    for (const [repo, links] of this.repoLinks)
      if (links.state === 'ok') folders.set(repo, links.docs.folder)
    const prs = list.groups
      .flatMap(group => group.members.map(member => member.pr))
      .filter(pr => folders.has(pr.repo))
    if (prs.length === 0) return
    const polish = await loadPolish(
      this.host.graphql,
      this.host.rest,
      prs,
      this.#ladders,
      this.#compares,
      repo => folders.get(repo)!,
    )
    if (account !== this.host.account || this.list === null) return
    this.#polish = polish
    this.loading.update({ ...this.list, groups: withPolish(this.list.groups, polish) })
  }

  /** Reads the links of the repos that are new, old, or failed. A failed read shows no chip. */
  async #readLinks(account: string | null, force: boolean): Promise<void> {
    // The repos of the sidebar tree too: the Tracker group counts the plans of their links.
    const groups = [...(this.list?.groups ?? []), ...(this.createdList?.groups ?? [])]
    const repos = [...new Set(groups.map(group => group.repo))]
    await this.#readLinksOf(repos, account, force)
  }

  /**
   * The links of the repo of a pull request that the PR frame shows (FR-7 in the plan panel),
   * when the list did not read them. A repo is read again after 15 minutes, as in the list.
   */
  ensureLinks = (repo: string): Promise<void> =>
    waitForPromise(this.#readLinksOf([repo], this.host.account, false))

  async #readLinksOf(repos: string[], account: string | null, force: boolean): Promise<void> {
    const now = this.clock.clock.now()
    const due = force ? repos : this.#links.due(repos, now)
    if (due.length === 0) return
    this.linksReading++
    let read: Awaited<ReturnType<typeof loadLinks>>
    try {
      read = await loadLinks(this.host.graphql, due)
    } finally {
      this.linksReading--
    }
    if (account !== this.host.account) return
    this.#links.put(read, now)
    this.repoLinks = this.#links.all()
  }

  /**
   * Reads the ladder of the pull request of the PR frame (FR-16 of the ladders and insights PRD),
   * after the links of its repo. The cache of the list keeps each head commit, so the read of a
   * pull request of the list makes no query. A repo with no knowledge base has no ladder.
   */
  readLadder = (pr: PullRequest): Promise<void> =>
    waitForPromise(
      (async () => {
        const account = this.host.account
        await this.ensureLinks(pr.repo)
        const links = this.repoLinks.get(pr.repo)
        let ladder: Read<Ladder> | null = null
        if (links?.state === 'ok') {
          try {
            const found = await loadLadders(
              this.host.graphql,
              [pr],
              this.#ladders,
              () => links.docs.folder,
            )
            ladder = found.get(pr.id) ?? null
          } catch {
            // FR-13: a failed read shows no ladder and no error.
          }
        }
        if (account !== this.host.account) return
        this.frameLadders = new Map(this.frameLadders).set(ladderKey(pr), ladder)
      })(),
    )

  /** The ladder of a pull request that the PR frame read, or null. */
  ladderOf = (pr: PullRequest): Read<Ladder> | null => this.frameLadders.get(ladderKey(pr)) ?? null

  /** The Coder insights hint of a pull request (FR-24), or null. */
  insightOf = (pr: PullRequest): InsightHint | null => {
    const links = this.repoLinks.get(pr.repo)
    return links?.state === 'ok' ? insightHint(links.docs.links, pr.number) : null
  }

  /**
   * The Coder insights groups of a repo, with the live state (FR-23, DEC-13): the groups of
   * links.json, with the open insight pull requests of the list and the live states on top.
   */
  insightsOf = (repo: string): InsightRow[] => this.#insightRows(repo, this.insightStates.get(repo))

  #insightRows(repo: string, states?: ReadonlyMap<number, PrState>): InsightRow[] {
    const links = this.repoLinks.get(repo)
    const prs = this.list?.groups.flatMap(group => group.members.map(member => member.pr)) ?? []
    return insightRows(repo, links?.state === 'ok' ? links.docs.links : null, prs, states)
  }

  /**
   * Reads the live state of each insight pull request that links.json of the repo records as open
   * (FR-23): one query of 1 point, on each visit of the screen. A read that fails keeps the
   * recorded Open.
   */
  readInsightStates = (repo: string): Promise<void> =>
    waitForPromise(
      (async () => {
        const account = this.host.account
        // With no live state, each recorded Open that the list does not show is not live.
        const numbers = this.#insightRows(repo).flatMap(row =>
          row.state === 'open' && !row.live && row.prNumber !== null ? [row.prNumber] : [],
        )
        if (numbers.length === 0) return
        let states: ReadonlyMap<number, PrState>
        try {
          const { query, variables } = insightStatesQuery(repo, numbers)
          const answer = await this.host.graphql(query, variables)
          states = readInsightStates(
            numbers,
            answer.data as Parameters<typeof readInsightStates>[1],
          )
        } catch {
          return
        }
        if (account !== this.host.account) return
        this.insightStates = new Map(this.insightStates).set(repo, states)
      })(),
    )

  /** The open insight pull requests of a repo that the user did not see (FR-25). */
  newInsightsOf = (repo: string): string[] =>
    newInsights(this.insightsOf(repo), this.preferences.insightsSeen)

  /** The issue keys of the links files. */
  get linkKeys(): Set<string> {
    return knownKeys(this.repoLinks.values())
  }

  /** The chips of a pull request, or null while the links of its repo are not read. */
  linksOf = (pr: PullRequest): PrLinks | null =>
    prLinks(pr, this.repoLinks.get(pr.repo), this.linkKeys)

  /** The member of the list and its group for a pull request, or null when the list has none. */
  memberOf = (repo: string, number: number): { member: Member; group: Group } | null => {
    for (const group of this.list?.groups ?? []) {
      if (group.repo !== repo) continue
      const member = group.members.find(member => member.pr.number === number)
      if (member) return { member, group }
    }
    return null
  }

  /** The pull request of each head branch of a repo in the list: a restack names it (FR-10). */
  headsOf = (repo: string): Map<string, number> =>
    new Map(
      (this.list?.groups ?? [])
        .filter(group => group.repo === repo)
        .flatMap(group => group.members.map(member => [member.pr.head, member.pr.number] as const)),
    )

  /** The group of a GitHub stack of the list, by repo and stack number, or null (FR-17). */
  stackOf = (repo: string, number: number): Group | null =>
    this.list?.groups.find(
      group => group.kind === GroupKind.Stack && group.key === `${repo}#stack-${number}`,
    ) ?? null

  /** The path of the PRD page of a plan in the repo, or null. */
  pagePathOf = (repo: string, prd: string): string | null => {
    const links = this.repoLinks.get(repo)
    return links?.state === 'ok' ? (links.docs.links.pages[prd]?.path ?? null) : null
  }

  /**
   * The last pull request that the user opened, as `owner/repo#number`, or null: the Stacks page
   * tints its row.
   */
  @tracked openedPr: string | null = null

  /** The names of the failed checks of each pull request that the stack page read, by id. */
  @tracked failedChecks: Map<string, string[]> = new Map()

  /**
   * Reads the names of the failed checks of a pull request with the PR query, once in the session
   * (board Main: "#142: e2e (webkit)."). The list query counts the checks, but has no names. A
   * read that fails leaves no names, and the Checks tile gives only the numbers.
   */
  readFailedChecks = (pr: PullRequest): Promise<void> =>
    waitForPromise(
      (async () => {
        if (this.failedChecks.has(pr.id)) return
        const { frame } = await loadPr(this.host.graphql, pr.repo, pr.number, {
          heads: this.headsOf(pr.repo),
          behindBy: pr.behindBy,
        })
        const names = frame.checks.groups.flatMap(group =>
          group.jobs.filter(job => job.state === JobState.Failed).map(job => job.name),
        )
        this.failedChecks = new Map(this.failedChecks).set(pr.id, names)
      })().catch(() => undefined),
    )

  /** The read of the PRD page of a plan in the repo, or null while it is not read (FR-18). */
  prdPageOf = (repo: string, prd: string): PrdRead | null => {
    const path = this.pagePathOf(repo, prd)
    return path === null ? null : (this.prdPages.get(`${repo}:${path}`) ?? null)
  }

  /**
   * Reads the PRD page of each plan of a stack at the head of the default branch, once (FR-18,
   * DEC-12).
   */
  readPlanPages = (group: Group): Promise<void> =>
    waitForPromise(
      (async () => {
        for (const line of this.planOf(group)) await this.readPrdPage(group.repo, line.prd.key)
      })(),
    )

  /**
   * Reads the PRD page of one plan at the head of the default branch, once: the stack page (FR-18)
   * and the Plan page (FR-19). A read that failed is read again. A page that GitHub cut is not
   * parsed (spike FW-4).
   */
  readPrdPage = (repo: string, prd: string): Promise<void> =>
    waitForPromise(
      (async () => {
        const account = this.host.account
        const path = this.pagePathOf(repo, prd)
        const key = `${repo}:${path}`
        if (path === null || (this.prdPages.has(key) && !this.#failedPages.has(key))) return
        let read: PrdRead
        let failed = false
        try {
          read = await this.#prdRead(repo, path)
        } catch (error) {
          read = { cards: null, message: messageOf(error) }
          failed = true
        }
        if (account !== this.host.account) return
        if (failed) this.#failedPages.add(key)
        else this.#failedPages.delete(key)
        this.prdPages = new Map(this.prdPages).set(key, read)
      })(),
    )

  async #prdRead(repo: string, path: string): Promise<PrdRead> {
    const { query, variables } = pageQuery(repo, path)
    const answer = await this.host.graphql(query, variables)
    const page = readPage(answer.data as Parameters<typeof readPage>[0])
    if (page === null)
      return { cards: null, message: `Kiln cannot find ${path} on the default branch.` }
    if (page.truncated) return { cards: null, message: 'The PRD page is too large to read.' }
    return { cards: parsePrdPage(page.text), message: null }
  }

  /**
   * Reads the report page of a polish round at a commit of the pull request (FR-16): the page is
   * on the branch, committed with the round. The text is untrusted HTML: show it only in a
   * sandboxed frame.
   */
  readReport = (repo: string, number: number, rev: string, path: string): Promise<ReportRead> =>
    waitForPromise(
      (async (): Promise<ReportRead> => {
        try {
          const { query, variables } = pageQuery(repo, path, rev)
          const answer = await this.host.graphql(query, variables)
          const page = readPage(answer.data as Parameters<typeof readPage>[0])
          if (page === null)
            return { text: null, message: `Kiln cannot find ${path} on the branch of #${number}.` }
          if (page.truncated)
            return { text: null, message: 'The report page is too large to read.' }
          return { text: page.text, message: null }
        } catch (error) {
          return { text: null, message: messageOf(error) }
        }
      })(),
    )

  /**
   * The name of a stack: the title of its plan when it has one plan, else its label, for example
   * "Stack #12" (DEC-8 of the ladders and insights PRD).
   */
  nameOf = (group: Group): string => {
    const [line, ...more] = this.planOf(group)
    return line && more.length === 0 ? line.prd.title : group.label
  }

  /** The plan line of a group. */
  planOf = (group: Group): PlanLine[] =>
    planLines(group.members.map(member => this.linksOf(member.pr)))

  openLinks = (member: Member, group: Group): void => {
    this.linksOpen = { member, group }
  }

  closeLinks = (): void => {
    this.linksOpen = null
  }

  /** The pull request that merges now, as "owner/repo#n", or null. */
  @tracked merging: string | null = null

  /**
   * Merges a pull request with the head SHA that Kiln shows, so GitHub refuses it when the head
   * moved. Then Kiln reads the list again, and each screen shows the stack with one pull request
   * less. Only a host with `capabilities().merge` (the demo store, TP-9) calls it: Kiln plan WI-6
   * (the merge box) is not built, so the app opens the merge box of GitHub. A second call while a
   * merge runs does nothing.
   */
  merge = async (pr: PullRequest): Promise<void> => {
    if (this.merging !== null) return
    this.merging = `${pr.repo}#${pr.number}`
    const [owner = '', repo = ''] = pr.repo.split('/')
    try {
      await waitForPromise(
        this.host.rest(Method.Put, REST.merge.path(owner, repo, pr.number), {
          body: { sha: pr.headOid },
        }),
      )
    } catch (error) {
      const why = messageOf(error)
      toast.error(`GitHub did not merge #${pr.number}: ${why}`)
      return
    } finally {
      this.merging = null
    }
    toast(`Merged #${pr.number}`)
    await this.load()
  }

  /** The Refresh button. It reads the links again too. */
  refreshNow = (): void => {
    this.#forceLinks = true
    if (this.#refresher) this.#refresher.refreshNow()
    else void this.load()
  }

  #forgetLinks(): void {
    this.#links.clear()
    this.#ladders.clear()
    this.#compares.clear()
    this.#polish = new Map()
    this.frameLadders = new Map()
    this.prdPages = new Map()
    this.insightStates = new Map()
    this.#failedPages.clear()
    this.repoLinks = new Map()
    this.linksOpen = null
  }

  /**
   * The list of another account. On the PR frame, the route holds the account (FR-25): the route
   * switches, and reads its pull request again for the new account (FR-9).
   */
  async useAccount(login: string): Promise<void> {
    if (login === this.host.account) return
    if (this.router.currentRouteName === 'pr') {
      await this.router.replaceWith({ queryParams: { account: login } })
      return
    }
    await this.switchAccount(login)
    // The stack page, the Plan page and the Coder insights screen read their data in their model
    // hooks, so they read it again here (FR-18, FR-19, FR-23).
    const route = this.router.currentRouteName
    if (route === 'stack' || route === 'plan' || route === 'insights')
      await this.router.refresh(route)
  }

  /** Uses another account for the lists. The list of the old account goes at once. */
  async switchAccount(login: string): Promise<void> {
    if (login === this.host.account) return
    this.host.account = login
    this.#reset()
    this.createdList = null
    this.#forgetLinks()
    await this.load()
  }

  /** Shows another list. The rows of the old list go at once, and the links and ladders stay. */
  useKind(kind: ListKind): void {
    if (kind === this.kind) return
    // A list of the cache is not the tree of the user: #readCreated reads it again.
    if (this.kind === 'created') this.createdList = this.fresh ? this.list : null
    this.kind = kind
    this.#reset()
  }

  /** Starts the refresh. Each call after the first does nothing. */
  start(): void {
    if (this.#refresher) return
    const refresher = createRefresher({
      clock: this.clock.clock,
      isVisible: () => document.visibilityState !== 'hidden',
      // With 100 points or less, only Refresh reads the list (NFR-6).
      canRefresh: () => !this.host.pointsLow,
      refresh: () => void this.load(),
    })
    const onVisibility = () => refresher.visibilityChanged()
    const onFocus = () => refresher.focused()
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('focus', onFocus)
    this.#unlisten = () => {
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('focus', onFocus)
    }
    refresher.start()
    this.#refresher = refresher
  }

  /** No list and no refresh: the page has no account. */
  clear(): void {
    this.stop()
    this.#reset()
    this.createdList = null
    this.#forgetLinks()
  }

  stop(): void {
    this.#refresher?.stop()
    this.#refresher = null
    this.#unlisten?.()
    this.#unlisten = null
  }

  override willDestroy(): void {
    this.stop()
    super.willDestroy()
  }
}

declare module '@ember/service' {
  interface Registry {
    'stack-list': StackListService
  }
}
