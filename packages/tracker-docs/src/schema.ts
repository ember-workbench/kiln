// The schema of the team document (Kiln Tracker PRD FR-8 to FR-11, FR-37 and DEC-10): the names
// of the documents and the maps, the Millwork values of the entries, and the check of each
// change. The writers of `TeamDoc` and `checkUpdate` (for `validateUpdate` of the server) use
// the same check, so a form and the server refuse the same changes.
//
// The team document has one shared map for each kind of entry. Each fact is one key, so two
// peers that change different facts never lose a change (FR-10):
//
//   team       key, name, workflow                   the settings of the team (FR-8)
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
import { checkEstimate, parseKey, PREFIX, StateCategory } from '@kiln/tracker'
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

/** A view saved before the custom fields (FR-29) has no `fields`: it has no filter on them. */
const withFields = (raw: unknown) =>
  raw !== null && typeof raw === 'object' && !Array.isArray(raw) && !('fields' in raw)
    ? { ...raw, fields: [] }
    : raw

/** True for no swimlanes, or for a dimension that is not the state: the columns are the states. */
function isSwimlane(raw: string | null): boolean {
  if (raw === null) return true
  const dimension = IssueDimension.valueFor(raw)
  return dimension !== undefined && dimension !== IssueDimension.State
}

/** The saved view of a raw entry, or undefined when Kiln cannot read it or a value is unknown. */
export function readSavedView(raw: unknown) {
  const read = readOr(SavedViewValue, withFields(raw))
  if (!read) return undefined
  const ok =
    read.name.trim().length > 0 &&
    read.name.length <= VIEW_NAME_MAX &&
    ViewLayout.valueFor(read.layout) !== undefined &&
    IssueDimension.valueFor(read.group) !== undefined &&
    isSwimlane(read.swimlanes) &&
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

function readMilestone(raw: unknown) {
  const read = readOr(MilestoneValue, raw)
  if (!read || !isName(read.name)) return undefined
  return read.target === null || isDate(read.target) ? read : undefined
}

function readUpdate(raw: unknown) {
  const read = readOr(ProjectUpdateValue, raw)
  if (!read || ProjectHealth.valueFor(read.health) === undefined) return undefined
  return read.body.trim().length > 0 && read.body.length <= UPDATE_MAX ? read : undefined
}

function readAttachment(raw: unknown) {
  const read = readOr(AttachmentValue, raw)
  if (!read || !isHttps(read.url)) return undefined
  return read.title.trim().length > 0 && read.title.length <= TITLE_MAX ? read : undefined
}

/** The entry of a map with an author (`by`), or undefined when Kiln cannot read it. */
export function readOwned(map: MapName, raw: unknown): { by: string } | undefined {
  switch (map) {
    case 'milestones':
      return readMilestone(raw)
    case 'updates':
      return readUpdate(raw)
    case 'attachments':
      return readAttachment(raw)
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

/* The fields of an issue ------------------------------------------------------------------- */

const isText = (raw: unknown) => typeof raw === 'string' && raw.length > 0
const isTextOrNull = (raw: unknown) => raw === null || isText(raw)

/** The check of each field of an issue (FR-9). Only the server writes `key`. */
export const FIELDS = {
  title: (raw: unknown) => isText(raw) && (raw as string).trim().length > 0,
  state: isText,
  priority: (raw: unknown) => typeof raw === 'string' && Priority.valueFor(raw) !== undefined,
  /** The estimate in days (time-estimates plan, 2026-12-14). The old field `estimate` was in points. */
  time: (raw: unknown) => {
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

/** The server writes as itself, or as Linear for the mirror of a Linear-backed team. */
const isServer = (actor: Actor) =>
  actor.kind === ActorKind.Server || actor.kind === ActorKind.Linear

/** A change, with the view after it and who sends it. `server` is true for the server. */
interface Check extends Change {
  view: View
  actor: Actor
  server: boolean
}

/** The problem of one change, or null. `actor` is who sends it. */
export function checkChange(change: Change, view: View, actor: Actor): DocProblem | null {
  const check: Check = { ...change, view, actor, server: isServer(actor) }
  return checkActor(check) ?? CHECKS.get(change.map)?.(check) ?? null
}

/** The writes that this actor may not make in this team, whatever the value is. */
function checkActor(check: Check): DocProblem | null {
  const { map, key, view, actor, server } = check
  // Linear is the only source of a Linear-backed team: only the server writes its document. The
  // estimate in days is the exception: Linear keeps points, so the estimate stays in Kiln (D3).
  const kilnOnly = map === 'issues' && key.endsWith('/time')
  if (!server && !kilnOnly && view('team', 'backing') === Backing.Linear.value)
    return DocProblem.LinearBacked
  if (actor.kind === ActorKind.Agent && !agentMayWrite(check)) return DocProblem.AgentOnly
  if (actor.kind === ActorKind.Person && !personMayWrite(check)) return DocProblem.ReadOnly
  return null
}

/**
 * A guest of the team reads only (FR-29). A reader still marks its own inbox and follows an
 * issue: the checks of `inbox` and `subscriptions` below keep these writes in its own name.
 */
const personMayWrite = ({ map, view, actor }: Check) =>
  map === 'inbox' || map === 'subscriptions' || roleIn(view, actor.id) !== TeamRole.Guest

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
function agentMayWrite(check: Check): boolean {
  if (check.map === 'events') return true
  if (check.map !== 'issues') return false
  const [id, field] = check.key.split('/')
  if (field === 'assignee') return agentMayAssign(check)
  return field === 'state' && agentMayMove(check, id)
}

/** An agent takes an issue that nobody has, in its own name, or lets go of its own issue. */
function agentMayAssign({ before = null, after = null, actor }: Check): boolean {
  if (before === null) return after === actor.id
  return before === actor.id && after === null
}

/** An agent moves only its own issue. The view is after the update, so a take moves too. */
function agentMayMove({ after, view, actor }: Check, id: string | undefined): boolean {
  if (view('issues', `${id}/assignee`) !== actor.id) return false
  const to = categoryOf(view, after)
  return to !== undefined && !NOT_FOR_AGENTS.includes(to)
}

/** The category of a state in the workflow of the team, or undefined for no such state. */
function categoryOf(view: View, state: unknown): StateCategory | undefined {
  const workflow = readWorkflow(view('team', 'workflow')) ?? DEFAULT_WORKFLOW
  return workflow.find(s => s.id === state)?.category
}

/* The check of each map -------------------------------------------------------------------- */

/** The two parts of a key. A missing part is an empty text. `extra` is true for more parts. */
function pairOf(key: string) {
  const [first = '', second = '', ...rest] = key.split('/')
  return { first, second, extra: rest.length > 0 }
}

/** A client writes an entry only in its own name. The server writes in each name. */
const checkName = ({ actor, server }: Check, name: string): DocProblem | null =>
  server || name === actor.id ? null : DocProblem.NotYou

function checkTeam({ key, after, server }: Check): DocProblem | null {
  if ((key === 'key' || key === 'backing') && !server) return DocProblem.ServerOnly
  if (!Object.hasOwn(TEAM_FIELDS, key)) return DocProblem.BadValue
  return after === undefined || TEAM_FIELDS[key]!(after) ? null : DocProblem.BadValue
}

function checkAlias({ key, after, server }: Check): DocProblem | null {
  if (!server) return DocProblem.ServerOnly
  if (parseKey(key) === null && !GITHUB_ISSUE.test(key)) return DocProblem.BadValue
  return after === undefined || (typeof after === 'string' && isId(after))
    ? null
    : DocProblem.NotAnId
}

function checkIssue(check: Check): DocProblem | null {
  const { first: id, second: field, extra } = pairOf(check.key)
  if (!isId(id)) return DocProblem.NotAnId
  if (field === 'key' && !check.server) return DocProblem.ServerOnly
  if (extra || !isField(field)) return DocProblem.BadValue
  if (check.after === undefined) return null
  return FIELDS[field](check.after) ? checkIssueValue(check, id, field) : DocProblem.BadValue
}

/** The rules of a good value of a field: the creation, the state and the type. */
function checkIssueValue(check: Check, id: string, field: IssueField): DocProblem | null {
  const { after, view } = check
  if (field === 'createdBy' || field === 'createdAt') return checkCreation(check, field)
  if (field === 'state') return checkState(check, id)
  const isGone = field === 'type' && after !== null && view('types', after as string) === undefined
  return isGone ? DocProblem.BadValue : null
}

/** The creation of an issue does not change: it names its first author. */
function checkCreation(check: Check, field: string): DocProblem | null {
  const { before, after, server } = check
  if (!server && before !== undefined && before !== after) return DocProblem.Created
  return field === 'createdBy' ? checkName(check, after as string) : null
}

const PAST_DONE: readonly StateCategory[] = [
  StateCategory.Done,
  StateCategory.InRelease,
  StateCategory.Live,
]

const RELEASE: readonly StateCategory[] = [StateCategory.InRelease, StateCategory.Live]

/** A state of the workflow; a move out of Triage needs a full estimate (FR-9). */
function checkState(check: Check, id: string): DocProblem | null {
  const { after, view } = check
  const to = categoryOf(view, after)
  if (!to) return DocProblem.UnknownState
  const refused = checkStage(check.actor, to)
  if (refused || !needsEstimate(check, to)) return refused
  const estimate = readEstimate(view('issues', `${id}/time`)) ?? {}
  return checkEstimate(estimate).length > 0 ? DocProblem.Estimate : null
}

/** The stages that a person or an agent does not give. */
function checkStage({ kind }: Actor, to: StateCategory): DocProblem | null {
  // An agent cannot move an issue to Done, or past it to In release or Live (FR-28).
  if (kind === ActorKind.Agent && PAST_DONE.includes(to)) return DocProblem.AgentDone
  // In release and Live come from GitHub and Benchdog, through the server (Tracker PRD, Issues).
  return kind === ActorKind.Person && RELEASE.includes(to) ? DocProblem.ReleaseStage : null
}

/** True for a move out of Triage to the work of the team. */
function needsEstimate({ before, view, server }: Check, to: StateCategory): boolean {
  // A mirror or an import keeps the state of its source, also with no estimate (FR-27).
  if (server) return false
  // A decline (Canceled) leaves Triage with no estimate, as in Linear (FR-23).
  if (to === StateCategory.Triage || to === StateCategory.Canceled) return false
  // A new issue, or an issue in a state that the workflow lost, counts as in Triage.
  return (categoryOf(view, before) ?? StateCategory.Triage) === StateCategory.Triage
}

/** True for `<from>/<kind>/<to>` with a kind that Kiln knows, between two issues. */
function isRelationKey([from, kind, to, ...rest]: string[]): boolean {
  return rest.length === 0 && from !== to && RelationKind.valueFor(kind as string) !== undefined
}

function checkRelation(check: Check): DocProblem | null {
  const { key, after } = check
  const parts = key.split('/')
  if (!isId(parts[0] as string) || !isId(parts[2] ?? '')) return DocProblem.NotAnId
  if (!isRelationKey(parts)) return DocProblem.BadValue
  if (after === undefined) return null
  const read = readOr(RelationValue, after)
  return read ? checkName(check, read.by) : DocProblem.BadValue
}

/** A view of the team is for each member. A view of a person is for that person only. */
const checkOwner = (check: Check, view: { owner: string | null } | undefined) =>
  view && view.owner !== null ? checkName(check, view.owner) : null

function checkView(check: Check): DocProblem | null {
  const { key, before, after } = check
  if (!isId(key)) return DocProblem.NotAnId
  const refused = before === undefined ? null : checkOwner(check, readSavedView(before))
  if (refused || after === undefined) return refused
  const view = readSavedView(after)
  return view ? (checkName(check, view.by) ?? checkOwner(check, view)) : DocProblem.BadValue
}

const checkEntityOf =
  (map: EntityMap) =>
  (check: Check): DocProblem | null => {
    const { first: id, second: field, extra } = pairOf(check.key)
    if (!isId(id)) return DocProblem.NotAnId
    const fields: Record<string, (raw: unknown) => boolean> = ENTITY_FIELDS[map]
    if (extra || !Object.hasOwn(fields, field)) return DocProblem.BadValue
    if (isFixed(check, field)) return DocProblem.Fixed
    if (check.after === undefined) return null
    return fields[field]!(check.after) ? checkEntityValue(check, id, field) : DocProblem.BadValue
  }

/** True for a change of a name or a creation that is there, also for a delete. */
const isFixed = ({ before, after, server }: Check, field: string) =>
  !server && FIXED.includes(field) && before !== undefined && before !== after

function checkEntityValue(check: Check, id: string, field: string): DocProblem | null {
  const { map, after, view } = check
  if (field === 'createdBy') return checkName(check, after as string)
  return map === 'cycles' && endsBeforeStart(view, id, field, after) ? DocProblem.BadValue : null
}

/** True when a new start or end of a cycle gives an end before the start. */
function endsBeforeStart(view: View, id: string, field: string, after: unknown): boolean {
  if (field !== 'start' && field !== 'end') return false
  const start = field === 'start' ? after : view('cycles', `${id}/start`)
  const end = field === 'end' ? after : view('cycles', `${id}/end`)
  return typeof start === 'string' && typeof end === 'string' && end < start
}

/** An update and an attachment are of their author only. A milestone is of the team. */
function checkAuthor(check: Check): DocProblem | null {
  if (check.before === undefined || check.map === 'milestones') return null
  const old = readOwned(check.map, check.before)
  return old ? checkName(check, old.by) : null
}

function checkOwned(check: Check): DocProblem | null {
  const { first: parent, second: id, extra } = pairOf(check.key)
  if (!isId(parent) || !isId(id)) return DocProblem.NotAnId
  if (extra) return DocProblem.BadValue
  const refused = checkAuthor(check)
  if (refused || check.after === undefined) return refused
  const read = readOwned(check.map, check.after)
  return read ? checkName(check, read.by) : DocProblem.BadValue
}

/** A person subscribes and unsubscribes only that person. */
function checkSubscription(check: Check): DocProblem | null {
  const { first: issue, second: login, extra } = pairOf(check.key)
  if (!isId(issue)) return DocProblem.NotAnId
  if (extra || !isText(login)) return DocProblem.BadValue
  const isGood = check.after === undefined || readSubscription(check.after) !== undefined
  return checkName(check, login) ?? (isGood ? null : DocProblem.BadValue)
}

function checkInbox(check: Check): DocProblem | null {
  const { key, after } = check
  const isGood = after === undefined || (typeof after === 'number' && Number.isFinite(after))
  return checkName(check, key) ?? (isGood ? null : DocProblem.BadValue)
}

/** The change of state of an entry, by an actor that Kiln knows, or undefined. */
function readEvent(raw: unknown) {
  const read = readOr(EventValue, raw)
  return read && ActorKind.valueFor(read.actor.kind) ? read : undefined
}

/** The history only grows (FR-11): nobody changes or deletes a change of state. */
function checkEvent(check: Check): DocProblem | null {
  if (check.before !== undefined) return DocProblem.HistoryChanged
  const { first: id, second: event, extra } = pairOf(check.key)
  if (!isId(id)) return DocProblem.NotAnId
  if (extra || !isText(event)) return DocProblem.BadValue
  const read = readEvent(check.after)
  if (!read) return DocProblem.BadValue
  // GitHub and Benchdog events come from the server; a client writes only its own events.
  if (!check.server && read.actor.kind !== check.actor.kind.value) return DocProblem.NotYou
  return checkName(check, read.actor.id)
}

const checkParity = ({ view, ...change }: Check) => checkParityChange(change, view)

/** The check of each map of `MAPS`. */
const CHECKS: ReadonlyMap<MapName, (check: Check) => DocProblem | null> = new Map([
  ['team', checkTeam],
  ['issues', checkIssue],
  ['relations', checkRelation],
  ['events', checkEvent],
  ['aliases', checkAlias],
  ['views', checkView],
  ['projects', checkEntityOf('projects')],
  ['initiatives', checkEntityOf('initiatives')],
  ['cycles', checkEntityOf('cycles')],
  ['milestones', checkOwned],
  ['updates', checkOwned],
  ['subscriptions', checkSubscription],
  ['attachments', checkOwned],
  ['inbox', checkInbox],
  ['types', checkParity],
  ['fields', checkParity],
  ['templates', checkParity],
  ['rules', checkParity],
  ['values', checkParity],
  ['roles', checkParity],
  ['fired', checkParity],
])
