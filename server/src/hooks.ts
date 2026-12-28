// POST /hooks/github: the `pull_request` webhook of the Kiln GitHub App (Kiln Tracker FR-15,
// WI-15). The payload fields come from the schemas `webhook-pull-request-*` of @octokit/openapi
// 24.0.0 (https://docs.github.com/webhooks/webhook-events-and-payloads#pull_request).
import { createHmac, timingSafeEqual } from 'node:crypto'
import { bool, defineValue, one, orNull, readValue, text, num } from '@kiln/github'
import { PullRequestStep } from '@kiln/tracker-docs'

/**
 * True when `header` is `sha256=` and the HMAC SHA-256 of the raw body with the secret, in hex
 * (https://docs.github.com/webhooks/using-webhooks/validating-webhook-deliveries). With no
 * secret, no request passes.
 */
export function signatureOk(
  body: string,
  header: string | undefined,
  secret: string | undefined,
): boolean {
  if (!secret || !header) return false
  const given = Buffer.from(header)
  const expected = Buffer.from(`sha256=${createHmac('sha256', secret).update(body).digest('hex')}`)
  return given.length === expected.length && timingSafeEqual(given, expected)
}

interface BranchWire {
  ref: string
}
const BranchValue = defineValue<BranchWire>('github-hook-branch', { ref: text() })

interface PullRequestWire {
  number: number
  title: string
  body: string | null
  merged: boolean | null
  merged_at: string | null
  head: BranchWire
  base: BranchWire
}
const PullRequestValue = defineValue<PullRequestWire>('github-hook-pull-request', {
  number: num(),
  title: text(),
  body: orNull(text()),
  merged: orNull(bool()),
  merged_at: orNull(text()),
  head: one(BranchValue),
  base: one(BranchValue),
})

interface RepositoryWire {
  full_name: string
  default_branch: string
}
const RepositoryValue = defineValue<RepositoryWire>('github-hook-repository', {
  full_name: text(),
  default_branch: text(),
})

interface PullRequestHookWire {
  action: string
  pull_request: PullRequestWire
  repository: RepositoryWire
}
export const PullRequestHookValue = defineValue<PullRequestHookWire>('github-hook', {
  action: text(),
  pull_request: one(PullRequestValue),
  repository: one(RepositoryValue),
})

/** A pull request event. Its step is null when the event moves no issue. */
export interface PullRequestMove {
  action: string
  step: PullRequestStep | null
  /** The pull request as `findIssue` of @kiln/stacks reads it. */
  pr: { repo: string; number: number; head: string; title: string; body: string }
  /** The time of the move: the merge time of GitHub, else the time of the delivery. */
  at: number
}

/** The actions that open a pull request for review. A draft counts too (FR-15). */
const OPEN_ACTIONS = new Set(['opened', 'reopened', 'ready_for_review'])

/** True when the repo `owner/name` is of the GitHub org. GitHub ignores the case of a login. */
const isRepoOf = (org: string, repo: string) =>
  repo.toLowerCase().startsWith(`${org.toLowerCase()}/`)

/** The step of an event, or null when it moves no issue. */
function stepOf({ action, pull_request: p, repository }: PullRequestHookWire) {
  if (OPEN_ACTIONS.has(action)) return PullRequestStep.Open
  // A merge into a branch of the stack has not landed: only a merge into the trunk is Done.
  const landed =
    action === 'closed' && p.merged === true && p.base.ref === repository.default_branch
  return landed ? PullRequestStep.Merge : null
}

/**
 * The move of a `pull_request` payload. Only a repo of `org` (KILN_GITHUB_ORG) moves an issue.
 * Throws `UnreadableAnswer` when the payload is not a pull request event.
 */
export function pullRequestMove(raw: unknown, now: number, org: string): PullRequestMove {
  const hook = readValue(PullRequestHookValue, raw).value
  const p = hook.pull_request
  const step = isRepoOf(org, hook.repository.full_name) ? stepOf(hook) : null
  const mergedAt = p.merged_at === null ? NaN : Date.parse(p.merged_at)
  return {
    action: hook.action,
    step,
    pr: {
      repo: hook.repository.full_name,
      number: p.number,
      head: p.head.ref,
      title: p.title,
      body: p.body ?? '',
    },
    at: step === PullRequestStep.Merge && Number.isFinite(mergedAt) ? mergedAt : now,
  }
}
