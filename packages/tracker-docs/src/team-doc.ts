// The typed readers and writers of a team document (Kiln Tracker WI-11). They use only the
// DocEngine interface of Dovetail, so a change of the engine is a setting (DEC-12).
import type { DocHandle, JsonValue } from '@dovetail-ts/crdt'
import { displayKey, StateCategory, type EstimateInput } from '@kiln/tracker'
import {
  ActorKind,
  Backing,
  DocProblem,
  Priority,
  RelationKind,
  RuleField,
  type FieldKind,
  type TeamRole,
  type ProjectHealth,
  type ProjectStatus,
  type IssueColumn,
  type IssueDimension,
  type ViewLayout,
} from './enums.ts'
import { templates, type Rule, type SettingMap } from './parity.ts'
import { rankBetween } from './rank.ts'
import {
  checkChange,
  DEFAULT_WORKFLOW,
  EventValue,
  FIELDS,
  MAPS,
  readEstimate,
  readOr,
  readWorkflow,
  RelationValue,
  SERVER_ACTOR,
  workflowWire,
  type Actor,
  type Change,
  type EntityMap,
  type IssueField,
  type MapName,
  type Refusal,
  type ViewFiltersWire,
  type WorkflowState,
} from './schema.ts'

/** Who writes, when, and the origin of the write for the undo of that person (FR-31). */
export interface Author {
  actor: Actor
  at: number
  origin?: unknown
}

/** The origin of the history entries: no undo scope tracks it, so an undo keeps the history. */
export const HISTORY_ORIGIN = 'kiln:history'
/** The origin of the writes of the server: keys and aliases. */
export const SERVER_ORIGIN = 'kiln:server'

const SERVER: Author = {
  actor: SERVER_ACTOR,
  at: 0,
  origin: SERVER_ORIGIN,
}

/** The document refuses a write. Nothing of the write is in the document. */
export class DocRefused extends Error {
  constructor(readonly problems: Refusal[]) {
    super(problems.map(p => `${p.map}/${p.key}: ${p.problem.word}`).join(' '))
    this.name = 'DocRefused'
  }
}

export interface Team {
  /** The key that the server gave, for example KLN. Null until then. */
  key: string | null
  name: string
  workflow: readonly WorkflowState[]
  /** The source of the issues: Kiln, or Linear only (FR-27). */
  backing: Backing
}

export interface Issue {
  id: string
  /** The key that the server gave at the first sync (FR-37). Null until then. */
  key: string | null
  title: string
  state: string
  priority: Priority
  estimate: EstimateInput
  assignee: string | null
  labels: readonly string[]
  parent: string | null
  project: string | null
  cycle: string | null
  /** The ID of a milestone of the project (FR-23), or null. */
  milestone: string | null
  due: string | null
  flag: string | null
  /** The plan and the work item of an imported issue (FR-14), or null. */
  import: string | null
  rank: string
  createdAt: number
  createdBy: string
  /** The ID of the issue type (FR-29), or null. */
  type: string | null
}

export interface Relation {
  from: string
  kind: RelationKind
  to: string
  by: string
  at: number
}

export interface StateChange {
  issue: string
  /** The key of the entry in the map `events`, after the ID of the issue. */
  event: string
  from: string | null
  to: string
  at: number
  actor: Actor
}

export interface NewIssue {
  /** The ID of the issue. The default is a new UUID. */
  id?: string
  title: string
  state?: string
  priority?: Priority
  estimate?: EstimateInput
  /** The issue goes after this issue. */
  after?: string
  /** The issue goes before this issue. With neither, it goes at the end. */
  before?: string
}

/** A new project (FR-23). Its name does not change: the issues point at it by name. */
export interface NewProject {
  name: string
  lead?: string | null
  status?: ProjectStatus
  initiative?: string | null
}

/** A new cycle (FR-23): its dates and its capacity in points, or null for no capacity. */
export interface NewCycle {
  name: string
  start: string
  end: string
  capacity: number | null
}

/** A saved view to write (FR-21). With `id`, the write changes that view. */
export interface SavedViewInput {
  id?: string
  name: string
  /** The login of the person of the view, or null for a view of the team. */
  owner: string | null
  layout: ViewLayout
  group: IssueDimension
  /** The swimlanes of the board, or null for none. */
  swimlanes: IssueDimension | null
  columns: readonly IssueColumn[]
  filters: ViewFiltersWire
  /** The filters on custom fields, as `<field id>=<value>` (FR-29). */
  fields?: readonly string[]
}

