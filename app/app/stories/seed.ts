// The data of the stories: FakeHost with recorded answers, and a fake clock. No story calls the
// network or starts a timer. `staticAppPaths` in ember-cli-build.mjs keeps this folder out of the
// modules of the app: only the Jig page and the story tests (jig/stories.ts) load it. The check of
// the PWA build refuses a build with the code of FakeHost.
import type Owner from '@ember/owner'
import type ConnectionsService from 'kiln/services/connections'
import {
  OPERATE_NOW,
  cyclesAnswer,
  demoDocs,
  demoListNodes,
  demoPrAnswer,
  demoPrRest,
  operateAnswer,
  DemoStore,
  DESKTOP,
  serveConnections,
  FakeClock,
  FakeHost,
  fakeForeman,
  fakeMainProcess,
  MemoryTeamSource,
  FOUR_G,
  harnessedDocs,
  harnessedInsightNodes,
  harnessedLinksWithInsights,
  harnessedPlanPage,
  harnessedPolishRest,
  harnessedPolishTree,
  HARNESSED_REPORT_ROUNDS,
  harnessedRounds144,
  harnessedReportPage,
  insightStatesAnswer,
  laddersAnswer,
  latticeDocs,
  latticeLinksV3,
  latticePlanPage,
  linksAnswer,
  pageAnswer,
  listAnswer,
  perfFiles,
  perfListNodes,
  perfPlanLinks,
  polishRest,
  polishTree,
  prAnswer,
  prNode,
  prRest,
  restackAnswer,
  PWA,
  stack12Nodes,
  stack5Nodes,
  type Account,
  type Capabilities,
  type NetworkProfile,
} from '@kiln/host'
import { listSearch, REST, type ListKind, type ListNode } from '@kiln/github'
import { ListCache, MemoryKeyStore, type CachedAnswer, type CachedList } from '@kiln/web'
import { LIVERY_PATH, loadList } from '@kiln/stacks'
import type { LiveRecord, TeamHistory } from '@kiln/tracker'
import { Flag } from 'kiln/enums'
import type ClipboardService from 'kiln/services/clipboard'
import type ClockService from 'kiln/services/clock'
import type HostService from 'kiln/services/host'
import { memoryStorage, type default as PreferencesService } from 'kiln/services/preferences'
import type PrFrameService from 'kiln/services/pr-frame'
import type { PrRef } from 'kiln/services/pr-frame'
import type StackListService from 'kiln/services/stack-list'
import type TeamHistoryService from 'kiln/services/team-history'
import type OperateService from 'kiln/services/operate'
import type CyclesService from 'kiln/services/cycles'
import type TrackerService from 'kiln/services/tracker'
import { yjsEngine } from '@dovetail-ts/crdt-yjs'
import {
  ActorKind,
  FieldKind,
  linkLinear,
  Priority,
  RuleField,
  TeamDoc,
  TeamRole,
} from '@kiln/tracker-docs'
import { HAR_NOW, harId, harTeam } from '@kiln/tracker-docs/testing'
import type FlagsService from 'kiln/services/flags'
import type LiveryService from 'kiln/services/livery'

/** 14:02 UTC on the day of the plan. */
export const START = Date.UTC(2026, 11, 4, 14, 2)

export const gh = (...logins: string[]): Account[] =>
  logins.map(login => ({ login, source: 'gh' as const }))

/**
 * A FakeHost with the list of stack #12, or of the nodes, and the PR frame (WI-3). It has the
 * capabilities of the desktop build unless the caller gives others.
 */
export function storyHost(
  nodes: ListNode[] = stack12Nodes(),
  accounts = gh('joegaudet'),
  capabilities: Capabilities = DESKTOP,
) {
  const host = new FakeHost({ accounts, capabilities })
    .respond('KilnList', listAnswer(nodes))
    .respond('KilnRestack', restackAnswer({ 'virtual/port-tests': 2 }))
    .respond('KilnLinks', linksAnswer())
    .respond('KilnPage', pageAnswer())
    .respond('KilnLadders', laddersAnswer())
    .respond('KilnPr', prAnswer())
    // #241, the recorded open pull request of the Coder insights of ember-lattice, merged (FR-23).
    .respond('KilnInsightStates', insightStatesAnswer({ 241: 'MERGED' }))
  for (const [operation, answer] of prRest()) host.respond(operation, answer)
  return host
}

