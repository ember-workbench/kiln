// The Coder insights of ember-workbench/harnessed: the data set of the board InsightsCoder of the design
// canvas (WI-15). The board gives the 4 groups, the evidence and the findings of the Check group.
// The findings of the 3 other groups give the summary lines of the board.
import { harnessedLinks, listNode, stack5Nodes } from './fixtures.ts'
import type { ListNode } from '@kiln/github'

const PULL = 'https://github.com/ember-workbench/harnessed/pull'

const finding = (
  pr: number,
  round: number,
  branch: string,
  date: string,
  text: string,
  path: string,
  state: string,
) => ({ pr, round, branch, date, text, path, state })

/** The insights key of links.json of ember-workbench/harnessed, with the optional parts of the board. */
export function harnessedInsights() {
  return {
    'console-log-in-src': {
      title: 'A console.log stays in src',
      kind: 'check',
      state: 'open',
      pr: `${PULL}/147`,
      evidence: [131, 134, 138, 141],
      recurrence: { before: [4, 10], after: [0, 0] },
      why: 'ESLint finds it on each push, so no person must see it. The fix adds no-console for src/.',
      findings: [
        finding(
          131,
          2,
          'feat/worker-pool',
          '2026-11-18',
          'A console.log prints each worker start. Use the logger or remove it.',
          'packages/runner/src/pool.ts:57',
          'fixed',
        ),
        finding(
          134,
          1,
          'feat/reporter',
          '2026-11-23',
          'A console.log stays from a debug session.',
          'packages/runner/src/reporter.ts:22',
          'fixed',
        ),
        finding(
          138,
          1,
          'feat/config-loader',
          '2026-11-28',
          'The config loader prints the merged config with console.log.',
          'packages/core/src/config.ts:88',
          'fixed',
        ),
        finding(
          141,
          1,
          'feat/extract-runner',
          '2026-12-04',
          'A console.log prints the exit code of each run.',
          'packages/runner/src/runner.ts:140',
          'fixed',
        ),
      ],
      replay: { flagged: 4, newHits: 0 },
    },
    'state-label-cq-cc': {
      title: 'The team accepts CQ-CC on state label functions',
      kind: 'review-guide',
      state: 'listed',
      evidence: [126, 129, 133],
      recurrence: { before: [3, 10], after: [0, 0] },
      why: 'The team keeps these functions, so one line in REVIEW.md stops the noise.',
      findings: [
        finding(
          126,
          1,
          'feat/run-states',
          '2026-11-10',
          'The function stateLabel has a complexity of 12.',
          'packages/core/src/state.ts:31',
          'accepted',
        ),
        finding(
          129,
          2,
          'feat/step-states',
          '2026-11-19',
          'The function stepLabel has a complexity of 11.',
          'packages/core/src/steps.ts:48',
          'accepted',
        ),
        finding(
          133,
          1,
          'feat/report-states',
          '2026-11-27',
          'The function reportLabel has a complexity of 14.',
          'packages/report/src/labels.ts:12',
          'accepted',
        ),
      ],
    },
    'dialog-focus-return': {
      title: 'Focus goes back to the button when a dialog closes',
      kind: 'rule',
      state: 'measured',
      pr: `${PULL}/124`,
      evidence: [112, 118, 121],
      recurrence: { before: [3, 10], after: [1, 10] },
      why: 'No program finds it, so .claude/rules/dialog-focus.md tells the agent before it writes the code.',
      findings: [
        finding(
          112,
          2,
          'feat/settings-dialog',
          '2026-10-14',
          'The focus stays on the page when the settings dialog closes.',
          'packages/ui/src/settings.gts:40',
          'fixed',
        ),
        finding(
          118,
          1,
          'feat/confirm-dialog',
          '2026-10-22',
          'Escape closes the dialog, and the focus goes to the body.',
          'packages/ui/src/confirm.gts:27',
          'fixed',
        ),
        finding(
          121,
          1,
          'feat/share-dialog',
          '2026-10-29',
          'The share dialog does not return the focus to its button.',
          'packages/ui/src/share.gts:63',
          'fixed',
        ),
      ],
    },
    'github-query-schema-test': {
      title: 'A new GitHub query needs its schema test',
      kind: 'skill',
      state: 'dismissed',
      evidence: [108, 115, 119],
      recurrence: { before: [3, 10], after: [0, 0] },
      why: 'The fix has many steps: the query, its fixture and its schema test.',
      findings: [
        finding(
          108,
          1,
          'feat/checks-query',
          '2026-10-09',
          'The checks query has no test against the GitHub schema.',
          'packages/github/src/checks.ts:9',
          'fixed',
        ),
        finding(
          115,
          1,
          'feat/review-query',
          '2026-10-20',
          'The review query has no fixture.',
          'packages/github/src/reviews.ts:14',
          'fixed',
        ),
        finding(
          119,
          2,
          'feat/files-query',
          '2026-10-27',
          'The files query has no test against the GitHub schema.',
          'packages/github/src/files.ts:21',
          'open',
        ),
      ],
      dismissed: { on: '2026-11-20', reason: 'The team writes these by hand.' },
    },
  }
}

/** links.json of ember-workbench/harnessed with its Coder insights (board InsightsCoder). */
export const harnessedLinksWithInsights = () => ({
  ...harnessedLinks(),
  insights: harnessedInsights(),
})

/** #147, the draft insight pull request of the group console-log-in-src, with green checks. */
export const insightPr147 = (): ListNode =>
  listNode({
    number: 147,
    title: 'Coder insights: no console.log in src',
    repository: { nameWithOwner: 'ember-workbench/harnessed' },
    headRefName: 'insights/console-log-in-src',
    isDraft: true,
    reviewDecision: 'REVIEW_REQUIRED',
    mergeStateStatus: 'DRAFT',
  })

/** Stack #5 of ember-workbench/harnessed and the draft insight pull request #147. */
export const harnessedInsightNodes = (): ListNode[] => [...stack5Nodes(), insightPr147()]
