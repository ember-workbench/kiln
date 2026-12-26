// The closed sets of the app, as real enums (rebuild plan FR-7). The URL and the width of the
// shell give strings and numbers. The app reads them back as members with `valueFor`.
import { Enum } from '@real-enums/core'

/** The three views of the list (FR-6). Each one shows the same groups. Tree is the first. */
export class View extends Enum {
  static Tree = View.of('tree')
  static Cards = View.of('cards')
  static Graph = View.of('graph')
}

/**
 * The tabs of the PR frame in WI-3 of the plan (FR-9). Conversation is the first. Polish is the
 * last (FR-16 of the ladders and insights PRD).
 */
export class Tab extends Enum {
  static Conversation = Tab.of('conversation')
  static Commits = Tab.of('commits')
  static Checks = Tab.of('checks')
  static Files = Tab.of('files')
  /** The pages of the pull request: its changed pages, the pages of its links and its reports. */
  static Documents = Tab.of('documents')
  static Polish = Tab.of('polish')

  override get label(): string {
    return this === Tab.Files ? 'Files changed' : super.label
  }

  /** The name on a phone (FR-24): the tabs of a phone are one row, so Files has its short name. */
  get shortLabel(): string {
    return super.label
  }

  /** The order on a phone, from the approved board of the phone: what a reviewer reads first. */
  static get phoneOrder(): Tab[] {
    return [Tab.Conversation, Tab.Files, Tab.Checks, Tab.Commits, Tab.Documents, Tab.Polish]
  }
}

/** The kinds of an interview with Foreman (K-5). Each kind starts the Skillsaw skill of its name. */
export class InterviewKind extends Enum {
  static Idea = InterviewKind.of('idea')
  static Prd = InterviewKind.of('prd')
  /** One decision: the interview writes only an ADR. */
  static Adr = InterviewKind.of('adr')

  override get label(): string {
    return this === InterviewKind.Idea ? super.label : this.value.toUpperCase()
  }

  /** The kind of a page of the knowledge base, from its folder: `docs/adr/`, `docs/prd/`, or an idea. */
  static ofPath(path: string): InterviewKind {
    if (/(^|\/)adr\//.test(path)) return InterviewKind.Adr
    return /(^|\/)prd\//.test(path) ? InterviewKind.Prd : InterviewKind.Idea
  }

  /** The command that starts the interview, before the line of the user. */
  get command(): string {
    return `/skillsaw:${this.value}`
  }
}

/** The layout of the list. `Phone`: one column, three lines for each pull request (FR-24). */
export class Layout extends Enum {
  static Phone = Layout.of('phone')
  static Wide = Layout.of('wide')
}

/**
 * The layout of the PR frame. `Phone`: one column (FR-24). `Panes`: two panes, from 600 to 1,023
 * CSS px, as on the inner screen of the iPhone Duo (FR-25). `Desktop`: the page and the inspector
 * (board Main). FW-7 checks the limits on the device.
 */
export class FrameLayout extends Enum {
  static Phone = FrameLayout.of('phone')
  static Panes = FrameLayout.of('panes')
  static Desktop = FrameLayout.of('desktop')
}

/**
 * The Benchdog flags of Kiln (Kiln Tracker FR-2). Each release step of the tracker is behind one
 * flag. The value is the flag key in Benchdog.
 */
export class Flag extends Enum {
  /**
   * The switch of the whole tracker. When Benchdog gives it as off, each `tracker.*` flag is off.
   * A payload that does not have it changes nothing.
   */
  static Tracker = Flag.of('tracker')
  /** The story stick of a plan (FR-7, release step 2). */
  static StoryStick = Flag.of('tracker.story-stick')
  /** The Operate area of the owners (FR-3, release step 1). */
  static Operate = Flag.of('tracker.operate')
  /** The issue list and the issue panel (FR-9 to FR-12, release step 3). */
  static Issues = Flag.of('tracker.issues')
  /** The import of a plan into the team, on the story stick (FR-14, release step 4). */
  static Import = Flag.of('tracker.import')
  /** The story stick over the issues of a project or a cycle, with edits (FR-16, step 4). */
  static IssueStick = Flag.of('tracker.issue-stick')
  /** The feature cycles in Insights (FR-32 to FR-36, release steps 5 and 7). */
  static Cycles = Flag.of('tracker.cycles')
  /** The table, the sheet, the swimlanes and the saved views of the issues (FR-21, step 6). */
  static Views = Flag.of('tracker.views')
  /** The command palette and search of the issues (FR-22, release step 6). */
  static Palette = Flag.of('tracker.palette')
  /** Projects, cycles, triage, the inbox, subscriptions and attachments (FR-23, step 7). */
  static Planning = Flag.of('tracker.planning')
  /** The forecasts in time, the range check, the estimate hints and their insights (FR-24 to FR-26, step 7). */
  static Forecast = Flag.of('tracker.forecast')
  /** The edits of a Linear-backed team go to Linear through the server (FR-27, step 8). */
  static Linear = Flag.of('tracker.linear')
  /** Issue types, custom fields, templates and rules of the team (FR-29, step 10). */
  static Parity = Flag.of('tracker.parity')
}

/** The views of one stack on the stack page (board Main). Ladders is the first. */
export class StackView extends Enum {
  static Ladders = StackView.of('ladders')
  static Graph = StackView.of('graph')
  static Tree = StackView.of('tree')
}

/** What the story stick shows (FR-7): the whole plan, or only what is left. */
export class StickView extends Enum {
  static All = StickView.of('all')
  static Left = StickView.of('left')

  override get label(): string {
    return this === StickView.All ? 'The whole plan' : 'What is left'
  }
}

/**
 * The views of the issues: List and Board (Tracker WI-13), Table and Sheet (WI-20). List is the
 * first. The values are the values of `ViewLayout` of `@kiln/tracker-docs`.
 */
export class IssuesView extends Enum {
  static List = IssuesView.of('list')
  static Board = IssuesView.of('board')
  static Table = IssuesView.of('table')
  static Sheet = IssuesView.of('sheet')
}

/** The state of the sync of the team document, as the chip of the issues shows it (FR-12). */
export class SyncState extends Enum {
  /** The tone of the chip: `data-tone` of `.kiln-tone`. */
  readonly tone: string

  constructor(value: string, tone: string) {
    super(value)
    this.tone = tone
  }

  static Synced = SyncState.of('synced', 'ok')
  static Syncing = SyncState.of('syncing', 'review')
  static Offline = SyncState.of('offline', 'warn')
}