/**
 * The story host with the polish ladders of stack #12 (FR-14, FR-15): #226 with 2 rounds, rebased
 * after them, and #229 with one commit after its round.
 */
export function polishHost(): FakeHost {
  const tree = JSON.stringify(polishTree())
  const heads = [224, 226, 229, 231].map(n => `${n}`.padStart(40, '0'))
  const host = storyHost().respond(
    'KilnLadders',
    laddersAnswer(Object.fromEntries(heads.map(head => [head, tree]))),
  )
  for (const [operation, answer] of polishRest()) host.respond(operation, answer)
  return host
}

/**
 * Stack #5 of joegaudet/harnessed, the data set of the design canvas (board Main): #141 to #145
 * with the knowledge base of the plan "Playwright driver", the polish ladders (FR-14, FR-15) and
 * the report page of each round of #144 (FR-16).
 */
export function stack5Host(
  capabilities: Capabilities = DESKTOP,
  accounts = gh('joegaudet'),
): FakeHost {
  const tree = JSON.stringify(harnessedPolishTree())
  // The heads of the list, and the heads of the PR answers that the PR frame reads (FR-16).
  const heads = [141, 142, 144, 145].flatMap(n => [`${n}`.padStart(40, '0'), prNode(n).headRefOid])
  const host = storyHost(stack5Nodes(), accounts, capabilities)
    .respond('KilnLinks', linksAnswer({ 'joegaudet/harnessed': harnessedDocs() }))
    .respond('KilnLadders', laddersAnswer(Object.fromEntries(heads.map(h => [h, tree]))))
    .respond(
      'KilnPage',
      pageAnswer({
        'joegaudet/ember-lattice:docs/prd/2026-12-01-lattice-plan/index.html': latticePlanPage(),
        'joegaudet/harnessed:docs/prd/2026-12-01-playwright-driver/index.html': harnessedPlanPage(),
        // The report page of each polish round of #144, in the quality folder (FR-16).
        ...Object.fromEntries(
          HARNESSED_REPORT_ROUNDS.map(round => [
            `joegaudet/harnessed:docs/${harnessedRounds144()[round - 1]!.url}/index.html`,
            harnessedReportPage(round),
          ]),
        ),
      }),
    )
  for (const [operation, answer] of harnessedPolishRest()) host.respond(operation, answer)
  return host
}

/**
 * Stack #5 of joegaudet/harnessed, the draft insight pull request #147, and links.json with the
 * Coder insights of the board InsightsCoder (FR-23). The insights screens use it: the boards
 * Main and PullRequest show no insights. The demo uses it too: the list shows #147 next to the stack.
 */
export function harnessedInsightsHost(
  capabilities: Capabilities = DESKTOP,
  accounts = gh('joegaudet'),
): FakeHost {
  return stack5Host(capabilities, accounts)
    .respond('KilnList', listAnswer(harnessedInsightNodes()))
    .respond(
      'KilnLinks',
      linksAnswer({
        'joegaudet/harnessed': {
          ...harnessedDocs(),
          'docs/links.json': JSON.stringify(harnessedLinksWithInsights()),
        },
      }),
    )
}

/**
 * The history of the team HAR from its 28 Live issues: the team takes 0.6 to 1.8 times its likely
 * time to Live, most likely 1.2 times, and 1 to 6 calendar days in review (Kiln Tracker FR-24).
 */
export const HAR_HISTORY: TeamHistory = {
  live: 28,
  bias: { min: 0.6, median: 1.2, max: 1.8 },
  review: { min: 1, median: 2, max: 6 },
}

const DAY = 86_400_000

/**
 * The 28 Live issues of HAR for the check of the ranges (Kiln Tracker FR-25): each has the range
 * 2 to 5 days to Live. 22 are Live in 4.4 days, inside the range. 6 are Live in 8 days, outside. shortcut: HAR_HISTORY and these records are two fixtures, so the history
 * does not come from the records; make one fixture when the tracker server sends the Live issues.
 */
