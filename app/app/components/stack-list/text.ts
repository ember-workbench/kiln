// The text of a group in each view: its summary and its merge line (FR-5).
import { ChecksSignal, GroupKind, RestackSignal, type Group, type Member } from '@kiln/stacks'
import { reviewSteps } from 'kiln/components/stack-page/review-todo'
import { Tab } from 'kiln/enums'

/**
 * The words after the name of a group (finding 10 of the app polish): "ember-lattice, stack #12 into
 * main" when the name is the plan, else "ember-lattice, 4 pull requests into main".
 */
export function groupPlace(group: Group, name: string): string {
  const repo = group.repo.split('/').at(-1) ?? group.repo
  return name !== group.label && group.kind === GroupKind.Stack
    ? `${repo}, ${group.label.toLowerCase()} into ${group.base}`
    : `${repo}, ${groupSummary(group)}`
}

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

/** A part of the next step: plain text, a pull request number, or the name of a check. */
export interface StepPart {
  kind: 'text' | 'pr' | 'check'
  text: string
}

const prParts = (text: string): StepPart[] =>
  text
    .split(/(#\d+)/)
    .filter(Boolean)
    .map(part => ({ kind: /^#\d+$/.test(part) ? 'pr' : 'text', text: part }))

/** "test (chrome)", "a and b" or "a, b and c", with each name as a check part. */
function checkParts(names: string[]): StepPart[] {
  return names.flatMap((name, i) => {
    const join = i === 0 ? '' : i === names.length - 1 ? ' and ' : ', '
    const check: StepPart = { kind: 'check', text: name }
    return join ? [{ kind: 'text', text: join } as StepPart, check] : [check]
  })
}

/** "Merge #224, then restack #226 on main.", else the reviews to do, else no part. */
function actionParts(group: Group): StepPart[] {
  const restack = restackText(group)
  const line = group.members.findIndex(member => member.pr.number === group.mergeLine)
  // The base merges first, then each one up to the merge line.
  const merges = line < 0 ? [] : group.members.slice(line).reverse()
  const steps = [
    ...(merges.length ? [`merge ${numbers(merges).replace(/, (?=[^,]*$)/, ' and ')}`] : []),
    ...(restack ? [`restack ${restack}`] : []),
  ]
  const first = (steps.length ? steps : reviewSteps(group.members)).join(', then ')
  return first ? prParts(`${first.charAt(0).toUpperCase()}${first.slice(1)}.`) : []
}

/**
 * The parts of the next step of a group (board Stacks): "Merge #224, then restack #226 on main.
 * #229 waits for a fix to test (chrome)." `failedChecks` has the names of the failed checks of
 * each pull request that Kiln read, by id. A failing pull request with no names waits "for a fix
 * to its checks". With no merge and no restack, the reviews to do.
 */
export function nextStepParts(
  group: Group,
  failedChecks: ReadonlyMap<string, string[]> = new Map(),
): StepPart[] {
  const parts = actionParts(group)
  const space = () => {
    if (parts.length) parts.push({ kind: 'text', text: ' ' })
  }
  const fail = failing(group)
  const named = fail.filter(member => (failedChecks.get(member.pr.id) ?? []).length > 0)
  const unnamed = fail.filter(member => !named.includes(member))
  for (const member of named) {
    space()
    parts.push(
      ...prParts(`#${member.pr.number} waits for a fix to `),
      ...checkParts(failedChecks.get(member.pr.id) ?? []),
      { kind: 'text', text: '.' },
    )
  }
  if (unnamed.length) {
    space()
    parts.push(
      ...prParts(
        `${numbers(unnamed)} ${unnamed.length === 1 ? 'waits' : 'wait'} for a fix to its checks.`,
      ),
    )
  }
  if (parts.length) return parts
  // The first rows of a list have no checks, so Kiln cannot say that they are ready.
  const text = group.members.some(member => member.pr.partial)
    ? 'Kiln did not read the checks yet.'
    : 'Nothing waits: each pull request is ready.'
  return [{ kind: 'text', text }]
}

/** The next step of a group as one text (see nextStepParts). */
export function nextStepText(
  group: Group,
  failedChecks: ReadonlyMap<string, string[]> = new Map(),
): string {
  return nextStepParts(group, failedChecks)
    .map(part => part.text)
    .join('')
}