type Write = [map: MapName, key: string, value: JsonValue | undefined, origin: unknown]

/** The field defaults of an issue that has no value for them. */
const DEFAULTS = {
  priority: Priority.None,
  estimate: { min: null, median: null, max: null },
  assignee: null,
  labels: [],
  parent: null,
  project: null,
  cycle: null,
  milestone: null,
  due: null,
  flag: null,
  import: null,
  key: null,
  type: null,
}

const REQUIRED = ['title', 'state', 'rank', 'createdAt', 'createdBy'] as const

/** Puts one field of the map `issues` into the issue `of`. False for a value that Kiln cannot read. */
function readIssueField(of: Partial<Issue>, field: string, raw: unknown): boolean {
  if (!(Object.hasOwn(FIELDS, field) && FIELDS[field as IssueField](raw))) return false
  const issue: Record<string, unknown> = of
  // The field `time` is the `estimate` of an issue, in days.
  if (field === 'time') issue['estimate'] = readEstimate(raw)
  else issue[field] = field === 'priority' ? Priority.valueFor(raw as string) : raw
  return true
}

/** By rank, then by ID: two peers can give one rank to two issues. */
function byRank(a: Issue, b: Issue): number {
  if (a.rank === b.rank) return a.id < b.id ? -1 : 1
  return a.rank < b.rank ? -1 : 1
}

export class TeamDoc {
  constructor(readonly doc: DocHandle) {}

  /* The readers ---------------------------------------------------------------------------- */

  team(): Team {
    const team = this.doc.map('team')
    const key = team.get('key')
    const name = team.get('name')
    return {
      key: typeof key === 'string' ? key : null,
      name: typeof name === 'string' ? name : '',
      workflow: readWorkflow(team.get('workflow')) ?? DEFAULT_WORKFLOW,
      backing: Backing.valueFor(String(team.get('backing'))) ?? Backing.Kiln,
    }
  }

  /**
   * The issues, by rank, then by ID. Kiln drops each entry that it cannot read, and counts it in
   * `dropped`. An issue with no title, state, rank or creation is not in the list.
   */
  issues(): { issues: Issue[]; dropped: number } {
    const byId = new Map<string, Partial<Issue>>()
    let dropped = 0
    for (const [key, raw] of this.doc.map('issues').entries()) {
      const [id = '', field = ''] = key.split('/')
      // The old estimate in points (before 2026-12-14) is not a time: Kiln does not read it.
      if (field === 'estimate') continue
      const issue = byId.get(id) ?? { id }
      if (readIssueField(issue, field, raw)) byId.set(id, issue)
      else dropped++
    }
    const issues = [...byId.values()]
      .filter(issue => REQUIRED.every(field => field in issue))
      .map(issue => ({ ...DEFAULTS, ...issue }) as Issue)
      .sort(byRank)
    return { issues, dropped }
  }

  issue(id: string): Issue | null {
    return this.issues().issues.find(issue => issue.id === id) ?? null
  }

  /** The old keys of each issue, by issue ID, in the order of the keys (FR-37). */
  aliases(): Map<string, string[]> {
    const byIssue = new Map<string, string[]>()
    for (const [alias, id] of [...this.doc.map('aliases').entries()].sort(([a], [b]) =>
      a < b ? -1 : 1,
    ))
      if (typeof id === 'string') byIssue.set(id, [...(byIssue.get(id) ?? []), alias])
    return byIssue
  }

  /** The key that Kiln shows: KLN-new for an issue that has not synced (FR-9). */
  displayKey(id: string): string {
    return displayKey(this.issue(id)?.key ?? null, this.team().key ?? 'Issue')
  }

  /** The relations of all issues, or of the issue `id` at one end or the other. */
  relations(id?: string): Relation[] {
    return this.doc
      .map('relations')
      .entries()
      .flatMap(([key, raw]) => {
        const [from = '', kind = '', to = ''] = key.split('/')
        const value = readOr(RelationValue, raw)
        const relationKind = RelationKind.valueFor(kind)
        if (!value || !relationKind) return []
        if (id !== undefined && from !== id && to !== id) return []
        return [{ from, kind: relationKind, to, by: value.by, at: value.at }]
      })
  }

