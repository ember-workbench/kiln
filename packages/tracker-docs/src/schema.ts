// The schema of the team document (Kiln Tracker PRD FR-8 to FR-11, FR-37 and DEC-10): the names
// of the documents and the maps, the Millwork values of the entries, and the check of each
// change. The writers of `TeamDoc` and `checkUpdate` (for `validateUpdate` of the server) use
// the same check, so a form and the server refuse the same changes.
//
// The team document has one shared map for each kind of entry. Each fact is one key, so two
// peers that change different facts never lose a change (FR-10):
//
//   team       key, name, scale, workflow            the settings of the team (FR-8)
//   issues     <id>/<field>                          one key for each field of an issue (FR-9)
//   relations  <from>/<kind>/<to>                    one key for each relation (FR-10)
//   events     <id>/<event id>                       one key for each change of state (FR-11)
//   aliases    <old key>                             the issue ID of an old key (FR-37)
//   views      <view id>                             a saved view of a person or the team (FR-21)
//   projects   <id>/<field>                          one key for each field of a project (FR-23)
//   initiatives <id>/<field>                         one key for each field of an initiative
//   cycles     <id>/<field>                          one key for each field of a cycle
//   milestones <project id>/<milestone id>           a milestone of a project
//   updates    <project id>/<update id>              a project update, of its author only
//   subscriptions <issue id>/<login>                 a person who follows an issue
//   attachments <issue id>/<attachment id>           an https link on an issue, of its author only
//   inbox      <login>                               the time up to which a person read the inbox
//   types, fields, templates, rules, values, roles and fired: see parity.ts (FR-29)
import type { JsonValue } from '@dovetail-ts/crdt'
import {
  defineValue,
  list,
  num,
  one,
  orNull,
  readValue,
  text,
  type Read,
  type ValueClass,
} from '@kiln/github'
import { checkEstimate, DEFAULT_SCALE, parseKey, PREFIX, StateCategory } from '@kiln/tracker'
import {
  ActorKind,
  Backing,
  DocProblem,
  IssueColumn,
  IssueDimension,
  Priority,
  ProjectHealth,
  ProjectStatus,
  RelationKind,
  TeamRole,
  ViewLayout,
} from './enums.ts'
import { checkParityChange, roleIn } from './parity.ts'
import { RANK } from './rank.ts'

/** The name of the team document in the room `team:<KEY>`. */
export const TEAM_DOC = 'issues'

/** The name of the text document of an issue: its description and its comment threads. */
export const issueTextDoc = (id: string): string => `issue:${id}`

/** The Tiptap field of an issue text. Dovetail keeps the comment threads in its own maps. */
export const DESCRIPTION = 'description'

/** The shared maps of the team document. */
export const MAPS = [
  'team',
  'issues',
  'relations',
  'events',
  'aliases',
  'views',
  'projects',
  'initiatives',
  'cycles',
  'milestones',
  'updates',
  'subscriptions',
  'attachments',
  'inbox',
  'types',
  'fields',
  'templates',
  'rules',
  'values',
  'roles',
  'fired',
] as const
export type MapName = (typeof MAPS)[number]

/** A client makes the ID of an issue (FR-37): a UUID, never a key. */
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const isId = (text: string): boolean => ID.test(text)

/* The values ------------------------------------------------------------------------------- */

export interface EstimateWire {
  min: number | null
  median: number | null
  max: number | null
}
export const EstimateValue = defineValue<EstimateWire>('tracker-estimate', {
  min: orNull(num()),
  median: orNull(num()),
  max: orNull(num()),
})

export interface WorkflowStateWire {
  id: string
  name: string
  category: string
}
export const WorkflowStateValue = defineValue<WorkflowStateWire>('tracker-workflow-state', {
  id: text(),
  name: text(),
  category: text(),
})
const WorkflowValue = defineValue<{ states: WorkflowStateWire[] }>('tracker-workflow', {
  states: list(one(WorkflowStateValue)),
})

export interface RelationWire {
  by: string
  at: number
}
export const RelationValue = defineValue<RelationWire>('tracker-relation', {
  by: text(),
  at: num(),
})

export interface ActorWire {
  kind: string
  id: string
}
export interface EventWire {
  from: string | null
  to: string
  at: number
  actor: ActorWire
}
const ActorValue = defineValue<ActorWire>('tracker-actor', { kind: text(), id: text() })
export const EventValue = defineValue<EventWire>('tracker-event', {
  from: orNull(text()),
  to: text(),
  at: num(),
  actor: one(ActorValue),
})

