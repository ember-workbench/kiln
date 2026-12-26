// The Linear client of a Linear-backed team (Kiln Tracker FR-27, DEC-5, WI-24): the GraphQL API,
// the webhook signature and the sealed API key. No test calls Linear: the tests read recorded
// answers in `tests/answers/linear/`.
//
// The facts of the API, from the documentation of Linear:
// - The endpoint, and the personal API key in `Authorization` with no `Bearer`:
//   https://linear.app/developers/graphql
// - The pages (`first`, `after`, `pageInfo.endCursor`): https://linear.app/developers/pagination
// - `Issue`, `WorkflowState.type`, the priority numbers and `IssueUpdateInput` (an Int estimate):
//   https://studio.apollographql.com/public/Linear-API/variant/current/schema/reference
// - The webhook: `Linear-Signature` is the HMAC SHA-256 of the raw body in hex, and
//   `webhookTimestamp` must be in one minute of now: https://linear.app/developers/webhooks
import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto'
import {
  anyJson,
  bool,
  defineValue,
  list,
  num,
  one,
  orMissing,
  orNull,
  orNullOrMissing,
  readValue,
  text,
} from '@kiln/github'
import { StateCategory } from '@kiln/tracker'
import { Priority, type ExternalIssue, type WorkflowState } from '@kiln/tracker-docs'

export const LINEAR_API = 'https://api.linear.app/graphql'

/* The answers ------------------------------------------------------------------------------- */

interface StateWire {
  id: string
  name: string
  type: string
  position: number
}
const StateValue = defineValue<StateWire>('linear-state', {
  id: text(),
  name: text(),
  type: text(),
  position: num(),
})
const StatesValue = defineValue<{ nodes: StateWire[] }>('linear-states', {
  nodes: list(one(StateValue)),
})

export interface LinearTeamWire {
  id: string
  key: string
  name: string
  states: { nodes: StateWire[] }
}
const TeamValue = defineValue<LinearTeamWire>('linear-team', {
  id: text(),
  key: text(),
  name: text(),
  states: one(StatesValue),
})

const IssueStateValue = defineValue<{ id: string; type: string }>('linear-issue-state', {
  id: text(),
  type: text(),
})
const UserValue = defineValue<{ displayName: string }>('linear-user', { displayName: text() })
const IssueTeamValue = defineValue<{ id: string }>('linear-issue-team', { id: text() })

export interface LinearIssueWire {
  id: string
  identifier: string
  title: string
  priority: number
  createdAt: string
  state: { id: string; type: string }
  assignee: { displayName: string } | null
  team: { id: string }
}
export const LinearIssueValue = defineValue<LinearIssueWire>('linear-issue', {
  id: text(),
  identifier: text(),
  title: text(),
  priority: num(),
  createdAt: text(),
  state: one(IssueStateValue),
  assignee: orNull(one(UserValue)),
  team: one(IssueTeamValue),
})

interface PageInfoWire {
  hasNextPage: boolean
  endCursor: string | null
}
const PageInfoValue = defineValue<PageInfoWire>('linear-page-info', {
  hasNextPage: bool(),
  endCursor: orNull(text()),
})
interface IssuePageWire {
  nodes: LinearIssueWire[]
  pageInfo: PageInfoWire
}
const IssuePageValue = defineValue<IssuePageWire>('linear-issue-page', {
  nodes: list(one(LinearIssueValue)),
  pageInfo: one(PageInfoValue),
})
/** The answer of `ISSUES`: one page of the issues of a team. Imports read it too. */
export const IssuesAnswerValue = defineValue<{ team: { issues: IssuePageWire } }>(
  'linear-issues-answer',
  {
    team: one(
      defineValue<{ issues: IssuePageWire }>('linear-issues-team', { issues: one(IssuePageValue) }),
    ),
  },
)
const TeamAnswerValue = defineValue<{ team: LinearTeamWire }>('linear-team-answer', {
  team: one(TeamValue),
})
const IssueAnswerValue = defineValue<{ issue: LinearIssueWire }>('linear-issue-answer', {
  issue: one(LinearIssueValue),
})
const UpdateAnswerValue = defineValue<{
  issueUpdate: { success: boolean; issue: LinearIssueWire | null }
}>('linear-update-answer', {
  issueUpdate: one(
    defineValue<{ success: boolean; issue: LinearIssueWire | null }>('linear-issue-update', {
      success: bool(),
      issue: orNull(one(LinearIssueValue)),
    }),
  ),
})