  /** The changes of state of the issue `id`, or of each issue, the oldest first (FR-11). */
  history(id?: string): StateChange[] {
    return this.doc
      .map('events')
      .entries()
      .filter(([key]) => id === undefined || key.startsWith(`${id}/`))
      .flatMap(([key, raw]) => {
        const [issue = '', event = ''] = key.split('/')
        const value = readOr(EventValue, raw)
        const kind = value && ActorKind.valueFor(value.actor.kind)
        if (!value || !kind) return []
        return [
          {
            issue,
            event,
            from: value.from,
            to: value.to,
            at: value.at,
            actor: { kind, id: value.actor.id },
          },
        ]
      })
      .sort((a, b) => a.at - b.at)
  }

  /* The writers of people and agents ------------------------------------------------------- */

  /** A new team with the default workflow (FR-8). The server gives the key. */
  createTeam(input: { name: string }, author: Author): void {
    this.#write(author, [
      ['team', 'name', input.name, author.origin],
      ['team', 'workflow', workflowWire(DEFAULT_WORKFLOW), author.origin],
    ])
  }

  /** A new issue in Triage, or in `state`. Gives its ID. */
  createIssue(input: NewIssue, author: Author): string {
    const id = input.id ?? crypto.randomUUID()
    const rank = this.#rankOf(input)
    const field = (name: string, value: JsonValue): Write => [
      'issues',
      `${id}/${name}`,
      value,
      author.origin,
    ]
    const writes: Write[] = [
      field('title', input.title),
      field('priority', (input.priority ?? Priority.None).value),
      field('rank', rank),
      field('createdAt', author.at),
      field('createdBy', author.actor.id),
    ]
    if (input.estimate) writes.push(field('time', estimateWire(input.estimate)))
    // The state goes last: the check of the state on the server reads the estimate.
    writes.push(field('state', input.state ?? DEFAULT_WORKFLOW[0]!.id))
    this.#write(author, writes)
    return id
  }

  /** The rank of a new issue: between its two neighbours, or at the end of the list. */
  #rankOf({ after, before }: NewIssue): string {
    const rankOf = (other?: string) => (other ? (this.issue(other)?.rank ?? null) : null)
    if (after || before) return rankBetween(rankOf(after), rankOf(before))
    return rankBetween(this.issues().issues.at(-1)?.rank ?? null, null)
  }

  /** Sets one field of an issue. A change of state goes through `move`. */
  set(id: string, field: Exclude<IssueField, 'key'>, value: JsonValue, author: Author): void {
    if (field === 'state') return this.move(id, value as string, author)
    this.#write(author, [['issues', `${id}/${field}`, value, author.origin]])
  }

  /**
   * Moves an issue to a state of the workflow, and records the change in the history (FR-11).
   * The history entry has its own origin, so an undo of the move keeps it.
   */
  move(id: string, state: string, author: Author): void {
    this.#write(author, this.#moveWrites(id, state, author))
  }

  /**
   * Accepts an issue out of Triage (FR-23): the estimate and the state in one write, so a refused
   * move writes no estimate. The state goes last: its check reads the estimate.
   */
  accept(id: string, estimate: EstimateInput, state: string, author: Author): void {
    this.#write(author, [
      ['issues', `${id}/time`, estimateWire(estimate), author.origin],
      ...this.#moveWrites(id, state, author),
    ])
  }

  /** Marks `id` as a duplicate of `of`, and moves it to the Canceled state of the workflow. */
  markDuplicate(id: string, of: string, author: Author): void {
    const canceled = this.team().workflow.find(s => s.category === StateCategory.Canceled)
    this.#write(author, [
      [
        'relations',
        `${id}/${RelationKind.Duplicate.value}/${of}`,
        { by: author.actor.id, at: author.at },
        author.origin,
      ],
      ...(canceled ? this.#moveWrites(id, canceled.id, author) : []),
    ])
  }

  #moveWrites(id: string, state: string, author: Author): Write[] {
    const from = this.doc.map('issues').get(`${id}/state`)
    return [
      [
        'events',
        `${id}/${crypto.randomUUID()}`,
        {
          from: typeof from === 'string' ? from : null,
          to: state,
          at: author.at,
          actor: { kind: author.actor.kind.value, id: author.actor.id },
        },
        HISTORY_ORIGIN,
      ],
      ['issues', `${id}/state`, state, author.origin],
    ]
  }

  relate(from: string, kind: RelationKind, to: string, author: Author): void {
    this.#write(author, [
      [
        'relations',
        `${from}/${kind.value}/${to}`,
        { by: author.actor.id, at: author.at },
        author.origin,
      ],
    ])
  }

  unrelate(from: string, kind: RelationKind, to: string, author: Author): void {
    this.#write(author, [['relations', `${from}/${kind.value}/${to}`, undefined, author.origin]])
  }

  /**
   * Deletes each field of an issue and each of its relations. Its changes of state stay in the
   * history (FR-11). The key stays: only the server writes it, and a number is never used again.
   */
  deleteIssue(id: string, author: Author): void {
    const fields = this.doc
      .map('issues')
      .entries()
      .filter(([key]) => key.startsWith(`${id}/`) && key !== `${id}/key`)
      .map(([key]): Write => ['issues', key, undefined, author.origin])
    const relations = this.doc
      .map('relations')
      .entries()
      .filter(([key]) => key.startsWith(`${id}/`) || key.endsWith(`/${id}`))
      .map(([key]): Write => ['relations', key, undefined, author.origin])
    this.#write(author, [...relations, ...fields])
  }

  /** Saves a view of the person or of the team (FR-21). Gives its ID. */
  saveView(input: SavedViewInput, author: Author): string {
    const id = input.id ?? crypto.randomUUID()
    const view = {
      name: input.name.trim(),
      owner: input.owner,
      layout: input.layout.value,
      group: input.group.value,
      swimlanes: input.swimlanes?.value ?? null,
      columns: input.columns.map(column => column.value),
      filters: Object.fromEntries(
        Object.entries(input.filters).map(([name, values]) => [name, [...values]]),
      ),
      fields: [...(input.fields ?? [])],
      by: author.actor.id,
      at: author.at,
    }
    this.#write(author, [['views', id, view, author.origin]])
    return id
  }

  deleteView(id: string, author: Author): void {
    this.#write(author, [['views', id, undefined, author.origin]])
  }

  /* Projects, initiatives, cycles, subscriptions and attachments (FR-23) ------------------- */

  createProject(input: NewProject, author: Author): string {
    return this.#create('projects', author, {
      name: input.name.trim(),
      lead: input.lead ?? null,
      status: (input.status?.value ?? 'planned') as string,
      initiative: input.initiative ?? null,
    })
  }

  setProject(
    id: string,
    field: 'lead' | 'status' | 'initiative',
    value: JsonValue,
    author: Author,
  ): void {
    this.#write(author, [['projects', `${id}/${field}`, value, author.origin]])
  }

  createInitiative(input: { name: string }, author: Author): string {
    return this.#create('initiatives', author, { name: input.name.trim() })
  }

  createCycle(input: NewCycle, author: Author): string {
    return this.#create('cycles', author, {
      name: input.name.trim(),
      start: input.start,
      end: input.end,
      capacity: input.capacity,
    })
  }

  setCycle(id: string, field: 'start' | 'end' | 'capacity', value: JsonValue, author: Author) {
    this.#write(author, [['cycles', `${id}/${field}`, value, author.origin]])
  }

  /** Saves a milestone of a project. With `id`, the write changes that milestone. */
  saveMilestone(
    project: string,
    input: { id?: string; name: string; target: string | null },
    author: Author,
  ): string {
    const id = input.id ?? crypto.randomUUID()
    const value = {
      name: input.name.trim(),
      target: input.target,
      by: author.actor.id,
      at: author.at,
    }
    this.#write(author, [['milestones', `${project}/${id}`, value, author.origin]])
    return id
  }

  deleteMilestone(project: string, id: string, author: Author): void {
    this.#write(author, [['milestones', `${project}/${id}`, undefined, author.origin]])
  }

  /** Posts a project update. Only its author changes or deletes it. */
  postUpdate(
    project: string,
    input: { health: ProjectHealth; body: string },
    author: Author,
  ): string {
    const id = crypto.randomUUID()
    const value = {
      health: input.health.value,
      body: input.body.trim(),
      by: author.actor.id,
      at: author.at,
    }
    this.#write(author, [['updates', `${project}/${id}`, value, author.origin]])
    return id
  }

  subscribe(issue: string, author: Author): void {
    this.#write(author, [
      ['subscriptions', `${issue}/${author.actor.id}`, { at: author.at }, author.origin],
    ])
  }

  unsubscribe(issue: string, author: Author): void {
    this.#write(author, [
      ['subscriptions', `${issue}/${author.actor.id}`, undefined, author.origin],
    ])
  }

  /** Attaches an https link to an issue. Gives its ID. Only its author removes it. */
  attach(issue: string, input: { title: string; url: string }, author: Author): string {
    const id = crypto.randomUUID()
    const value = { title: input.title.trim(), url: input.url, by: author.actor.id, at: author.at }
    this.#write(author, [['attachments', `${issue}/${id}`, value, author.origin]])
    return id
  }

  detach(issue: string, id: string, author: Author): void {
    this.#write(author, [['attachments', `${issue}/${id}`, undefined, author.origin]])
  }

  /** The person read the inbox up to the time of `author`. */
  markRead(author: Author): void {
    this.#write(author, [['inbox', author.actor.id, author.at, author.origin]])
  }

  #create(map: EntityMap, author: Author, fields: Record<string, JsonValue>): string {
    const id = crypto.randomUUID()
    const all = { ...fields, createdAt: author.at, createdBy: author.actor.id }
    this.#write(
      author,
      Object.entries(all).map(([field, value]): Write => [
        map,
        `${id}/${field}`,
        value,
        author.origin,
      ]),
    )
    return id
  }

  /* The parity rows (FR-29) ----------------------------------------------------------------- */

  /** A new issue type of the team (admins). Gives its ID. */
  defineType(input: { name: string }, author: Author): string {
    return this.#setting('types', author, { name: input.name.trim() })
  }

  /** A new custom field of the team (admins). Gives its ID. */
  defineField(
    input: { name: string; kind: FieldKind; options: readonly string[] },
    author: Author,
  ): string {
    return this.#setting('fields', author, {
      name: input.name.trim(),
      kind: input.kind.value,
      options: input.options.map(option => option.trim()),
    })
  }

  /** A new template of an issue (admins). Gives its ID. */
  saveTemplate(
    input: {
      name: string
      type: string | null
      title: string
      priority: Priority
      labels: readonly string[]
    },
    author: Author,
  ): string {
    return this.#setting('templates', author, {
      name: input.name.trim(),
      type: input.type,
      title: input.title,
      priority: input.priority.value,
      labels: [...input.labels],
    })
  }

  /** A new automation rule (admins): when an issue moves to `state`, set `field`. */
  saveRule(
    input: { name: string; state: string; field: RuleField; value: string | null },
    author: Author,
  ): string {
    return this.#setting('rules', author, {
      name: input.name.trim(),
      state: input.state,
      field: input.field.value,
      value: input.value,
    })
  }

  /** Deletes a type, a field, a template or a rule (admins). */
  deleteSetting(map: SettingMap, id: string, author: Author): void {
    this.#write(author, [[map, id, undefined, author.origin]])
  }

  /** Sets the value of a custom field on an issue, or deletes it with null. */
  setValue(issue: string, field: string, value: string | number | null, author: Author): void {
    this.#write(author, [['values', `${issue}/${field}`, value ?? undefined, author.origin]])
  }

  /** A new issue from a template: its type, priority and labels, with `title`. Gives its ID. */
  createFromTemplate(template: string, title: string, author: Author): string {
    const found = templates(this).find(t => t.id === template)
    if (!found)
      throw new DocRefused([{ problem: DocProblem.BadValue, map: 'templates', key: template }])
    const id = this.createIssue({ title, priority: found.priority }, author)
    const writes: Write[] = []
    if (found.type !== null) writes.push(['issues', `${id}/type`, found.type, author.origin])
    if (found.labels.length > 0)
      writes.push(['issues', `${id}/labels`, [...found.labels], author.origin])
    if (writes.length > 0) this.#write(author, writes)
    return id
  }

  /** Writes the field of a rule on an issue, as the server. A bad value writes nothing. */
  applyRule(issue: Issue, rule: Rule, author: Author): void {
    const value =
      rule.field === RuleField.Label
        ? issue.labels.includes(rule.value!)
          ? undefined
          : [...issue.labels, rule.value!]
        : rule.value
    if (value === undefined) return
    try {
      const field = rule.field === RuleField.Label ? 'labels' : rule.field.value
      this.#write(author, [['issues', `${issue.id}/${field}`, value, author.origin]])
    } catch (error) {
      if (!(error instanceof DocRefused)) throw error
    }
  }

  #setting(map: SettingMap, author: Author, fields: Record<string, JsonValue>): string {
    const id = crypto.randomUUID()
    this.#write(author, [
      [map, id, { ...fields, by: author.actor.id, at: author.at }, author.origin],
    ])
    return id
  }

  /* The writers of the server (FR-37) ------------------------------------------------------ */

  /** Sets the role of a person in the team (FR-29), or removes it with null. */
  setRole(login: string, role: TeamRole | null): void {
    this.#write(SERVER, [['roles', login, role?.value, SERVER_ORIGIN]])
  }

  /** Records that a rule ran for one change of state. */
  markFired(key: string, at: number): void {
    this.#write(SERVER, [['fired', key, at, SERVER_ORIGIN]])
  }

  /** Sets a setting of the team as the server, for example a Linear workflow (FR-27). */
  setTeam(field: 'name' | 'workflow' | 'backing', value: JsonValue): void {
    this.#write(SERVER, [['team', field, value, SERVER_ORIGIN]])
  }

  giveTeamKey(key: string): void {
    this.#write(SERVER, [['team', 'key', key, SERVER_ORIGIN]])
  }

  giveKey(id: string, key: string): void {
    this.#write(SERVER, [['issues', `${id}/key`, key, SERVER_ORIGIN]])
  }

  addAlias(alias: string, id: string): void {
    this.#write(SERVER, [['aliases', alias, id, SERVER_ORIGIN]])
  }

  /**
   * Checks each write with the checks of the server, then writes them in order. DocHandle has
   * no transaction over two maps, so each write is its own update.
   */
  #write(author: Author, writes: Write[]): void {
    const pending = new Map(writes.map(([map, key, value]) => [`${map}\0${key}`, value]))
    const view = (map: MapName, key: string) => {
      const id = `${map}\0${key}`
      return pending.has(id) ? pending.get(id) : this.doc.map(map).get(key)
    }
    const problems = checkAll(
      writes.map(([map, key, after]) => ({ map, key, before: this.doc.map(map).get(key), after })),
      view,
      author.actor,
    )
    if (problems.length > 0) throw new DocRefused(problems)
    for (const [map, key, value, origin] of writes) {
      if (value === undefined) this.doc.map(map).delete(key, origin)
      else this.doc.map(map).set(key, value, origin)
    }
  }
}