// A type, not an interface, so a filters object is a JsonValue.
export type ViewFiltersWire = {
  state: string[]
  assignee: string[]
  priority: string[]
  project: string[]
  cycle: string[]
}
const ViewFiltersValue = defineValue<ViewFiltersWire>('tracker-view-filters', {
  state: list(text()),
  assignee: list(text()),
  priority: list(text()),
  project: list(text()),
  cycle: list(text()),
})

/** A saved view (FR-21): `owner` is the login of a view of a person, or null for the team. */
export interface SavedViewWire {
  name: string
  owner: string | null
  layout: string
  group: string
  swimlanes: string | null
  columns: string[]
  filters: ViewFiltersWire
  /** The filters on custom fields, as `<field id>=<value>` (FR-29). */
  fields: string[]
  by: string
  at: number
}
export const SavedViewValue = defineValue<SavedViewWire>('tracker-saved-view', {
  name: text(),
  owner: orNull(text()),
  layout: text(),
  group: text(),
  swimlanes: orNull(text()),
  columns: list(text()),
  filters: one(ViewFiltersValue),
  fields: list(text()),
  by: text(),
  at: num(),
})

/** The longest name of a saved view. */
export const VIEW_NAME_MAX = 80

/** The saved view of a raw entry, or undefined when Kiln cannot read it or a value is unknown. */
export function readSavedView(raw: unknown) {
  // A view saved before the custom fields (FR-29) has no `fields`: it has no filter on them.
  const full =
    raw !== null && typeof raw === 'object' && !Array.isArray(raw) && !('fields' in raw)
      ? { ...raw, fields: [] }
      : raw
  const read = readOr(SavedViewValue, full)
  if (!read) return undefined
  const name = read.name.trim()
  const swimlanes = read.swimlanes === null ? null : IssueDimension.valueFor(read.swimlanes)
  const ok =
    name.length > 0 &&
    read.name.length <= VIEW_NAME_MAX &&
    ViewLayout.valueFor(read.layout) !== undefined &&
    IssueDimension.valueFor(read.group) !== undefined &&
    swimlanes !== undefined &&
    swimlanes !== IssueDimension.State &&
    read.columns.every(column => IssueColumn.valueFor(column) !== undefined)
  return ok ? read : undefined
}

/** The longest name of a project, an initiative, a cycle or a milestone. */
export const NAME_MAX = 120
/** The longest text of a project update. The team document stays small (DEC-10). */
export const UPDATE_MAX = 2000
/** The longest title of an attachment. */
export const TITLE_MAX = 200

const DATE = /^\d{4}-\d{2}-\d{2}$/
const isDate = (raw: unknown) => typeof raw === 'string' && DATE.test(raw)
const isName = (raw: unknown) =>
  typeof raw === 'string' && raw.trim().length > 0 && raw.length <= NAME_MAX

export interface MilestoneWire {
  name: string
  target: string | null
  by: string
  at: number
}
export const MilestoneValue = defineValue<MilestoneWire>('tracker-milestone', {
  name: text(),
  target: orNull(text()),
  by: text(),
  at: num(),
})

export interface ProjectUpdateWire {
  health: string
  body: string
  by: string
  at: number
}
export const ProjectUpdateValue = defineValue<ProjectUpdateWire>('tracker-project-update', {
  health: text(),
  body: text(),
  by: text(),
  at: num(),
})

export interface AttachmentWire {
  title: string
  url: string
  by: string
  at: number
}
export const AttachmentValue = defineValue<AttachmentWire>('tracker-attachment', {
  title: text(),
  url: text(),
  by: text(),
  at: num(),
})

const SubscriptionValue = defineValue<{ at: number }>('tracker-subscription', { at: num() })

/** An https link, as the links of `links.json` (FR-7): Kiln opens no other scheme. */
const isHttps = (raw: string) => {
  try {
    return new URL(raw).protocol === 'https:'
  } catch {
    return false
  }
}