export const HAR_LIVE: LiveRecord[] = Array.from({ length: 28 }, (_, n) => {
  const startedAt = START - (n + 2) * 7 * DAY
  const mergedAt = startedAt + (n < 22 ? 2.4 : 6) * DAY
  return {
    estimate: { min: 2, median: 3, max: 5 },
    startedAt,
    reviewAt: mergedAt - DAY,
    mergedAt,
    liveAt: mergedAt + 2 * DAY,
  }
})

/** A story setup: Stack #5 of joegaudet/harnessed, its PRD page and the history of HAR (board Main). */
export function withStack5() {
  return async (context: StorySetupContext): Promise<void> => {
    lookup<TeamHistoryService>(context.owner, 'service:team-history').use(
      'HAR',
      HAR_HISTORY,
      HAR_LIVE,
    )
    await withStack('joegaudet/harnessed', 5, stack5Host)(context)
  }
}

/**
 * The demo of the site (`/kiln/demo/`, from `demo/main.ts`): the PWA on the data of the stories,
 * with the clock at START. The app and the page of the site are next to the demo on the site.
 */
/**
 * The pull requests of a list of the demo. Inbox and Review requests show the pull requests of
 * the review to do of Stack #5 (board Main of the ladders: "Re-review #142, then review #144"),
 * and the Inbox also has #145. Stacks shows each node.
 */
function nodesOf(search: string, nodes: ListNode[]): ListNode[] {
  const pick = (numbers: number[]) =>
    nodes.filter(
      node =>
        node.repository.nameWithOwner === 'joegaudet/harnessed' && numbers.includes(node.number),
    )
  if (search === listSearch('inbox')) return pick([145, 144, 142])
  if (search === listSearch('review-requests')) return pick([144, 142])
  return nodes
}

/**
 * The loading screens of the demo (boards Loading A and Loading B): `?loading=first` or
 * `?loading=repeat` in the address of the demo page (demo/main.ts).
 */
export type DemoLoading = 'first' | 'repeat'

/** The loading screen of the demo in the query of the page, or null. */
export function demoLoadingOf(search: string): DemoLoading | null {
  const loading = new URLSearchParams(search).get('loading')
  return loading === 'first' || loading === 'repeat' ? loading : null
}

/**
 * True when the demo shows the tracker: `?tracker=on` in the address of the demo page
 * (demo/main.ts). With no query, the demo of the site hides the tracker.
 */
export function demoTrackerOf(search: string): boolean {
  return new URLSearchParams(search).get('tracker') === 'on'
}

/**
 * The cache of the last list in the demo (board Loading B), in memory. The list of the account
 * goes in at the start, so each read of the cache waits for it.
 */
class DemoListCache extends ListCache {
  readonly #ready: Promise<void>
  /** True when the list of the account is in the cache. */
  seeded = false

  constructor(host: FakeHost) {
    super(new MemoryKeyStore())
    const answers: CachedAnswer[] = []
    this.#ready = loadList(async (query, variables) => {
      const answer = await host.github.graphql(query, variables, 'joegaudet')
      answers.push({ query, variables, answer })
      return answer
    }, 'created')
      .then(() => this.put('joegaudet', 'created', { at: LAST_LIST_AT, answers }))
      .then(() => {
        this.seeded = true
      })
  }

  override async get(login: string, kind: ListKind, now: number): Promise<CachedList | null> {
    await this.#ready
    return super.get(login, kind, now)
  }
}

/** The team HAR of the design data set, for the issues of the demo (Kiln Tracker WI-13). */
function demoTeam(): MemoryTeamSource {
  // The demo has one clock (START): the history of HAR ends at it, as the Issues board draws it.
  const team = new MemoryTeamSource(
    harTeam(yjsEngine({ now: () => START }), START).doc,
    'joegaudet',
  )
  // The Issues board: agent-a has HAR-62 open, so the panel says "You and agent-a edit now".
  team.handle.awareness.applyRemoteState('agent-a', { user: 'agent-a', issue: harId(62) })
  return team
}

/**
 * Board Loading A: GitHub does not answer the list, so the three panes keep their skeleton bars.
 * Board Loading B: the last list shows from the cache, and the first update does not end. Refresh
 * reads the list again, and that read ends. Gives the cache of board Loading B, or null.
 */
