// The closed sets of the tracker engine, as real enums (Kiln Tracker PRD FR-4 and FR-8).
import { Enum } from '@real-enums/core'

/**
 * The category of a workflow state (FR-8). The rank orders the ready work of a lane: finished
 * work first, then work in review, then started work, then the rest. A finished item has a
 * fixed length in a run of the simulation.
 */
export class StateCategory extends Enum {
  readonly rank: number
  readonly finished: boolean

  // No parameter property: the scripts load the packages with the type stripping of Node.
  constructor(value: string, rank: number, finished: boolean) {
    super(value)
    this.rank = rank
    this.finished = finished
  }

  static Triage = StateCategory.of('triage', 3, false)
  static Backlog = StateCategory.of('backlog', 3, false)
  static Todo = StateCategory.of('todo', 3, false)
  static Started = StateCategory.of('started', 2, false)
  static Review = StateCategory.of('review', 1, false)
  static Done = StateCategory.of('done', 0, true)
  static InRelease = StateCategory.of('in-release', 0, true)
  static Live = StateCategory.of('live', 0, true)
  static Canceled = StateCategory.of('canceled', 0, true)
}

/** How the stick places the bars (FR-4): by blockers only, or in lanes that do one bar at a time. */
export class PlaceMode extends Enum {
  static Blockers = PlaceMode.of('blockers')
  static Lanes = PlaceMode.of('lanes')
}

/** Why a bar starts where it starts (FR-4). */
export class WaitKind extends Enum {
  /** Nothing holds the bar: it starts at 0. */
  static Free = WaitKind.of('free')
  /** The bar starts at the end of its last blocker. */
  static After = WaitKind.of('after')
  /** The bar waits for the bar before it in its lane. */
  static Lane = WaitKind.of('lane')
}

/** A problem of an estimate, with the words that the form shows (FR-5 and FR-9). */
export class EstimateProblem extends Enum {
  readonly word: string

  constructor(value: string, word: string) {
    super(value)
    this.word = word
  }

  static Missing = EstimateProblem.of(
    'missing',
    'Give all three times: optimistic, likely and pessimistic.',
  )
  static NotPositive = EstimateProblem.of('not-positive', 'Each time must be more than 0.')
  static MinOverMedian = EstimateProblem.of(
    'min-over-median',
    'The optimistic time must not be over the likely time.',
  )
  static MedianOverMax = EstimateProblem.of(
    'median-over-max',
    'The likely time must not be over the pessimistic time.',
  )
}

/** The unit of a forecast (FR-24): days for a short one, weeks for a long one. No date. */
export class DurationUnit extends Enum {
  static Days = DurationUnit.of('days')
  static Weeks = DurationUnit.of('weeks')
}

/**
 * One event in the cycle of a feature (FR-32). The tracker gives the start and the review,
 * GitHub gives the merge, and the Benchdog audit log gives the rest.
 */
export class CycleEventKind extends Enum {
  /** An issue of the feature moves to a started state. */
  static Started = CycleEventKind.of('started')
  /** An issue of the feature moves to a review state. */
  static Review = CycleEventKind.of('review')
  /** A pull request of an issue of the feature merges. */
  static Merged = CycleEventKind.of('merged')
  /** The exposure of the flag in production changes. */
  static Step = CycleEventKind.of('step')
  /** A guard of Benchdog halts the rollout. */
  static Halted = CycleEventKind.of('halted')
  /** A person turns the flag off with the kill switch. */
  static Killed = CycleEventKind.of('killed')
  /** The flag held at 100% in production for 24 hours with no halt (DEC-4). */
  static Completed = CycleEventKind.of('completed')
  /** The flag is deleted: the cleanup ends. */
  static Removed = CycleEventKind.of('removed')
}

/**
 * The stage of a feature (FR-32), in the order of its cycle. Build, wait, rollout and bake make
 * the time to Live. Cleanup comes after Live and is not in the ship time (DEC-4).
 */
export class CycleStage extends Enum {
  readonly order: number

  constructor(value: string, order: number) {
    super(value)
    this.order = order
  }

  /** No issue of the feature has started. */
  static Planned = CycleStage.of('planned', 0)
  /** From the first start to the last merge. */
  static Build = CycleStage.of('build', 1)
  /** From the last merge to the first rollout step in production. */
  static Wait = CycleStage.of('wait', 2)
  /** From the first step to the last time the flag reached 100%. */
  static Rollout = CycleStage.of('rollout', 3)
  /** From 100% to Live: the hold of 24 hours or more. */
  static Bake = CycleStage.of('bake', 4)
  /** Live, while the flag stays in the code. */
  static Live = CycleStage.of('live', 5)
  /** The flag is deleted. */
  static Removed = CycleStage.of('removed', 6)
}

/** Why the key ledger refuses a change (FR-37), with the words that Kiln shows. */
export class KeyProblem extends Enum {
  readonly word: string

  constructor(value: string, word: string) {
    super(value)
    this.word = word
  }

  static BadPrefix = KeyProblem.of(
    'bad-prefix',
    'A team key starts with a capital letter. Then it has capital letters, digits or _.',
  )
  static PrefixInUse = KeyProblem.of(
    'prefix-in-use',
    'Another team uses this key, or used it before.',
  )
  static TeamExists = KeyProblem.of('team-exists', 'This team has a key. Change it with a rename.')
  static UnknownTeam = KeyProblem.of('unknown-team', 'Kiln has no team with this ID.')
  static UnknownIssue = KeyProblem.of(
    'unknown-issue',
    'This issue has no key yet. It gets one at its first sync.',
  )
  static AliasTaken = KeyProblem.of(
    'alias-taken',
    'This key already names an issue, or belongs to a team of Kiln.',
  )
}