/** The entry of a map with an author (`by`), or undefined when Kiln cannot read it. */
export function readOwned(map: MapName, raw: unknown): { by: string } | undefined {
  switch (map) {
    case 'milestones': {
      const read = readOr(MilestoneValue, raw)
      return read && isName(read.name) && (read.target === null || isDate(read.target))
        ? read
        : undefined
    }
    case 'updates': {
      const read = readOr(ProjectUpdateValue, raw)
      return read &&
        ProjectHealth.valueFor(read.health) !== undefined &&
        read.body.trim().length > 0 &&
        read.body.length <= UPDATE_MAX
        ? read
        : undefined
    }
    case 'attachments': {
      const read = readOr(AttachmentValue, raw)
      return read &&
        read.title.trim().length > 0 &&
        read.title.length <= TITLE_MAX &&
        isHttps(read.url)
        ? read
        : undefined
    }
    default:
      return undefined
  }
}

/** The subscription of a raw entry, or undefined. */
export const readSubscription = (raw: unknown) => readOr(SubscriptionValue, raw)

/** The three numbers of an estimate as a plain object, or undefined. */
export function readEstimate(raw: unknown): EstimateWire | undefined {
  const read = readOr(EstimateValue, raw)
  return read && { min: read.min, median: read.median, max: read.max }
}

/** The value of `raw`, or undefined when Kiln cannot read it. */
export function readOr<W>(cls: ValueClass<W>, raw: unknown): Read<W> | undefined {
  try {
    return readValue(cls, raw).value
  } catch {
    return undefined
  }
}

/* The workflow ----------------------------------------------------------------------------- */

export interface WorkflowState {
  id: string
  name: string
  category: StateCategory
}

/** The default workflow of a new team (FR-8): one state for each category. */
export const DEFAULT_WORKFLOW: readonly WorkflowState[] = [
  { id: 'triage', name: 'Triage', category: StateCategory.Triage },
  { id: 'backlog', name: 'Backlog', category: StateCategory.Backlog },
  { id: 'todo', name: 'Todo', category: StateCategory.Todo },
  { id: 'started', name: 'In progress', category: StateCategory.Started },
  { id: 'review', name: 'In review', category: StateCategory.Review },
  { id: 'done', name: 'Done', category: StateCategory.Done },
  { id: 'in-release', name: 'In release', category: StateCategory.InRelease },
  { id: 'live', name: 'Live', category: StateCategory.Live },
  { id: 'canceled', name: 'Canceled', category: StateCategory.Canceled },
]

export const workflowWire = (states: readonly WorkflowState[]): JsonValue =>
  states.map(s => ({ id: s.id, name: s.name, category: s.category.value }))

/** The workflow of a raw `team/workflow` value, or undefined when a state is bad. */
export function readWorkflow(raw: unknown): WorkflowState[] | undefined {
  const read = readOr(WorkflowValue, { states: raw })
  if (!read || read.states.length === 0) return undefined
  const states = read.states.map(s => ({
    id: s.id,
    name: s.name,
    category: StateCategory.valueFor(s.category),
  }))
  return states.every(s => s.category) ? (states as WorkflowState[]) : undefined
}

const isScale = (raw: unknown): raw is number[] =>
  Array.isArray(raw) &&
  raw.length > 0 &&
  raw.every(n => typeof n === 'number' && Number.isFinite(n) && n > 0)

export const readScale = (raw: unknown): readonly number[] => (isScale(raw) ? raw : DEFAULT_SCALE)

/* The fields of an issue ------------------------------------------------------------------- */

const isText = (raw: unknown) => typeof raw === 'string' && raw.length > 0
const isTextOrNull = (raw: unknown) => raw === null || isText(raw)

/** The check of each field of an issue (FR-9). Only the server writes `key`. */
export const FIELDS = {
  title: (raw: unknown) => isText(raw) && (raw as string).trim().length > 0,
  state: isText,
  priority: (raw: unknown) => typeof raw === 'string' && Priority.valueFor(raw) !== undefined,
  estimate: (raw: unknown) => {
    const read = readEstimate(raw)
    return read !== undefined && Object.values(read).every(n => n === null || n > 0)
  },
  assignee: isTextOrNull,
  labels: (raw: unknown) => Array.isArray(raw) && raw.every(isText),
  parent: (raw: unknown) => raw === null || (typeof raw === 'string' && isId(raw)),
  project: isTextOrNull,
  cycle: isTextOrNull,
  /** The ID of a milestone of the project of the issue (FR-23), or null. */
  milestone: (raw: unknown) => raw === null || (typeof raw === 'string' && isId(raw)),
  due: (raw: unknown) => raw === null || isDate(raw),
  flag: isTextOrNull,
  /** The plan and the work item of an imported issue: <repo>/prd/<folder>#WI-n (FR-14). */
  import: isTextOrNull,
  rank: (raw: unknown) => typeof raw === 'string' && RANK.test(raw),
  createdAt: (raw: unknown) => typeof raw === 'number' && Number.isFinite(raw),
  createdBy: isText,
  key: (raw: unknown) => typeof raw === 'string' && parseKey(raw) !== null,
  /** The ID of an issue type of the team (FR-29), or null. `checkChange` checks that it exists. */
  type: (raw: unknown) => raw === null || (typeof raw === 'string' && isId(raw)),
} satisfies Record<string, (raw: unknown) => boolean>