function holdList(host: FakeHost, loading: DemoLoading | null): DemoListCache | null {
  if (loading === 'first') host.hold('KilnList')
  if (loading !== 'repeat') return null
  // The cache records its list first, so the hold counts only the reads of the app.
  let reads = 0
  const cache = new DemoListCache(host)
  host.hold('KilnList', () => cache.seeded && ++reads === 1)
  return cache
}

/** Merge on the stack page: GitHub merges the pull request, and the list has it no more. */
function serveMerges(host: FakeHost, store: DemoStore, nodes: readonly ListNode[]): void {
  for (const node of nodes) {
    const repo = node.repository.nameWithOwner
    const [owner = '', name = ''] = repo.split('/')
    host.respond(`PUT ${REST.merge.path(owner, name, node.number)}`, () => {
      store.merge(repo, node.number)
      return {
        data: { sha: node.headRefOid, merged: true, message: 'Pull Request successfully merged' },
      }
    })
  }
}

/** Operate: the Waffle flag of the board, and Step, Halt and Restart on each Benchdog flag. */
function serveOperate(host: FakeHost, store: DemoStore): void {
  host.serve('GET', '/operate', () => ({ status: 200, body: store.answer('production') }))
  for (const environment of ['development', 'beta', 'production']) {
    const query = `?env=${environment}`
    host.serve('GET', `/operate${query}`, () => ({ status: 200, body: store.answer(environment) }))
    const flags = store.answer(environment)['flags'] as { key: string; source: string }[]
    for (const { key } of flags.filter(flag => flag.source === 'benchdog'))
      for (const control of ['step', 'halt', 'restart'] as const)
        host.serve('POST', `/operate/flags/${key}/${control}${query}`, () =>
          store.control(environment, key, control),
        )
  }
}

export function siteDemo(loading: DemoLoading | null = null, tracker = true) {
  const team = demoTeam()
  // The data set of the design canvas: Stack #5 of joegaudet/harnessed, its plan, its polish
  // rounds, the Coder insights and the history of the team HAR. The Kiln server gives the
  // feature cycles and the Operate board, so the demo shows each screen of the joined design.
  // DEC-3 of the three-pane plan: the sidebar shows Stack #12 of ember-lattice and Stack #3 of
  // kiln, as the boards draw them, then Stack #5 of harnessed for the ladders screens.
  // The demo store (TP-9): each write of the demo (a merge, a control of Operate, the team livery)
  // changes the answers below until a reload.
  const store = new DemoStore({
    operate: environment => operateAnswer({ waffle: 'one', environment }),
  })
  // TP-11: each pull request of the demo has its description, commits, checks, files, reviews and
  // the issue of a plan (demo-fixtures.ts of @kiln/host).
  const nodes = demoListNodes()
  const pr = demoPrAnswer()
  // Board Sidebar: the avatar of the account has the initials "JG".
  // The demo merges in its store (TP-9). The PWA and the desktop open the merge box of GitHub.
  const host = harnessedInsightsHost({ ...PWA, merge: true }, [
    { login: 'joegaudet', source: 'gh', name: 'Joe Gaudet' },
  ])
    // Board Sidebar: the four queries of the list leave 4,988 points, and a refresh spends more.
    .countPoints(4992)
    // Inbox and Review requests show the pull requests of their badges (3 and 2), not the list.
    .respond('KilnList', variables =>
      listAnswer(store.list(nodesOf(String(variables['search']), nodes)), { reviews: 2, inbox: 3 }),
    )
    .respond('KilnPr', variables => {
      const answer = pr(variables)
      const repo = `${String(variables['owner'])}/${String(variables['name'])}`
      const pull = answer.data.repository?.pullRequest
      if (pull && store.isMerged(repo, Number(variables['number']))) pull.state = 'MERGED'
      return answer
    })
    .respond('KilnRestack', restackAnswer({ 'virtual/port-tests': 2 }))
    // The template plan of the Story stick board, the plans of harnessed and the three-pane plan
    // of kiln.
    .respond('KilnLinks', linksAnswer(demoDocs()))
    .withTeam(team)
    .serve('GET', '/cycles', 200, cyclesAnswer({ scenario: 'running' }))
    // The team of the demo has no livery on the server until a save of the White label screen.
    .serve('GET', LIVERY_PATH, () => store.livery('GET', undefined))
    .serve('PUT', LIVERY_PATH, body => store.livery('PUT', body))
  for (const [operation, answer] of demoPrRest()) host.respond(operation, answer)
  // Design A: the demo has the recorded interview of the fixtures, so the site shows the flow of a
  // feature with no desktop app and no agent.
  host.foreman = fakeForeman('~/dev/ember-lattice')
  const cache = holdList(host, loading)
  serveMerges(host, store, nodes)
  // Connections: the two installs of the Kiln GitHub App of board Connections. Remove removes
  // an install from the store until a reload.
  serveConnections(host, store)
  serveOperate(host, store)
  return {
    host,
    ...(cache === null ? {} : { listCache: cache }),
    teams: { HAR: { history: HAR_HISTORY, live: HAR_LIVE } },
    clock: new FakeClock(START),
    appUrl: '../app/',
    siteUrl: '../',
    // Board Stacks: #229 is the current pull request.
    currentPr: 'joegaudet/ember-lattice#229',
    // Kiln has no flags server in the demo: the demo turns on each screen of the joined nav.
    // With `tracker` false, the flag `tracker` turns each of them off again.
    flags: {
      ...Object.fromEntries(
        [
          Flag.StoryStick,
          Flag.Issues,
          Flag.Operate,
          Flag.Cycles,
          Flag.Forecast,
          Flag.Palette,
          Flag.Planning,
          Flag.IssueStick,
          Flag.Import,
        ].map(flag => [flag.value, true]),
      ),
      ...(tracker ? {} : { [Flag.Tracker.value]: false }),
    },
  }
}