const estimateWire = (estimate: EstimateInput): JsonValue => ({
  min: estimate.min ?? null,
  median: estimate.median ?? null,
  max: estimate.max ?? null,
})

function checkAll(
  changes: Change[],
  view: (map: MapName, key: string) => JsonValue | undefined,
  actor: Actor,
): Refusal[] {
  return changes.flatMap(change => {
    const problem = checkChange(change, view, actor)
    return problem ? [{ problem, map: change.map, key: change.key }] : []
  })
}

/**
 * The problems of a client update to the team document, for `validateUpdate` of the server
 * (WI-12). It applies the update to a copy of `current`, so `current` does not change. No
 * problem: the server stores and relays the update. `actor` is the user of the session, or
 * `SERVER_ACTOR` for the writes of the server only.
 */
export function checkUpdate(current: DocHandle, update: Uint8Array, actor: Actor): Refusal[] {
  const copy = current.engine.load(current.snapshot())
  try {
    const changed = new Map<string, [MapName, string]>()
    for (const map of MAPS)
      copy.map(map).onChange(keys => {
        for (const key of keys) changed.set(`${map}\0${key}`, [map, key])
      })
    try {
      copy.applyUpdate(update)
    } catch {
      return [{ problem: DocProblem.BadValue, map: 'issues', key: '' }]
    }
    const changes = [...changed.values()].map(([map, key]) => ({
      map,
      key,
      before: current.map(map).get(key),
      after: copy.map(map).get(key),
    }))
    return checkAll(changes, (map, key) => copy.map(map).get(key), actor)
  } finally {
    copy.destroy()
  }
}
