// The palette and search of the issues (Kiln Tracker WI-21, FR-22). Each command is an update of
// the team document through the `tracker` service, so it has the undo of the person (Mod+Z) and
// waits to sync with no network. Search reads the local team document with the Scribe index in
// the browser, and the other teams from the projection on the server (`POST /scribe/search-results`).
import { defineCommand, type Command, type Option } from '@scribe-ts/palette'
import { local } from '@scribe-ts/local'
import { postgres } from '@scribe-ts/postgres'
import type { Doc, Hit, SearchProvider, SearchQuery, SearchResult } from '@scribe-ts/core'
import { defineValue, list, num, one, readValue, text } from '@kiln/github'
import type { KilnServerPort } from '@kiln/host'
import { parseDays } from '@kiln/tracker'
import { issueRows, Priority, type IssueRow, type WorkflowState } from '@kiln/tracker-docs'
import type TrackerService from 'kiln/services/tracker'
import { personStates, PRIORITY } from './text.ts'

/** The one index of the palette search. The server has an index with the same name. */
export const ISSUE_INDEX = 'issues'

/** One issue in the search index. `team` tells the local issues from the other teams. */
export interface IssueDoc {
  id: string
  team: string
  key: string
  title: string
  /** The old keys of the issue, so a search finds an old key (FR-37). */
  aliases: string
}

const matching = (options: Option[], q: string): Option[] => {
  const text = q.trim().toLowerCase()
  return text ? options.filter(option => option.label.toLowerCase().includes(text)) : options
}

const page = (options: Option[]) => Promise.resolve({ options, next: null })

/** Three times in the typed text, for example "1 2d 1w": optimistic, likely and pessimistic. */
function estimateOption(q: string): Option[] {
  const days = q.trim().split(/\s+/).map(parseDays)
  if (days.length !== 3 || days.some(day => day === null)) return []
  const [min, median, max] = days as [number, number, number]
  return [{ label: `${min}, ${median} and ${max} days`, value: `${min} ${median} ${max}` }]
}

/** The issue of the commands, the choices of its team, and the end of a write. */
interface CommandContext {
  tracker: TrackerService
  row: IssueRow
  key: string
  workflow: readonly WorkflowState[]
  people: readonly string[]
  projects: readonly string[]
  /** A refused write keeps the palette open on its error, in the words of the document. */
  done: (ok: boolean) => void
}

const estimateCommand = ({ tracker, row, key, done }: CommandContext): Command =>
  defineCommand({
    id: 'issue.estimate',
    title: `Set the estimates of ${key}`,
    section: 'page',
    aliases: ['estimate', 'time'],
    steps: [
      {
        name: 'estimate',
        title: 'Type three times',
        options: q => page(estimateOption(q)),
      },
    ],
    run: ({ args }) => {
      const [min, median, max] = (args['estimate'] ?? '').split(' ').map(Number)
      done(tracker.setEstimate(row.id, { min, median, max }, `the estimate of ${key}`))
    },
  })

const stateCommand = ({ tracker, row, key, workflow, done }: CommandContext): Command =>
  defineCommand({
    id: 'issue.state',
    title: `Set the state of ${key}`,
    section: 'page',
    aliases: ['move', 'status'],
    steps: [
      {
        name: 'state',
        title: 'Choose a state',
        options: q =>
          page(
            matching(
              personStates(workflow).map(state => ({ label: state.name, value: state.id })),
              q,
            ),
          ),
      },
    ],
    run: ({ args }) => done(tracker.move(row.id, args['state'] ?? '', `the state of ${key}`)),
  })

const priorityCommand = ({ tracker, row, key, done }: CommandContext): Command =>
  defineCommand({
    id: 'issue.priority',
    title: `Set the priority of ${key}`,
    section: 'page',
    steps: [
      {
        name: 'priority',
        title: 'Choose a priority',
        options: q =>
          page(
            matching(
              [
                ...[...PRIORITY].map(([priority, { name }]) => ({
                  label: name,
                  value: priority.value,
                })),
                { label: 'No priority', value: Priority.None.value },
              ],
              q,
            ),
          ),
      },
    ],
    run: ({ args }) =>
      done(tracker.setField(row.id, 'priority', args['priority'] ?? '', `the priority of ${key}`)),
  })

const assignCommand = ({ tracker, row, key, people, done }: CommandContext): Command =>
  defineCommand({
    id: 'issue.assign',
    title: `Assign ${key}`,
    section: 'page',
    aliases: ['assignee', 'owner'],
    steps: [
      {
        name: 'login',
        title: 'Choose a person',
        options: q =>
          page(
            matching(
              [
                ...people.map(login => ({ label: login, value: login })),
                { label: 'No assignee', value: '' },
              ],
              q,
            ),
          ),
      },
    ],
    run: ({ args }) =>
      done(tracker.setField(row.id, 'assignee', args['login'] || null, `the assignee of ${key}`)),
  })

const projectCommand = ({ tracker, row, key, projects, done }: CommandContext): Command =>
  defineCommand({
    id: 'issue.project',
    title: `Set the project of ${key}`,
    section: 'page',
    steps: [
      {
        name: 'project',
        title: 'Choose a project',
        options: q =>
          page(
            matching(
              [
                ...projects.map(name => ({ label: name, value: name })),
                { label: 'No project', value: '' },
              ],
              q,
            ),
          ),
      },
    ],
    run: ({ args }) =>
      done(tracker.setField(row.id, 'project', args['project'] || null, `the project of ${key}`)),
  })

