// The closed sets of the team document (Kiln Tracker PRD FR-9, FR-10, FR-11 and FR-37).
import { Enum } from '@real-enums/core'

/** The priority of an issue (FR-9). */
export class Priority extends Enum {
  static None = Priority.of('none')
  static Urgent = Priority.of('urgent')
  static High = Priority.of('high')
  static Medium = Priority.of('medium')
  static Low = Priority.of('low')
}

/** The kind of a relation between two issues (FR-10). A sub-issue is the `parent` field. */
export class RelationKind extends Enum {
  /** The first issue blocks the second. */
  static Blocks = RelationKind.of('blocks')
  static Related = RelationKind.of('related')
  /** The first issue is a duplicate of the second. */
  static Duplicate = RelationKind.of('duplicate')
}

/** Who makes a change (FR-11). Only the server writes keys and aliases (FR-37). */
export class ActorKind extends Enum {
  static Person = ActorKind.of('person')
  static Agent = ActorKind.of('agent')
  static GitHub = ActorKind.of('github')
  static Benchdog = ActorKind.of('benchdog')
  static Server = ActorKind.of('server')
  /** The mirror of a Linear-backed team (FR-27). Only the server writes as Linear. */
  static Linear = ActorKind.of('linear')
}

/** The source of the issues of a team (FR-27, DEC-5): Kiln, or Linear only. */
export class Backing extends Enum {
  static Kiln = Backing.of('kiln')
  static Linear = Backing.of('linear')
}

/** The place of a stage of an issue against its state now (Tracker WI-13). */
export class StageMark extends Enum {
  static Done = StageMark.of('done')
  static Now = StageMark.of('now')
  static Next = StageMark.of('next')
}

/** Why the team document refuses a change, with the words that Kiln shows. */
export class DocProblem extends Enum {
  readonly word: string

  constructor(value: string, word: string) {
    super(value)
    this.word = word
  }

  static ServerOnly = DocProblem.of('server-only', 'Only the server gives keys and aliases.')
  static HistoryChanged = DocProblem.of(
    'history-changed',
    'A change of state stays in the history. Nobody can change or delete it.',
  )
  static NotAnId = DocProblem.of('not-an-id', 'Point at the ID of an issue, not at its key.')
  static BadValue = DocProblem.of('bad-value', 'Kiln cannot read this value.')
  static UnknownState = DocProblem.of(
    'unknown-state',
    'The workflow of the team has no such state.',
  )
  static NotYou = DocProblem.of(
    'not-you',
    'A change names the person or the agent that makes it, and nobody else.',
  )
  static AgentDone = DocProblem.of(
    'agent-done',
    'An agent cannot move an issue to Done, In release or Live.',
  )
  static AgentOnly = DocProblem.of(
    'agent-only',
    'An agent only takes an issue and moves it to In progress or In review.',
  )
  static ReleaseStage = DocProblem.of(
    'release-stage',
    'In release and Live come from GitHub and Benchdog. A person does not move an issue there.',
  )
  static Created = DocProblem.of(
    'created',
    'The author and the time of creation of an issue do not change.',
  )
  static Estimate = DocProblem.of(
    'estimate',
    'Give all three times (optimistic, likely and pessimistic) before the issue leaves Triage.',
  )
  static LinearBacked = DocProblem.of(
    'linear-backed',
    'Linear backs this team. Kiln sends each edit to Linear, so this team needs the network.',
  )
  static Fixed = DocProblem.of(
    'fixed',
    'The name and the creation of a project, an initiative or a cycle do not change.',
  )
  static AdminOnly = DocProblem.of(
    'admin-only',
    'Only an admin of the team changes its issue types, fields, templates and rules.',
  )
  static ReadOnly = DocProblem.of('read-only', 'A guest of the team reads the issues only.')
}

/** The role of a person in a team (FR-29). Only the server writes a role. */
export class TeamRole extends Enum {
  /** Changes the issue types, the custom fields, the templates and the rules. */
  static Admin = TeamRole.of('admin')
  /** Writes the issues. A person with no role is a member. */
  static Member = TeamRole.of('member')
  /** Reads only. */
  static Guest = TeamRole.of('guest')
}

/** The kind of a custom field (FR-29). */
export class FieldKind extends Enum {
  static Text = FieldKind.of('text')
  static Number = FieldKind.of('number')
  static Date = FieldKind.of('date')
  static Select = FieldKind.of('select')
  static Url = FieldKind.of('url')
}

/**
 * The field that an automation rule sets (FR-29). A rule never sets the state, so a rule cannot
 * start another rule.
 */
export class RuleField extends Enum {
  static Assignee = RuleField.of('assignee')
  static Priority = RuleField.of('priority')
  /** Adds the label to the labels of the issue. */
  static Label = RuleField.of('label')
  static Type = RuleField.of('type')
}

/** The status of a project (FR-23), as in Linear. */
export class ProjectStatus extends Enum {
  static Planned = ProjectStatus.of('planned')
  static Started = ProjectStatus.of('started')
  static Paused = ProjectStatus.of('paused')
  static Completed = ProjectStatus.of('completed')
  static Canceled = ProjectStatus.of('canceled')
}

/** The health that the author of a project update gives (FR-23). */
export class ProjectHealth extends Enum {
  static OnTrack = ProjectHealth.of('on-track')
  static AtRisk = ProjectHealth.of('at-risk')
  static OffTrack = ProjectHealth.of('off-track')
}

/** The surface of the issues that a saved view opens (Tracker WI-20, FR-21). */
export class ViewLayout extends Enum {
  static List = ViewLayout.of('list')
  static Board = ViewLayout.of('board')
  static Table = ViewLayout.of('table')
  static Sheet = ViewLayout.of('sheet')
}

/** A field that groups the list, or makes the swimlanes of the board (FR-21). */
export class IssueDimension extends Enum {
  static State = IssueDimension.of('state')
  static Assignee = IssueDimension.of('assignee')
  static Priority = IssueDimension.of('priority')
  static Project = IssueDimension.of('project')
  static Cycle = IssueDimension.of('cycle')
}

/** A column of the table and of the sheet (FR-21) that a view can hide. The issue always shows. */
export class IssueColumn extends Enum {
  static State = IssueColumn.of('state')
  static Priority = IssueColumn.of('priority')
  static Estimate = IssueColumn.of('estimate')
  static Assignee = IssueColumn.of('assignee')
  static Project = IssueColumn.of('project')
  static Cycle = IssueColumn.of('cycle')
}
