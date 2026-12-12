// GET /export (Kiln Tracker PRD FR-13): each record of the workspace from the projection, with
// the history of the states, and the snapshot of each document of the team rooms. The answer is
// a Millwork value. The comment threads are in the snapshots of the issue texts: the issue text
// has no typed map yet (WI-11), so the projection has no comment rows.
import { PostgresDocPersistence, type PgQueryable } from '@dovetail-ts/server/postgres'
import { CompiledQuery, sql } from 'kysely'
import type { KilnDatabase } from '@kiln/db'
import { defineValue, list, num, one, orNull, text } from '@kiln/github'
import {
  EstimateValue,
  WorkflowStateValue,
  type EstimateWire,
  type WorkflowStateWire,
} from '@kiln/tracker-docs'
import { loadDoc, WORKSPACE } from './tracker.ts'

export interface ExportTeam {
  team: string
  key: string | null
  name: string
  scale: number[]
  workflow: WorkflowStateWire[]
}
export interface ExportIssue {
  team: string
  id: string
  key: string | null
  title: string
  state: string
  priority: string
  estimate: EstimateWire
  assignee: string | null
  labels: string[]
  parent: string | null
  project: string | null
  cycle: string | null
  due: string | null
  flag: string | null
  rank: string
  createdAt: number
  createdBy: string
}
export interface ExportRelation {
  team: string
  from: string
  kind: string
  to: string
  by: string
  at: number
}
export interface ExportChange {
  team: string
  issue: string
  event: string
  from: string | null
  to: string
  at: number
  actor: { kind: string; id: string }
}
export interface ExportSnapshot {
  room: string
  doc: string
  /** The snapshot of the document (`DocHandle.snapshot()` of Yjs), as base64. */
  snapshot: string
}
export interface ExportAnswer {
  workspace: string
  teams: ExportTeam[]
  issues: ExportIssue[]
  relations: ExportRelation[]
  changes: ExportChange[]
  snapshots: ExportSnapshot[]
}

const TeamValue = defineValue<ExportTeam>('export-team', {
  team: text(),
  key: orNull(text()),
  name: text(),
  scale: list(num()),
  workflow: list(one(WorkflowStateValue)),
})
const IssueValue = defineValue<ExportIssue>('export-issue', {
  team: text(),
  id: text(),
  key: orNull(text()),
  title: text(),
  state: text(),
  priority: text(),
  estimate: one(EstimateValue),
  assignee: orNull(text()),
  labels: list(text()),
  parent: orNull(text()),
  project: orNull(text()),
  cycle: orNull(text()),
  due: orNull(text()),
  flag: orNull(text()),
  rank: text(),
  createdAt: num(),
  createdBy: text(),
})
const RelationValue = defineValue<ExportRelation>('export-relation', {
  team: text(),
  from: text(),
  kind: text(),
  to: text(),
  by: text(),
  at: num(),
})
const ActorValue = defineValue<{ kind: string; id: string }>('export-actor', {
  kind: text(),
  id: text(),
})
const ChangeValue = defineValue<ExportChange>('export-change', {
  team: text(),
  issue: text(),
  event: text(),
  from: orNull(text()),
  to: text(),
  at: num(),
  actor: one(ActorValue),
})
const SnapshotValue = defineValue<ExportSnapshot>('export-snapshot', {
  room: text(),
  doc: text(),
  snapshot: text(),
})

/** The answer of GET /export. */
export const ExportValue = defineValue<ExportAnswer>('export-answer', {
  workspace: text(),
  teams: list(one(TeamValue)),
  issues: list(one(IssueValue)),
  relations: list(one(RelationValue)),
  changes: list(one(ChangeValue)),
  snapshots: list(one(SnapshotValue)),
})

/** The Kysely database as the queryable of the Dovetail stores. */
const queryableOf = (db: KilnDatabase): PgQueryable => ({
  query: async <R>(text: string, params: unknown[] = []) =>
    db.executeQuery<R>(CompiledQuery.raw(text, params)) as Promise<{ rows: R[] }>,
})

const ms = (date: Date) => date.getTime()

/** The export of the workspace. */
export async function exportWorkspace(db: KilnDatabase): Promise<ExportAnswer> {
  const teams = await db
    .selectFrom('tracker_teams')
    .selectAll()
    .where('workspace', '=', WORKSPACE)
    .orderBy('team')
    .execute()
  const issues = await db
    .selectFrom('tracker_issues')
    .selectAll()
    .where('workspace', '=', WORKSPACE)
    .orderBy('team')
    .orderBy('rank')
    .orderBy('issue')
    .execute()
  const relations = await db
    .selectFrom('tracker_relations')
    .selectAll()
    .where('workspace', '=', WORKSPACE)
    .orderBy('team')
    .orderBy('from_issue')
    .orderBy('kind')
    .orderBy('to_issue')
    .execute()
  const changes = await db
    .selectFrom('tracker_state_changes')
    .selectAll()
    .where('workspace', '=', WORKSPACE)
    .orderBy('at')
    .orderBy('event')
    .execute()
  // The documents of the team rooms: the team document first, then the issue texts.
  const { rows } = await sql<{ room: string; doc: string }>`
    select room, doc from dovetail_docs where room like 'team:%'
    order by room, doc = 'issues' desc, doc`.execute(db)
  const docs = new PostgresDocPersistence(queryableOf(db))
  const snapshots: ExportSnapshot[] = []
  // shortcut: holds the whole export in memory; stream it when a workspace gets too large.
  for (const { room, doc } of rows) {
    const handle = await loadDoc(docs, room, doc)
    try {
      snapshots.push({ room, doc, snapshot: Buffer.from(handle.snapshot()).toString('base64') })
    } finally {
      handle.destroy()
    }
  }
  return {
    workspace: WORKSPACE,
    teams: teams.map(row => ({
      team: row.team,
      key: row.key,
      name: row.name,
      scale: row.scale as number[],
      workflow: row.workflow as WorkflowStateWire[],
    })),
    issues: issues.map(row => ({
      team: row.team,
      id: row.issue,
      key: row.key,
      title: row.title,
      state: row.state,
      priority: row.priority,
      estimate: { min: row.estimate_min, median: row.estimate_median, max: row.estimate_max },
      assignee: row.assignee,
      labels: row.labels as string[],
      parent: row.parent,
      project: row.project,
      cycle: row.cycle,
      due: row.due,
      flag: row.flag,
      rank: row.rank,
      createdAt: ms(row.created_at),
      createdBy: row.created_by,
    })),
    relations: relations.map(row => ({
      team: row.team,
      from: row.from_issue,
      kind: row.kind,
      to: row.to_issue,
      by: row.by,
      at: ms(row.at),
    })),
    changes: changes.map(row => ({
      team: row.team,
      issue: row.issue,
      event: row.event,
      from: row.from_state,
      to: row.to_state,
      at: ms(row.at),
      actor: { kind: row.actor_kind, id: row.actor_id },
    })),
    snapshots,
  }
}