/**
 * The commands of the issue `row` of the panel. The palette reads them each time it opens, so the
 * titles name the issue now, for example "Set the estimates of HAR-62". With no issue, none.
 */
export function issueCommands(
  tracker: TrackerService,
  row: IssueRow | null,
  workflow: readonly WorkflowState[],
  people: readonly string[],
  projects: readonly string[],
): Command[] {
  if (!row) return []
  const key = row.display
  const done = (ok: boolean) => {
    if (!ok) throw new Error(tracker.error ?? `Kiln could not change ${key}.`)
  }
  const context = { tracker, row, key, workflow, people, projects, done }
  return [
    estimateCommand(context),
    stateCommand(context),
    priorityCommand(context),
    assignCommand(context),
    projectCommand(context),
  ]
}

/** The text of a hit in the palette: "HAR-62 The driver tests". */
export const hitLabel = (hit: Hit): string => {
  const doc = hit.document as unknown as IssueDoc
  return `${doc.key} ${doc.title}`
}

/**
 * The search of the palette: the Scribe index in the browser on the local team document, then,
 * online, the other teams of the user from the projection on the server. With no network, it
 * finds only the local issues, and it does not call the server.
 */
export class IssueSearch implements SearchProvider {
  readonly name = 'kiln-issues'
  readonly supports = ['text'] as const
  #local: { revision: number; provider: SearchProvider } | null = null

  constructor(
    private readonly tracker: TrackerService,
    /** The `postgres` provider of the server, or null for a build with no Kiln server. */
    private readonly remote: SearchProvider | null,
  ) {}

  /** The index of the local document. A change of the document makes a new index. */
  get #provider(): SearchProvider {
    const revision = this.tracker.revision
    if (this.#local?.revision !== revision)
      this.#local = {
        revision,
        provider: local({
          engine: 'minisearch',
          indexes: {
            [ISSUE_INDEX]: {
              schema: { searchable: ['key', 'title', 'aliases'] },
              docs: this.#docs(),
            },
          },
        }),
      }
    return this.#local.provider
  }

  #docs(): IssueDoc[] {
    const team = this.tracker.team
    if (!team) return []
    const key = team.team().key ?? ''
    const aliases = team.aliases()
    return issueRows(team).map(row => ({
      id: row.id,
      team: key,
      key: row.display,
      title: row.title,
      aliases: (aliases.get(row.id) ?? []).join(' '),
    }))
  }

  /** The hits of the other teams from the server. Null with no server or no network. */
  async #others<T extends Doc>(query: SearchQuery): Promise<SearchResult<T> | null> {
    const { q, perPage = 5, signal } = query
    const team = this.tracker.team?.team().key ?? ''
    if (!this.remote || !this.tracker.source?.online) return null
    return (
      this.remote
        .search<T>(ISSUE_INDEX, {
          q,
          perPage,
          typo: false,
          filter: { field: 'team', op: 'neq', value: team },
          ...(signal ? { signal } : {}),
        })
        // The local hits show without the server: an error there is not an error of search.
        .catch(() => null)
    )
  }

  async search<T extends Doc = Doc>(_index: string, query: SearchQuery): Promise<SearchResult<T>> {
    const { q, perPage = 5, signal } = query
    const found = await this.#provider.search<T>(ISSUE_INDEX, {
      q,
      perPage,
      ...(signal ? { signal } : {}),
    })
    const others = await this.#others<T>(query)
    const hits = [...found.hits, ...(others?.hits ?? [])]
    return { ...found, hits, total: found.total + (others?.total ?? 0) }
  }

  multiSearch(requests: { index: string; query: SearchQuery }[]) {
    return Promise.all(requests.map(request => this.search(request.index, request.query)))
  }
}

type HitDoc = Omit<IssueDoc, 'aliases'>
type Hits = { hits: readonly { id: string; document: HitDoc }[]; total: number }

/** The part of a hit of the server that the palette reads. */
const HitValue = defineValue<{ id: string; document: HitDoc }>('kiln-search-hit', {
  id: text(),
  document: one(
    defineValue<HitDoc>('kiln-search-doc', {
      id: text(),
      team: text(),
      key: text(),
      title: text(),
    }),
  ),
})

const HitsValue = defineValue<Hits>('kiln-search-hits', { hits: list(one(HitValue)), total: num() })

/** The answer of `POST /scribe/search-results` (the Scribe protocol, "Search"). */
const SearchAnswerValue = defineValue<{ data: readonly { attributes: Hits }[] }>(
  'kiln-search-answer',
  {
    data: list(
      one(defineValue<{ attributes: Hits }>('kiln-search-result', { attributes: one(HitsValue) })),
    ),
  },
)

/**
 * The `postgres` provider of Scribe on the Kiln server, through the port of the host: the page of
 * the desktop app cannot call the server itself. A 200 answer must read as `SearchAnswerValue`.
 * Null for a build with no Kiln server.
 */
export function remoteSearch(server: KilnServerPort | undefined): SearchProvider | null {
  if (!server) return null
  return postgres({
    url: '/scribe',
    fetch: async (input, init) => {
      const answer = await server.request('POST', String(input), JSON.parse(String(init?.body)))
      if (answer.status === 200) readValue(SearchAnswerValue, answer.body)
      return new Response(JSON.stringify(answer.body), { status: answer.status })
    },
  })
}