export type IssueField = keyof typeof FIELDS

const isField = (name: string): name is IssueField => Object.hasOwn(FIELDS, name)

/** The old key of an issue of GitHub Issues: owner/repo#n (FR-27). */
export const GITHUB_ISSUE = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+#[1-9]\d*$/

/* The check of a change -------------------------------------------------------------------- */

/** One key that a change sets (`after`) or deletes (`after` undefined). */
export interface Change {
  map: MapName
  key: string
  before: JsonValue | undefined
  after: JsonValue | undefined
}

/** The value of a key after the change, for the checks that read other keys. */
export type View = (map: MapName, key: string) => JsonValue | undefined

export interface Refusal {
  problem: DocProblem
  map: MapName
  key: string
}

const TEAM_FIELDS: Record<string, (raw: unknown) => boolean> = {
  key: raw => typeof raw === 'string' && PREFIX.test(raw),
  name: isText,
  scale: isScale,
  workflow: raw => readWorkflow(raw) !== undefined,
  backing: raw => typeof raw === 'string' && Backing.valueFor(raw) !== undefined,
}

const CREATED = {
  createdAt: (raw: unknown) => typeof raw === 'number' && Number.isFinite(raw),
  createdBy: isText,
}

/** The fields of the projects, the initiatives and the cycles (FR-23). */
export const ENTITY_FIELDS = {
  projects: {
    name: isName,
    lead: isTextOrNull,
    status: (raw: unknown) => typeof raw === 'string' && ProjectStatus.valueFor(raw) !== undefined,
    initiative: (raw: unknown) => raw === null || (typeof raw === 'string' && isId(raw)),
    ...CREATED,
  },
  initiatives: { name: isName, ...CREATED },
  cycles: {
    name: isName,
    start: isDate,
    end: isDate,
    capacity: (raw: unknown) =>
      raw === null || (typeof raw === 'number' && Number.isFinite(raw) && raw > 0),
    ...CREATED,
  },
} satisfies Record<string, Record<string, (raw: unknown) => boolean>>

export type EntityMap = keyof typeof ENTITY_FIELDS

/** The name and the creation do not change: the issues point at a project or a cycle by name. */
const FIXED = ['name', 'createdAt', 'createdBy']

/** Who sends a change: the user of the session, or the server. */
export interface Actor {
  kind: ActorKind
  id: string
}

/** The actor of the writes of the server. Only the server writes as another actor. */
export const SERVER_ACTOR: Actor = { kind: ActorKind.Server, id: 'kiln' }