/** The envelope of each GraphQL answer: `data`, or `errors` with a message. */
interface EnvelopeWire {
  data: unknown
  errors: readonly { message: string }[] | undefined
}
const EnvelopeValue = defineValue<EnvelopeWire>('linear-envelope', {
  data: orNullOrMissing(anyJson()),
  errors: orMissing(
    list(one(defineValue<{ message: string }>('linear-graphql-error', { message: text() }))),
  ),
})

/* The queries ------------------------------------------------------------------------------- */

const ISSUE_FIELDS = `fragment KilnIssue on Issue {
  id identifier title priority createdAt
  state { id type }
  assignee { displayName }
  team { id }
}`

const TEAM = `query KilnLinearTeam($id: String!) {
  team(id: $id) { id key name states { nodes { id name type position } } }
}`

/** 100 issues on each page: the limit of Linear is 250. */
export const ISSUES = `query KilnLinearIssues($team: String!, $after: String) {
  team(id: $team) {
    issues(first: 100, after: $after) { nodes { ...KilnIssue } pageInfo { hasNextPage endCursor } }
  }
}
${ISSUE_FIELDS}`

const ISSUE = `query KilnLinearIssue($id: String!) { issue(id: $id) { ...KilnIssue } }
${ISSUE_FIELDS}`

const ISSUE_UPDATE = `mutation KilnLinearIssueUpdate($id: String!, $input: IssueUpdateInput!) {
  issueUpdate(id: $id, input: $input) { success issue { ...KilnIssue } }
}
${ISSUE_FIELDS}`

/* The mapping ------------------------------------------------------------------------------- */

/** `WorkflowState.type` of Linear. Linear has no review type; a duplicate is canceled. */
const CATEGORY = new Map<string, StateCategory>([
  ['triage', StateCategory.Triage],
  ['backlog', StateCategory.Backlog],
  ['unstarted', StateCategory.Todo],
  ['started', StateCategory.Started],
  ['completed', StateCategory.Done],
  ['canceled', StateCategory.Canceled],
  ['duplicate', StateCategory.Canceled],
])
const categoryOf = (type: string) => CATEGORY.get(type) ?? StateCategory.Backlog

/** The priority numbers of Linear: 0 none, 1 urgent, 2 high, 3 medium, 4 low. */
const PRIORITIES: readonly Priority[] = [
  Priority.None,
  Priority.Urgent,
  Priority.High,
  Priority.Medium,
  Priority.Low,
]
export const priorityOf = (n: number): Priority => PRIORITIES[n] ?? Priority.None
export const linearPriority = (p: Priority): number => PRIORITIES.indexOf(p)

/** The workflow of the team in Kiln: the states of Linear, in the order of their type. */
export function linearStates(team: LinearTeamWire): WorkflowState[] {
  const order = [...CATEGORY.keys()]
  return [...team.states.nodes]
    .sort((a, b) => order.indexOf(a.type) - order.indexOf(b.type) || a.position - b.position)
    .map(s => ({ id: s.id, name: s.name, category: categoryOf(s.type) }))
}

/** A Linear issue in the words of Kiln. The ID of Linear is a UUID, so it is the ID in Kiln. */
export function issueOf(issue: LinearIssueWire): ExternalIssue {
  return {
    id: issue.id,
    key: issue.identifier,
    title: issue.title,
    category: categoryOf(issue.state.type),
    state: issue.state.id,
    priority: priorityOf(issue.priority),
    assignee: issue.assignee?.displayName ?? null,
    createdAt: Date.parse(issue.createdAt),
  }
}

/* The client -------------------------------------------------------------------------------- */

/** Linear refused a request. The message is the message of Linear, never the key. */
export class LinearError extends Error {
  override name = 'LinearError'
}

/** The fields of an edit that Kiln sends to Linear (`IssueUpdateInput`). */
export interface LinearEdit {
  title?: string
  stateId?: string
  priority?: number
}

export class LinearClient {
  readonly #key: string
  readonly #fetch: typeof globalThis.fetch
  readonly #url: string

  constructor(key: string, options: { fetch: typeof globalThis.fetch; url?: string }) {
    this.#key = key
    this.#fetch = options.fetch
    this.#url = options.url ?? LINEAR_API
  }