/**
 * The network of the perf stories: `?kiln-network=4g` in the address of the Jig page gives the
 * 4G profile of NFR-5 to the answers of FakeHost. `scripts/perf.mjs` sets it for the phone runs.
 */
export function networkOf(search: string): NetworkProfile | null {
  return new URLSearchParams(search).get('kiln-network') === '4g' ? FOUR_G : null
}

/**
 * The host of the perf stories of NFR-5: 100 open pull requests in 12 repos, and #226 with a diff
 * of 3,000 changed lines in 40 files.
 */
export function perfHost(network: NetworkProfile | null = networkOf(window.location.search)) {
  const host = new FakeHost({
    accounts: gh('joegaudet'),
    ...(network === null ? {} : { network: { profile: network } }),
  })
    .respond('KilnList', listAnswer(perfListNodes()))
    .respond('KilnRestack', restackAnswer({}))
    .respond('KilnLinks', linksAnswer())
    .respond('KilnLadders', laddersAnswer())
    .respond('KilnPr', prAnswer({ 226: { changedFiles: 40 } }))
  for (const [operation, answer] of prRest()) host.respond(operation, answer)
  host.respond(`GET ${REST.pullFiles.path('joegaudet', 'ember-lattice', 226, 1)}`, {
    data: perfFiles(),
  })
  return host
}

interface StorySetupContext {
  owner: object
}

const lookup = <T>(owner: object, name: `${string}:${string}`) => (owner as Owner).lookup(name) as T

/** A story setup: the list of the host, read one time, with no refresh timer. */
export function withList(host: () => FakeHost = () => storyHost()) {
  return async ({ owner }: StorySetupContext): Promise<void> => {
    lookup<ClockService>(owner, 'service:clock').use(new FakeClock(START))
    lookup<PreferencesService>(owner, 'service:preferences').use(memoryStorage())
    await lookup<HostService>(owner, 'service:host').use(host())
    await lookup<StackListService>(owner, 'service:stack-list').load()
  }
}

/**
 * A story setup of board Loading A: an account, and the first read of the list. The story calls
 * no network, so the three panes keep their skeleton bars.
 */
export function withFirstRead(host: () => FakeHost = () => storyHost()) {
  return async ({ owner }: StorySetupContext): Promise<void> => {
    lookup<ClockService>(owner, 'service:clock').use(new FakeClock(START))
    lookup<PreferencesService>(owner, 'service:preferences').use(memoryStorage())
    await lookup<HostService>(owner, 'service:host').use(host())
    // The first read starts and does not end: the load is in Loading with no list.
    lookup<StackListService>(owner, 'service:stack-list').loading.read()
  }
}

/** The time of the last list of the account: 9:02 AM in New York, as board Loading B draws it. */
export const LAST_LIST_AT = START