/** The problem of one change, or null. `actor` is who sends it. */
export function checkChange(change: Change, view: View, actor: Actor): DocProblem | null {
  const server = isServer(actor)
  const { map, key, before, after } = change
  // Linear is the only source of a Linear-backed team: only the server writes its document.
  if (!server && view('team', 'backing') === Backing.Linear.value) return DocProblem.LinearBacked
  if (actor.kind === ActorKind.Agent && !agentMayWrite(change, view, actor))
    return DocProblem.AgentOnly
  // A guest of the team reads only (FR-29). A reader still marks its own inbox and follows an
  // issue: the checks of `inbox` and `subscriptions` below keep these writes in its own name.
  if (
    actor.kind === ActorKind.Person &&
    map !== 'inbox' &&
    map !== 'subscriptions' &&
    roleIn(view, actor.id) === TeamRole.Guest
  )
    return DocProblem.ReadOnly
  switch (map) {
    case 'types':
    case 'fields':
    case 'templates':
    case 'rules':
    case 'values':
    case 'roles':
    case 'fired':
      return checkParityChange({ map, key, after, actor, server }, view)
    case 'team': {
      if ((key === 'key' || key === 'backing') && !server) return DocProblem.ServerOnly
      const check = TEAM_FIELDS[key]
      if (!check || (after !== undefined && !check(after))) return DocProblem.BadValue
      return null
    }
    case 'aliases':
      if (!server) return DocProblem.ServerOnly
      if (parseKey(key) === null && !GITHUB_ISSUE.test(key)) return DocProblem.BadValue
      return after === undefined || (typeof after === 'string' && isId(after))
        ? null
        : DocProblem.NotAnId
    case 'issues': {
      const [id = '', field = '', ...rest] = key.split('/')
      if (!isId(id)) return DocProblem.NotAnId
      if (field === 'key' && !server) return DocProblem.ServerOnly
      if (rest.length > 0 || !isField(field)) return DocProblem.BadValue
      if (after === undefined) return null
      if (!FIELDS[field](after)) return DocProblem.BadValue
      // The creation of an issue does not change: it names its first author.
      const created = field === 'createdBy' || field === 'createdAt'
      if (created && !server && before !== undefined && before !== after) return DocProblem.Created
      if (field === 'createdBy' && !server && after !== actor.id) return DocProblem.NotYou
      if (field === 'state') return checkState(id, before, after as string, view, actor)
      if (field === 'type' && after !== null && view('types', after as string) === undefined)
        return DocProblem.BadValue
      return null
    }
    case 'relations': {
      const [from = '', kind = '', to = '', ...rest] = key.split('/')
      if (!isId(from) || !isId(to)) return DocProblem.NotAnId
      if (rest.length > 0 || from === to || RelationKind.valueFor(kind) === undefined)
        return DocProblem.BadValue
      if (after === undefined) return null
      const read = readOr(RelationValue, after)
      if (!read) return DocProblem.BadValue
      return server || read.by === actor.id ? null : DocProblem.NotYou
    }
    case 'views': {
      // A view of the team is for each member. A view of a person is for that person only.
      if (!isId(key)) return DocProblem.NotAnId
      const old = before === undefined ? undefined : readSavedView(before)
      if (!server && old && old.owner !== null && old.owner !== actor.id) return DocProblem.NotYou
      if (after === undefined) return null
      const view = readSavedView(after)
      if (!view) return DocProblem.BadValue
      if (server) return null
      return view.by === actor.id && (view.owner === null || view.owner === actor.id)
        ? null
        : DocProblem.NotYou
    }
    case 'projects':
    case 'initiatives':
    case 'cycles':
      return checkEntity(map, change, view, actor)
    case 'milestones':
    case 'updates':
    case 'attachments': {
      // A milestone is of the team. An update and an attachment are of their author only.
      const [parent = '', id = '', ...rest] = key.split('/')
      if (!isId(parent) || !isId(id)) return DocProblem.NotAnId
      if (rest.length > 0) return DocProblem.BadValue
      const old = before === undefined ? undefined : readOwned(map, before)
      if (!server && map !== 'milestones' && old && old.by !== actor.id) return DocProblem.NotYou
      if (after === undefined) return null
      const read = readOwned(map, after)
      if (!read) return DocProblem.BadValue
      return server || read.by === actor.id ? null : DocProblem.NotYou
    }
    case 'subscriptions': {
      // A person subscribes and unsubscribes only that person.
      const [issue = '', login = '', ...rest] = key.split('/')
      if (!isId(issue)) return DocProblem.NotAnId
      if (rest.length > 0 || !isText(login)) return DocProblem.BadValue
      if (!server && login !== actor.id) return DocProblem.NotYou
      return after === undefined || readSubscription(after) ? null : DocProblem.BadValue
    }
    case 'inbox':
      if (!server && key !== actor.id) return DocProblem.NotYou
      return after === undefined || (typeof after === 'number' && Number.isFinite(after))
        ? null
        : DocProblem.BadValue
    case 'events': {
      // The history only grows (FR-11): nobody changes or deletes a change of state.
      if (before !== undefined) return DocProblem.HistoryChanged
      const [id = '', event = '', ...rest] = key.split('/')
      if (!isId(id)) return DocProblem.NotAnId
      if (rest.length > 0 || !isText(event)) return DocProblem.BadValue
      const read = readOr(EventValue, after)
      if (!read || !ActorKind.valueFor(read.actor.kind)) return DocProblem.BadValue
      // GitHub and Benchdog events come from the server; a client writes only its own events.
      const self = read.actor.kind === actor.kind.value && read.actor.id === actor.id
      return server || self ? null : DocProblem.NotYou
    }
  }
}

