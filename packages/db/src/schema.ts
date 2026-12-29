// The tables of the Kiln server, as Kysely types. The migrations make them (migrations.ts).
import type { ColumnType, Generated } from 'kysely'

/** One row for each workspace: the key ledger locks it to change the prefixes and the aliases. */
export interface KeyWorkspacesTable {
  workspace: string
}

/** The key of each team now, and its next number (FR-37). */
export interface KeyTeamsTable {
  workspace: string
  team: string
  prefix: string
  next: Generated<number>
}

/** Each prefix of each team, now and before. A prefix belongs to one team for ever. */
export interface KeyPrefixesTable {
  workspace: string
  prefix: string
  team: string
}

/** Each number that a team gave, and its issue. A number is never used again. */
export interface KeyNumbersTable {
  workspace: string
  team: string
  number: number
  issue: string
}

/** The team and the number of each issue now. */
export interface KeyIssuesTable {
  workspace: string
  issue: string
  team: string
  number: number
}

/** The old keys of imports (Linear, Jira, GitHub Issues), with the prefix of a key. */
export interface KeyAliasesTable {
  workspace: string
  alias: string
  issue: string
  prefix: string | null
}

/** A session of the Kiln server (FR-1): the SHA-256 of its token, the GitHub user and the end. */
export interface KilnSessionsTable {
  digest: string
  login: string
  /** The node ID of the GitHub user: a login can change, the node ID does not. */
  node_id: string
  expires_at: Date
}

/** A room token of a host app (ADR 0015): the columns of a session, with a life of one minute. */
export type KilnRoomTokensTable = KilnSessionsTable

/** The GitHub logins that may join the room of a team. */
export interface KilnTeamMembersTable {
  team: string
  login: string
  /** admin, member or guest (FR-29). The server writes the same role into the team document. */
  role: ColumnType<string, string | undefined, string>
}

/** A webhook out of a team (FR-29). `secret` is sealed with `KILN_WEBHOOK_KEY`. */
export interface KilnWebhooksTable {
  id: string
  team: string
  url: string
  secret: string
  created_by: string
  created_at: Date
}

/** The livery of a team (TP-9): JSON of the values that `readLivery` kept. */
export interface KilnTeamLiveriesTable {
  team: string
  livery: string
  built_on_kiln: boolean
  updated_by: string
  updated_at: Date
}

/** A change of state that a webhook got. */
export interface KilnWebhookDeliveriesTable {
  webhook: string
  event: string
  delivered_at: Date
}

/** The Linear link of a Linear-backed team (FR-27). The token is sealed. */
export interface KilnLinearLinksTable {
  team: string
  linear_team: string
  token: string
  linked_by: string
  linked_at: Date
}

/** The token of an agent for one team (Tracker FR-28). `agent` is `agent:<name>`. */
export interface KilnAgentTokensTable {
  /** The SHA-256 of the token, as hex. */
  digest: string
  team: string
  agent: string
  created_by: string
  created_at: Date
}

/** The saved `SnapshotHistory` of a polled flag source, such as Waffle (WI-6). */
export interface KilnFlagSnapshotsTable {
  /** The value of the `FlagSourceKind`, such as `waffle`. */
  source: string
  /** The `SnapshotHistoryJSON` of `@kiln/flags`. */
  history: unknown
  polled_at: Date
}

/** The projection of a team document (WI-12): the settings of the team. */
export interface TrackerTeamsTable {
  workspace: string
  /** The ID of the team in the key ledger: the key of its room `team:<KEY>`. */
  team: string
  /** The key that the server wrote into the document, or null. */
  key: string | null
  name: string
  workflow: unknown
  projected_at: Date
}

/** The projection of one issue of a team document (FR-9). */
export interface TrackerIssuesTable {
  workspace: string
  team: string
  issue: string
  key: string | null
  title: string
  state: string
  priority: string
  estimate_min: number | null
  estimate_median: number | null
  estimate_max: number | null
  assignee: string | null
  labels: unknown
  parent: string | null
  project: string | null
  cycle: string | null
  due: string | null
  flag: string | null
  rank: string
  created_at: Date
  created_by: string
}

/** The projection of one relation between two issues (FR-10). */
export interface TrackerRelationsTable {
  workspace: string
  team: string
  from_issue: string
  kind: string
  to_issue: string
  by: string
  at: Date
}

/** The projection of one change of state (FR-11). */
export interface TrackerStateChangesTable {
  workspace: string
  team: string
  issue: string
  event: string
  from_state: string | null
  to_state: string
  at: Date
  actor_kind: string
  actor_id: string
}

export interface KilnTables {
  key_workspaces: KeyWorkspacesTable
  key_teams: KeyTeamsTable
  key_prefixes: KeyPrefixesTable
  key_numbers: KeyNumbersTable
  key_issues: KeyIssuesTable
  key_aliases: KeyAliasesTable
  kiln_sessions: KilnSessionsTable
  kiln_room_tokens: KilnRoomTokensTable
  kiln_team_members: KilnTeamMembersTable
  kiln_flag_snapshots: KilnFlagSnapshotsTable
  kiln_linear_links: KilnLinearLinksTable
  kiln_agent_tokens: KilnAgentTokensTable
  kiln_webhooks: KilnWebhooksTable
  kiln_webhook_deliveries: KilnWebhookDeliveriesTable
  kiln_team_liveries: KilnTeamLiveriesTable
  tracker_teams: TrackerTeamsTable
  tracker_issues: TrackerIssuesTable
  tracker_relations: TrackerRelationsTable
  tracker_state_changes: TrackerStateChangesTable
}