/**
 * A story setup of board Loading B: the last list of the account shows from the cache, and Kiln
 * updates it (`updating`), or the update ended (`updated`). The story calls no network: the list
 * comes from the recorded answers, and the load moves through its states with no read.
 */
export function withLastList(
  stage: 'updating' | 'updated',
  host: () => FakeHost = () => storyHost(),
) {
  return async ({ owner }: StorySetupContext): Promise<void> => {
    lookup<ClockService>(owner, 'service:clock').use(new FakeClock(START))
    lookup<PreferencesService>(owner, 'service:preferences').use(memoryStorage())
    const service = lookup<HostService>(owner, 'service:host')
    await service.use(host())
    const list = await loadList(service.graphql, 'created')
    const { loading } = lookup<StackListService>(owner, 'service:stack-list')
    loading.fromCache(list, LAST_LIST_AT)
    loading.read()
    if (stage === 'updated') loading.done(list, START)
  }
}

/** The recorded team livery of Acme Review on the Kiln server (board AcmeExample). */
export const ACME_LIVERY = { name: 'Acme Review', accent: '#2f5bd3', paper: '#f2f4f8' }

/** A story setup: the list, with a team livery on the Kiln server (TP-7). */
export function withLivery(livery: object, host: () => FakeHost = () => storyHost()) {
  return async (context: StorySetupContext): Promise<void> => {
    const server = host().serve('GET', LIVERY_PATH, 200, livery)
    await withList(() => server)(context)
    await lookup<LiveryService>(context.owner, 'service:livery').loadFrom(server)
  }
}

/** A story setup: the list, then one pull request of it in the PR frame (FR-9). */
export function withPr(ref: PrRef, host: () => FakeHost = () => storyHost()) {
  return async (context: StorySetupContext): Promise<void> => {
    await withList(host)(context)
    await lookup<PrFrameService>(context.owner, 'service:pr-frame').open(ref)
  }
}

/** A story setup: the list, then the live state of the recorded open insight pull requests (FR-23). */
export function withInsights(repo: string, host: () => FakeHost = () => storyHost()) {
  return async (context: StorySetupContext): Promise<void> => {
    await withList(host)(context)
    await lookup<StackListService>(context.owner, 'service:stack-list').readInsightStates(repo)
  }
}

/** A story setup: the list, then the PRD pages of one GitHub stack of it (FR-17, FR-18). */
export function withStack(repo: string, number: number, host: () => FakeHost = () => storyHost()) {
  return async (context: StorySetupContext): Promise<void> => {
    await withList(host)(context)
    const stacks = lookup<StackListService>(context.owner, 'service:stack-list')
    const group = stacks.stackOf(repo, number)
    if (group) await stacks.readPlanPages(group)
  }
}

/** A story setup: the list, then the PRD page of one plan (FR-19). */
export function withPlan(repo: string, key: string, host: () => FakeHost = () => storyHost()) {
  return async (context: StorySetupContext): Promise<void> => {
    await withList(host)(context)
    await lookup<StackListService>(context.owner, 'service:stack-list').readPrdPage(repo, key)
  }
}

/** The performance mark that `scripts/perf.mjs` measures from (NFR-5). */
export const PERF_START = 'kiln-perf-start'

/** The setup of a perf story of the list: the measure starts before the request of the list. */
export function perfList() {
  return async (context: StorySetupContext): Promise<void> => {
    performance.mark(PERF_START)
    await withList(() => perfHost())(context)
  }
}

/**
 * The setup of a perf story of a pull request: the list is there, and the measure starts when the
 * user opens the pull request.
 */
export function perfPr(ref: PrRef) {
  return async (context: StorySetupContext): Promise<void> => {
    await withList(() => perfHost())(context)
    performance.mark(PERF_START)
    await lookup<PrFrameService>(context.owner, 'service:pr-frame').open(ref)
  }
}

/** The story host, with this links.json in the knowledge base of ember-lattice. */
export function stickHost(links: object = latticeLinksV3()): FakeHost {
  return withPlanLinks(storyHost(), links)
}

/** The host with this links.json in the knowledge base of ember-lattice. */
function withPlanLinks(host: FakeHost, links: object): FakeHost {
  return host.respond('KilnLinks', linksAnswer({ 'joegaudet/ember-lattice': latticeDocs(links) }))
}

