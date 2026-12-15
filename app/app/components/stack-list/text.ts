// The text of a group in each view: its summary and its merge line (FR-5).
import {
  ChecksSignal,
  GroupKind,
  RestackSignal,
  isGreen,
  type Group,
  type Member,
} from '@kiln/stacks'
import { reviewSteps } from 'kiln/components/stack-page/review-todo'
import { Tab } from 'kiln/enums'

/** For example "4 pull requests into main". */
export function groupSummary(group: Group): string {
  const count = group.members.length
  return `${count} pull ${count === 1 ? 'request' : 'requests'} into ${group.base}`
}

/** The merge line of a group, for example "Ready to merge: #224". */
export function mergeLineText(group: Group): string {
  if (group.mergeLine !== null) return `Ready to merge: #${group.mergeLine}`
  return group.kind === GroupKind.Tree ? 'Merge each branch on its own' : 'Nothing can merge yet'
}

/** The position of a member in its group, for example "2/4". Position 1 is the bottom. */
export function positionOf(member: Member, group: Group): string {
  return `${member.depth + 1}/${group.kind === GroupKind.Stack ? group.size : group.members.length}`
}

/** The models of the PR route for a pull request: owner, repo, number and tab (FR-9, DEC-22). */
export function prModels(
  pr: { repo: string; number: number },
  tab: Tab = Tab.Conversation,
): [string, string, number, string] {
  const [owner = '', repo = ''] = pr.repo.split('/')
  return [owner, repo, pr.number, tab.value]
}

const numbers = (members: Member[]) => members.map(member => `#${member.pr.number}`).join(', ')
const restacks = (group: Group) =>
  group.members.filter(member => member.signals.restack === RestackSignal.Needed)
const failing = (group: Group) =>
  group.members.filter(member => member.signals.checks === ChecksSignal.Fail)

/**
 * The restacks of a group, bottom first, by the branch that each goes onto: "#226 on main and
 * #231 on virtual/measure". A pull request on the head of a pull request that merges goes onto
 * the base of the group. Each other one stays on its own base branch.
 */
function restackText(group: Group): string {
  const line = group.members.findIndex(member => member.pr.number === group.mergeLine)
  const merged = new Set(line < 0 ? [] : group.members.slice(line).map(member => member.pr.head))
  const onto = new Map<string, Member[]>()
  for (const member of restacks(group).reverse()) {
    const target = merged.has(member.pr.base) ? group.base : member.pr.base
    onto.set(target, [...(onto.get(target) ?? []), member])
  }
  return [...onto].map(([target, members]) => `${numbers(members)} on ${target}`).join(' and ')
}

/** The three numbers of the inspector of board Stacks: ready to merge, failing, to restack. */
export function stackNumbers(group: Group): { count: number; word: string; tone: string }[] {
  return [
    { count: group.members.filter(m => isGreen(m.pr)).length, word: 'ready', tone: 'pass' },
    { count: failing(group).length, word: 'failing', tone: 'fail' },
    { count: restacks(group).length, word: 'to restack', tone: 'wait' },
  ]
}

/**
 * The next step of a group (board Stacks): "Merge #224, then restack #226 on main. #229 waits
 * for a fix to its checks." With no merge and no restack, the reviews to do.
 */
export function nextStepText(group: Group): string {
  const steps: string[] = []
  if (group.mergeLine !== null) steps.push(`merge #${group.mergeLine}`)
  const restack = restackText(group)
  if (restack) steps.push(`restack ${restack}`)
  if (steps.length === 0) steps.push(...reviewSteps(group.members))
  const first = steps.join(', then ')
  const parts = first ? [`${first.charAt(0).toUpperCase()}${first.slice(1)}.`] : []
  const fail = failing(group)
  if (fail.length)
    parts.push(`${numbers(fail)} ${fail.length === 1 ? 'waits' : 'wait'} for a fix to its checks.`)
  return parts.join(' ') || 'Nothing waits: each pull request is ready.'
}