/** The server writes as itself, or as Linear for the mirror of a Linear-backed team. */
const isServer = (actor: Actor) =>
  actor.kind === ActorKind.Server || actor.kind === ActorKind.Linear

function checkEntity(map: EntityMap, change: Change, view: View, actor: Actor) {
  const server = isServer(actor)
  const { key, before, after } = change
  const [id = '', field = '', ...rest] = key.split('/')
  if (!isId(id)) return DocProblem.NotAnId
  const fields: Record<string, (raw: unknown) => boolean> = ENTITY_FIELDS[map]
  if (rest.length > 0 || !Object.hasOwn(fields, field)) return DocProblem.BadValue
  if (!server && FIXED.includes(field) && before !== undefined && before !== after)
    return DocProblem.Fixed
  if (after === undefined) return null
  if (!fields[field]!(after)) return DocProblem.BadValue
  if (field === 'createdBy' && !server && after !== actor.id) return DocProblem.NotYou
  if (map === 'cycles' && (field === 'start' || field === 'end')) {
    const start = field === 'start' ? after : view(map, `${id}/start`)
    const end = field === 'end' ? after : view(map, `${id}/end`)
    if (typeof start === 'string' && typeof end === 'string' && end < start)
      return DocProblem.BadValue
  }
  return null
}

/** The categories that an agent may not move an issue to; Done and later give `AgentDone`. */
const NOT_FOR_AGENTS: readonly StateCategory[] = [
  StateCategory.Triage,
  StateCategory.Backlog,
  StateCategory.Todo,
  StateCategory.Canceled,
]

/**
 * An agent takes an issue, moves it, and writes its own events, and nothing more (FR-28, the
 * Security section of the Tracker PRD). The other checks still run after this one.
 */
function agentMayWrite({ map, key, before, after }: Change, view: View, actor: Actor): boolean {
  if (map === 'events') return true
  if (map !== 'issues') return false
  const [id, field] = key.split('/')
  // An agent takes an issue that nobody has, in its own name, or lets go of its own issue.
  if (field === 'assignee')
    return (
      ((before ?? null) === null && after === actor.id) ||
      (before === actor.id && (after ?? null) === null)
    )
  if (field !== 'state') return false
  // An agent moves only its own issue. The view is after the update, so a take moves too.
  if (view('issues', `${id}/assignee`) !== actor.id) return false
  const workflow = readWorkflow(view('team', 'workflow')) ?? DEFAULT_WORKFLOW
  const to = workflow.find(s => s.id === after)?.category
  return to !== undefined && !NOT_FOR_AGENTS.includes(to)
}

const PAST_DONE: readonly StateCategory[] = [
  StateCategory.Done,
  StateCategory.InRelease,
  StateCategory.Live,
]

const RELEASE: readonly StateCategory[] = [StateCategory.InRelease, StateCategory.Live]

/** A state of the workflow; a move out of Triage needs a full estimate (FR-9). */
function checkState(
  id: string,
  before: JsonValue | undefined,
  after: string,
  view: View,
  actor: Actor,
) {
  const workflow = readWorkflow(view('team', 'workflow')) ?? DEFAULT_WORKFLOW
  const categoryOf = (state: unknown) => workflow.find(s => s.id === state)?.category
  const to = categoryOf(after)
  if (!to) return DocProblem.UnknownState
  // An agent cannot move an issue to Done, or past it to In release or Live (FR-28).
  if (actor.kind === ActorKind.Agent && PAST_DONE.includes(to)) return DocProblem.AgentDone
  // In release and Live come from GitHub and Benchdog, through the server (Tracker PRD, Issues).
  if (actor.kind === ActorKind.Person && RELEASE.includes(to)) return DocProblem.ReleaseStage
  // A new issue, or an issue in a state that the workflow lost, counts as in Triage.
  const from = categoryOf(before) ?? StateCategory.Triage
  // A decline (Canceled) leaves Triage with no estimate, as in Linear (FR-23).
  if (to === StateCategory.Triage || to === StateCategory.Canceled) return null
  if (from !== StateCategory.Triage) return null
  // A mirror or an import keeps the state of its source, also with no estimate (FR-27).
  if (isServer(actor)) return null
  const estimate = readEstimate(view('issues', `${id}/estimate`)) ?? {}
  const scale = readScale(view('team', 'scale'))
  return checkEstimate(estimate, scale).length > 0 ? DocProblem.Estimate : null
}