/**
 * A story setup of the story stick (Kiln Tracker FR-7): the list, and the links of its repos.
 * ember-lattice has this links.json: by default version 3, with the template plan.
 */
export function withStick(links: object = latticeLinksV3()) {
  return withList(() => stickHost(links))
}

/**
 * The story stick of the template plan with the import on (Kiln Tracker FR-14, WI-14): the flag
 * tracker.import, and an empty team KLN in memory.
 */
export function withPlanImport() {
  return async (context: StorySetupContext): Promise<void> => {
    await withStick()(context)
    const { owner } = context
    lookup<FlagsService>(owner, 'service:flags').use({ [Flag.Import.value]: true })
    const doc = new TeamDoc(yjsEngine({ now: () => START }).create())
    doc.createTeam(
      { name: 'Kiln' },
      { actor: { kind: ActorKind.Person, id: 'joegaudet' }, at: START },
    )
    doc.giveTeamKey('KLN')
    await lookup<TrackerService>(owner, 'service:tracker').use(
      new MemoryTeamSource(doc.doc, 'joegaudet'),
    )
  }
}

/**
 * The setup of the perf story of the stick (Tracker NFR-1): the links are there, and the measure
 * starts before the first draw of the plan of 1,000 work items.
 */
export function perfStick() {
  return async (context: StorySetupContext): Promise<void> => {
    await withStick(perfPlanLinks())(context)
    performance.mark(PERF_START)
  }
}

/** A story setup: the desktop build on the bridge of a fake main process. */
export function withDesktop(host: () => FakeHost, platform = 'darwin') {
  return async ({ owner }: StorySetupContext): Promise<void> => {
    lookup<ClockService>(owner, 'service:clock').use(new FakeClock(START))
    lookup<PreferencesService>(owner, 'service:preferences').use(memoryStorage())
    lookup<ClipboardService>(owner, 'service:clipboard').use(async () => {})
    await lookup<HostService>(owner, 'service:host').startDesktop({
      invoke: fakeMainProcess(host()).invoke,
      platform,
    })
  }
}

/**
 * A story setup of Operate (Kiln Tracker FR-3, WI-6): the Kiln server gives the answer of the
 * Operate board, with the rollout of driver.playwright at 25% or halted, or a 403 for a user who
 * is not an owner.
 */
export function withOperate(scenario: 'running' | 'halted' | 'not-owner' = 'running') {
  return async ({ owner }: StorySetupContext): Promise<void> => {
    lookup<ClockService>(owner, 'service:clock').use(new FakeClock(OPERATE_NOW))
    lookup<PreferencesService>(owner, 'service:preferences').use(memoryStorage())
    const host = storyHost()
    if (scenario === 'not-owner') host.serve('GET', '/operate', 403, { error: 'Owners only' })
    else
      host.serve(
        'GET',
        '/operate',
        200,
        operateAnswer({ scenario: scenario === 'halted' ? 'halted' : 'running' }),
      )
    await lookup<HostService>(owner, 'service:host').use(host)
    await lookup<OperateService>(owner, 'service:operate').load()
  }
}

/**
 * The Connections settings (board Connections): the two installs of the Kiln GitHub App. With
 * `remove: false`, the Kiln server has no private key of the app.
 */
export function withConnections(options: { remove?: boolean; server?: boolean } = {}) {
  return async ({ owner }: StorySetupContext): Promise<void> => {
    lookup<ClockService>(owner, 'service:clock').use(new FakeClock(START))
    lookup<PreferencesService>(owner, 'service:preferences').use(memoryStorage())
    const host = serveConnections(storyHost(), new DemoStore(), options)
    await lookup<HostService>(owner, 'service:host').use(host)
    await lookup<ConnectionsService>(owner, 'service:connections').load()
  }
}

/**
 * The feature cycles of the team HAR (Kiln Tracker WI-32): the data set of the InsightsCycles
 * board, with driver.playwright in its rollout or halted, or a team with 9 Live features.
 */
