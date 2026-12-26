import { Enum } from '@real-enums/core'
import { ChecksSignal, RestackSignal, type Member } from '@kiln/stacks'

/**
 * The node of a pull request on a Graph lane (board Graph A, TP-12): its colour is the next step
 * of the pull request. The key under the lanes names each one, in this order.
 */
export class LaneNode extends Enum {
  readonly word: string

  // No parameter property: the app compiles with the type stripping of the other enums.
  constructor(value: string, word: string) {
    super(value)
    this.word = word
  }

  static Ready = LaneNode.of('ready', 'Ready to merge')
  static Fail = LaneNode.of('fail', 'Checks fail')
  static Restack = LaneNode.of('restack', 'Needs restack')
  static Wait = LaneNode.of('wait', 'Waits for a review or checks')
}

/** The node of one pull request: ready to merge, checks fail, needs restack, or waits. */
export function laneNodeOf(member: Member): LaneNode {
  if (member.green) return LaneNode.Ready
  if (member.signals.checks === ChecksSignal.Fail) return LaneNode.Fail
  if (member.signals.restack === RestackSignal.Needed) return LaneNode.Restack
  return LaneNode.Wait
}

/** Each node, in the order of the key. */
export const LANE_NODES: readonly LaneNode[] = LaneNode.values as LaneNode[]
