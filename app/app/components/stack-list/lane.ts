import { Enum } from '@real-enums/core'
import { ChecksSignal, RestackSignal, ReviewSignal, StateSignal, type Member } from '@kiln/stacks'

/**
 * The node of a pull request on the rail of the Tree and on a Graph lane (TP-12, and the approved
 * board of the app polish): its look is the next step of the pull request. The key under the lanes
 * names each one, in this order.
 */
export class LaneNode extends Enum {
  readonly word: string

  // No parameter property: the app compiles with the type stripping of the other enums.
  constructor(value: string, word: string) {
    super(value)
    this.word = word
  }

  static Ready = LaneNode.of('ready', 'Ready to merge')
  static Wait = LaneNode.of('wait', 'Waiting for review')
  static Fail = LaneNode.of('fail', 'Blocked')
  static Restack = LaneNode.of('restack', 'Needs a restack')
}

/** True when someone must fix the pull request: failed checks, requested changes or conflicts. */
const isBlocked = ({ signals }: Member) =>
  signals.checks === ChecksSignal.Fail ||
  signals.review === ReviewSignal.Changes ||
  signals.state === StateSignal.Conflict

/** The node of one pull request: ready to merge, blocked, needs a restack, or waits. */
export function laneNodeOf(member: Member): LaneNode {
  if (member.green) return LaneNode.Ready
  if (isBlocked(member)) return LaneNode.Fail
  if (member.signals.restack === RestackSignal.Needed) return LaneNode.Restack
  return LaneNode.Wait
}

/** Each node, in the order of the key. */
export const LANE_NODES: readonly LaneNode[] = LaneNode.values as LaneNode[]