export function withCycles(scenario: 'running' | 'halted' | 'few' = 'running') {
  return async ({ owner }: StorySetupContext): Promise<void> => {
    lookup<PreferencesService>(owner, 'service:preferences').use(memoryStorage())
    const host = storyHost().serve('GET', '/cycles', 200, cyclesAnswer({ scenario }))
    await lookup<HostService>(owner, 'service:host').use(host)
    await lookup<CyclesService>(owner, 'service:cycles').load()
  }
}

/** The flags of the issues that a story turns on. */
interface IssueFlags {
  /** The flag tracker.views, with HAR-63 and HAR-64 as sub-issues of HAR-62 (WI-20). */
  views?: boolean
  /** The flag tracker.palette (WI-21). */
  palette?: boolean
  /** The flag tracker.planning: projects, cycles, triage and the inbox (WI-22). */
  planning?: boolean
  /** The flag tracker.forecast: the forecasts, the range check and the hints (WI-23). */
  forecast?: boolean
  /** Linear backs the team, with the flag tracker.linear (WI-24). */
  linear?: boolean
  /** The flag tracker.parity, with a type Bug and the fields Size and Website (WI-26). */
  parity?: boolean
}

const issueFlags = (options: IssueFlags): Record<string, boolean> => ({
  [Flag.Parity.value]: options.parity ?? false,
  [Flag.Linear.value]: options.linear ?? false,
  [Flag.Views.value]: options.views ?? false,
  [Flag.Palette.value]: options.palette ?? false,
  [Flag.Planning.value]: options.planning ?? false,
  [Flag.Forecast.value]: options.forecast ?? false,
})

/**
 * The team HAR of the design data set in memory (Kiln Tracker WI-13), with the issue `select`
 * open. `offline`: no network, and two edits that wait. `presence`: Agent A has the issue open.
 */
export function withIssues(
  options: IssueFlags & { select?: number; offline?: boolean; presence?: boolean } = {},
) {
  return async ({ owner }: StorySetupContext): Promise<void> => {
    lookup<ClockService>(owner, 'service:clock').use(new FakeClock(HAR_NOW))
    lookup<PreferencesService>(owner, 'service:preferences').use(memoryStorage())
    const doc = harTeam(yjsEngine({ now: () => HAR_NOW }))
    if (options.linear)
      linkLinear(doc, { key: 'HAR', name: 'Harnessed', states: doc.team().workflow })
    if (options.parity) parityOf(doc)
    const flags = issueFlags(options)
    const team = new MemoryTeamSource(doc.doc, 'joegaudet')
    await lookup<HostService>(owner, 'service:host').use(storyHost().withTeam(team))
    const tracker = lookup<TrackerService>(owner, 'service:tracker')
    await tracker.use(team)
    if (Object.values(flags).some(Boolean)) lookup<FlagsService>(owner, 'service:flags').use(flags)
    if (options.views) {
      for (const n of [63, 64]) tracker.setField(harId(n), 'parent', harId(62), 'the parent')
    }
    if (options.select) tracker.select(harId(options.select))
    if (options.presence)
      team.handle.awareness.applyRemoteState('agent-a', { user: 'agent-a', issue: harId(62) })
    if (options.offline) {
      team.setOnline(false)
      tracker.setEstimate(harId(62), { min: 3, median: 8, max: 13 }, 'the estimate of HAR-62')
      tracker.move(harId(63), 'review', 'the state of HAR-63')
    }
  }
}

/**
 * The settings of the team HAR for the stories of WI-26: joegaudet is an admin, with a type Bug,
 * the fields Size and Website, a template and a rule.
 */
function parityOf(doc: TeamDoc): void {
  const me = { actor: { kind: ActorKind.Person, id: 'joegaudet' }, at: HAR_NOW - 1000 }
  doc.setRole('joegaudet', TeamRole.Admin)
  const bug = doc.defineType({ name: 'Bug' }, me)
  doc.defineField({ name: 'Size', kind: FieldKind.Select, options: ['S', 'M', 'L'] }, me)
  doc.defineField({ name: 'Website', kind: FieldKind.Url, options: [] }, me)
  doc.saveTemplate(
    { name: 'Bug report', type: bug, title: 'Bug: ', priority: Priority.High, labels: ['bug'] },
    me,
  )
  doc.saveRule(
    { name: 'Review to joegaudet', state: 'review', field: RuleField.Assignee, value: 'joegaudet' },
    me,
  )
}
