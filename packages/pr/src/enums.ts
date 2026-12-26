// The closed sets of the PR frame, as real enums (rebuild plan FR-7). The rows of the diff keep
// plain strings: they are on the hot path of plan NFR-5.
import { Enum } from '@real-enums/core'

/** The state of a job of the Checks tab (FR-11), in the order of the tab: the failed jobs first. */
export class JobState extends Enum {
  static Failed = JobState.of('failing')
  static Pending = JobState.of('pending')
  static Cancelled = JobState.of('cancelled')
  static Passed = JobState.of('passed')
  static Skipped = JobState.of('skipped')
  static Neutral = JobState.of('neutral')
}

/** The level of an annotation of a check run. */
export class AnnotationLevel extends Enum {
  static Failure = AnnotationLevel.of('failure')
  static Warning = AnnotationLevel.of('warning')
  static Notice = AnnotationLevel.of('notice')
}

/** The kind of an item of the timeline of the Conversation tab (FR-10). */
export class TimelineKind extends Enum {
  static Commit = TimelineKind.of('commit')
  static Restack = TimelineKind.of('restack')
  static ForcePush = TimelineKind.of('force-push')
  static Review = TimelineKind.of('review')
  static Comment = TimelineKind.of('comment')
  static Request = TimelineKind.of('request')
  static State = TimelineKind.of('state')
  /** A check run of the head that failed (board Main). */
  static Check = TimelineKind.of('check')
}

/** How Files changed shows a diff (FR-12). The preference keeps the value. */
export class DiffView extends Enum {
  static Unified = DiffView.of('unified')
  static Split = DiffView.of('split')
}
