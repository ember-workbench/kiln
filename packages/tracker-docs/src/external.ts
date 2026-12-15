// The issues of other trackers (Kiln Tracker FR-27, DEC-5, WI-24): the mirror of a Linear-backed
// team, and the one-time imports from Linear, Jira and GitHub Issues.
//
// A Linear-backed team has one source: Linear. Only the server writes its document, as the actor
// Linear, and the key of each issue is the identifier of Linear (for example ENG-12). An import
// copies issues into a team of Kiln one time. The ID of each imported issue is a UUID version 5
// of the source and the old key, so a second import changes the same issues.
import type { JsonValue } from '@dovetail-ts/crdt'
import type { StateCategory } from '@kiln/tracker'
import { ActorKind, Backing, type Priority } from './enums.ts'
import { uuid5 } from './import.ts'
import { SERVER_ACTOR, workflowWire, type WorkflowState } from './schema.ts'
import { SERVER_ORIGIN, type Author, type TeamDoc } from './team-doc.ts'

/** An issue of another tracker, in the words of Kiln. */
export interface ExternalIssue {
  /** The issue ID in Kiln. A Linear issue keeps its UUID. An import makes its own. */
  id: string
  /** The key in the other tracker: ENG-12, PROJ-7 or owner/repo#12. */
  key: string
  title: string
  category: StateCategory
  /** The state of the workflow of the team, or null to take the first state of the category. */
  state: string | null
  /** No estimate: the other trackers keep points, and Kiln estimates in days (D3). */
  priority: Priority
  /** The name of the assignee in the other tracker. Kiln does not map it to a GitHub login. */
  assignee: string | null
  createdAt: number
}

/** The author of the mirror writes at the time `at`. */
export const linearAuthor = (at: number): Author => ({
  actor: { kind: ActorKind.Linear, id: 'linear' },
  at,
  origin: SERVER_ORIGIN,
})

/** Makes the team Linear-backed, with the key of the room and the workflow of Linear. */
export function linkLinear(
  team: TeamDoc,
  link: { key: string; name: string; states: readonly WorkflowState[] },
): void {
  if (team.team().key !== link.key) team.giveTeamKey(link.key)
  team.setTeam('name', link.name)
  team.setTeam('workflow', workflowWire(link.states))
  team.setTeam('backing', Backing.Linear.value)
}

/** The state of the team for an issue: its own state, else the first state of its category. */
function stateOf(team: TeamDoc, issue: ExternalIssue): string {
  const { workflow } = team.team()
  if (issue.state !== null && workflow.some(s => s.id === issue.state)) return issue.state
  return (workflow.find(s => s.category === issue.category) ?? workflow[0]!).id
}

/**
 * Writes an issue of the other tracker into the team, field by field. A field with the same
 * value gets no write, so the second delivery of one change writes nothing. True when it wrote.
 */
function write(
  team: TeamDoc,
  issue: ExternalIssue,
  author: Author,
  extra: { key?: string; import?: string },
): boolean {
  const now = team.issue(issue.id)
  const state = stateOf(team, issue)
  if (!now) {
    team.createIssue(
      { id: issue.id, title: issue.title, priority: issue.priority, state },
      { ...author, at: issue.createdAt },
    )
    if (issue.assignee !== null) team.set(issue.id, 'assignee', issue.assignee, author)
    if (extra.import) team.set(issue.id, 'import', extra.import, author)
    if (extra.key) team.giveKey(issue.id, extra.key)
    return true
  }
  let wrote = false
  const set = (field: 'title' | 'priority' | 'assignee', value: JsonValue) => {
    team.set(issue.id, field, value, author)
    wrote = true
  }
  if (now.title !== issue.title) set('title', issue.title)
  if (now.priority !== issue.priority) set('priority', issue.priority.value)
  if (now.assignee !== issue.assignee) set('assignee', issue.assignee)
  if (now.state !== state) {
    team.move(issue.id, state, author)
    wrote = true
  }
  if (extra.key && now.key !== extra.key) {
    team.giveKey(issue.id, extra.key)
    wrote = true
  }
  return wrote
}

/** Mirrors one Linear issue into a Linear-backed team. */
export function mirrorIssue(team: TeamDoc, issue: ExternalIssue, author: Author): void {
  write(team, issue, author, { key: issue.key })
}

/** The source of an import. */
export type ImportSource = 'linear' | 'jira' | 'github'

export interface ExternalImportReport {
  /** The old keys of the new issues. */
  created: string[]
  changed: string[]
  same: string[]
  /** The issue ID of each old key, for the aliases that the server adds. */
  ids: Map<string, string>
}

/**
 * Imports issues of another tracker into a team of Kiln, as the server. The field `import`
 * holds `<source>:<old key>`. The server gives the keys, then adds each old key as an alias.
 */
export async function importIssues(
  team: TeamDoc,
  source: ImportSource,
  issues: readonly ExternalIssue[],
  at = 0,
): Promise<ExternalImportReport> {
  const report: ExternalImportReport = { created: [], changed: [], same: [], ids: new Map() }
  const author: Author = { actor: SERVER_ACTOR, at, origin: SERVER_ORIGIN }
  for (const issue of issues) {
    const id = await uuid5(`${source}:${issue.key}`)
    const known = team.issue(id) !== null
    const wrote = write(team, { ...issue, id }, author, { import: `${source}:${issue.key}` })
    report.ids.set(issue.key, id)
    ;(known ? (wrote ? report.changed : report.same) : report.created).push(issue.key)
  }
  return report
}