  async team(id: string): Promise<LinearTeamWire> {
    return (await this.#query(TeamAnswerValue, TEAM, { id })).team
  }

  /** Each issue of the team, page by page. */
  async issues(team: string): Promise<ExternalIssue[]> {
    const issues: ExternalIssue[] = []
    let after: string | null = null
    do {
      const page: IssuePageWire = (await this.#query(IssuesAnswerValue, ISSUES, { team, after }))
        .team.issues
      issues.push(...page.nodes.map(issueOf))
      after = page.pageInfo.hasNextPage ? page.pageInfo.endCursor : null
    } while (after !== null)
    return issues
  }

  async issue(id: string): Promise<ExternalIssue> {
    return issueOf((await this.#query(IssueAnswerValue, ISSUE, { id })).issue)
  }

  /** Sends an edit. Gives the issue as Linear has it after the edit. */
  async update(id: string, input: LinearEdit): Promise<ExternalIssue> {
    const { issueUpdate } = await this.#query(UpdateAnswerValue, ISSUE_UPDATE, { id, input })
    if (!issueUpdate.success || !issueUpdate.issue)
      throw new LinearError('Linear: the edit did not apply')
    return issueOf(issueUpdate.issue as LinearIssueWire)
  }

  async #query<W>(
    cls: Parameters<typeof readValue<W>>[0],
    query: string,
    variables: Record<string, unknown>,
  ): Promise<W> {
    const response = await this.#fetch(this.#url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: this.#key },
      body: JSON.stringify({ query, variables }),
    }).catch(() => {
      throw new LinearError('Linear did not answer')
    })
    const raw: unknown = await response.json().catch(() => null)
    const body = raw === null ? null : readValue(EnvelopeValue, raw).value
    const message = body?.errors?.[0]?.message
    if (message !== undefined) throw new LinearError(`Linear: ${message}`)
    if (!response.ok || !body?.data) throw new LinearError(`Linear: HTTP ${response.status}`)
    return readValue(cls, body.data).value as W
  }
}

/* The webhook ------------------------------------------------------------------------------- */

/** True when `header` is the hex HMAC SHA-256 of the raw body. With no secret, nothing passes. */
export function linearHookOk(
  body: string,
  header: string | undefined,
  secret: string | undefined,
): boolean {
  if (!secret || !header || !/^[0-9a-f]+$/i.test(header)) return false
  const given = Buffer.from(header, 'hex')
  const expected = createHmac('sha256', secret).update(body).digest()
  return given.length === expected.length && timingSafeEqual(given, expected)
}

/** Linear asks for a delivery in one minute of now, against a replay. */
export const LINEAR_HOOK_WINDOW_MS = 60_000

interface HookWire {
  type: string
  action: string
  webhookTimestamp: number
  data: { id: string; teamId: string | null }
}
const HookDataValue = defineValue<HookWire['data']>('linear-hook-data', {
  id: text(),
  teamId: orNull(text()),
})
export const LinearHookValue = defineValue<HookWire>('linear-hook', {
  type: text(),
  action: text(),
  webhookTimestamp: num(),
  data: one(HookDataValue),
})

/* The sealed key ---------------------------------------------------------------------------- */

const keyOf = (base64: string) => {
  const key = Buffer.from(base64, 'base64')
  if (key.length !== 32)
    throw new Error(
      'A seal key (KILN_LINEAR_TOKEN_KEY, KILN_WEBHOOK_KEY) must be 32 bytes in base64',
    )
  return key
}

/** The sizes of the IV and of the tag of a sealed value, in bytes. */
const IV_BYTES = 12
const TAG_BYTES = 16

/** The Linear API key, sealed with AES-256-GCM: the PRD keeps no Linear token in clear text. */
export function sealToken(token: string, base64Key: string): string {
  const iv = randomBytes(IV_BYTES)
  const cipher = createCipheriv('aes-256-gcm', keyOf(base64Key), iv)
  const sealed = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()])
  return [iv, cipher.getAuthTag(), sealed].map(b => b.toString('base64')).join('.')
}

/** Opens a value of `sealToken`. It throws when the key or a part of the value is not right. */
export function openToken(sealed: string, base64Key: string): string {
  const key = keyOf(base64Key)
  const [iv = '', tag = '', data = ''] = sealed.split('.')
  const [ivBytes, tagBytes] = [Buffer.from(iv, 'base64'), Buffer.from(tag, 'base64')]
  if (ivBytes.length !== IV_BYTES || tagBytes.length !== TAG_BYTES)
    throw new Error('A sealed value has an IV of 12 bytes and a tag of 16 bytes')
  const decipher = createDecipheriv('aes-256-gcm', key, ivBytes, { authTagLength: TAG_BYTES })
  decipher.setAuthTag(tagBytes)
  return Buffer.concat([decipher.update(Buffer.from(data, 'base64')), decipher.final()]).toString(
    'utf8',
  )
}
