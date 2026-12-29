// The migrations of the Kiln server, as a static list: the build needs no folder of files. Kysely
// runs them in name order. Run them with the migration URL of the config: the Migrator of Kysely
// takes an advisory lock of the session, and a pooler in transaction mode cannot keep it.
import { sql, type Kysely } from 'kysely'
import { Migrator, type Migration } from 'kysely/migration'

async function createKeyWorkspaces(db: Kysely<unknown>) {
  await db.schema
    .createTable('key_workspaces')
    .addColumn('workspace', 'text', column => column.primaryKey())
    .execute()
}

async function createKeyTeams(db: Kysely<unknown>) {
  await db.schema
    .createTable('key_teams')
    .addColumn('workspace', 'text', column => column.notNull())
    .addColumn('team', 'text', column => column.notNull())
    .addColumn('prefix', 'text', column => column.notNull())
    .addColumn('next', 'integer', column =>
      column
        .notNull()
        .defaultTo(1)
        .check(sql`next >= 1`),
    )
    .addPrimaryKeyConstraint('key_teams_pk', ['workspace', 'team'])
    .execute()
}

async function createKeyPrefixes(db: Kysely<unknown>) {
  await db.schema
    .createTable('key_prefixes')
    .addColumn('workspace', 'text', column => column.notNull())
    .addColumn('prefix', 'text', column => column.notNull())
    .addColumn('team', 'text', column => column.notNull())
    .addPrimaryKeyConstraint('key_prefixes_pk', ['workspace', 'prefix'])
    .addForeignKeyConstraint('key_prefixes_team_fk', ['workspace', 'team'], 'key_teams', [
      'workspace',
      'team',
    ])
    .execute()
}

async function createKeyNumbers(db: Kysely<unknown>) {
  await db.schema
    .createTable('key_numbers')
    .addColumn('workspace', 'text', column => column.notNull())
    .addColumn('team', 'text', column => column.notNull())
    .addColumn('number', 'integer', column => column.notNull().check(sql`number >= 1`))
    .addColumn('issue', 'text', column => column.notNull())
    .addPrimaryKeyConstraint('key_numbers_pk', ['workspace', 'team', 'number'])
    .addUniqueConstraint('key_numbers_issue_unique', ['workspace', 'team', 'issue'])
    .addForeignKeyConstraint('key_numbers_team_fk', ['workspace', 'team'], 'key_teams', [
      'workspace',
      'team',
    ])
    .execute()
}

async function createKeyIssues(db: Kysely<unknown>) {
  await db.schema
    .createTable('key_issues')
    .addColumn('workspace', 'text', column => column.notNull())
    .addColumn('issue', 'text', column => column.notNull())
    .addColumn('team', 'text', column => column.notNull())
    .addColumn('number', 'integer', column => column.notNull())
    .addPrimaryKeyConstraint('key_issues_pk', ['workspace', 'issue'])
    .addForeignKeyConstraint(
      'key_issues_number_fk',
      ['workspace', 'team', 'number'],
      'key_numbers',
      ['workspace', 'team', 'number'],
    )
    .execute()
}

async function createKeyAliases(db: Kysely<unknown>) {
  await db.schema
    .createTable('key_aliases')
    .addColumn('workspace', 'text', column => column.notNull())
    .addColumn('alias', 'text', column => column.notNull())
    .addColumn('issue', 'text', column => column.notNull())
    .addColumn('prefix', 'text')
    .addPrimaryKeyConstraint('key_aliases_pk', ['workspace', 'alias'])
    .addForeignKeyConstraint('key_aliases_issue_fk', ['workspace', 'issue'], 'key_issues', [
      'workspace',
      'issue',
    ])
    .execute()
  await db.schema
    .createIndex('key_aliases_prefix')
    .on('key_aliases')
    .columns(['workspace', 'prefix'])
    .execute()
}

async function createTrackerTeams(db: Kysely<unknown>) {
  await db.schema
    .createTable('tracker_teams')
    .addColumn('workspace', 'text', column => column.notNull())
    .addColumn('team', 'text', column => column.notNull())
    .addColumn('key', 'text')
    .addColumn('name', 'text', column => column.notNull())
    .addColumn('scale', 'jsonb', column => column.notNull())
    .addColumn('workflow', 'jsonb', column => column.notNull())
    .addColumn('projected_at', 'timestamptz', column => column.notNull())
    .addPrimaryKeyConstraint('tracker_teams_pk', ['workspace', 'team'])
    .execute()
}

async function createTrackerIssues(db: Kysely<unknown>) {
  await db.schema
    .createTable('tracker_issues')
    .addColumn('workspace', 'text', column => column.notNull())
    .addColumn('team', 'text', column => column.notNull())
    .addColumn('issue', 'text', column => column.notNull())
    .addColumn('key', 'text')
    .addColumn('title', 'text', column => column.notNull())
    .addColumn('state', 'text', column => column.notNull())
    .addColumn('priority', 'text', column => column.notNull())
    .addColumn('estimate_min', 'double precision')
    .addColumn('estimate_median', 'double precision')
    .addColumn('estimate_max', 'double precision')
    .addColumn('assignee', 'text')
    .addColumn('labels', 'jsonb', column => column.notNull())
    .addColumn('parent', 'text')
    .addColumn('project', 'text')
    .addColumn('cycle', 'text')
    .addColumn('due', 'text')
    .addColumn('flag', 'text')
    .addColumn('rank', 'text', column => column.notNull())
    .addColumn('created_at', 'timestamptz', column => column.notNull())
    .addColumn('created_by', 'text', column => column.notNull())
    .addPrimaryKeyConstraint('tracker_issues_pk', ['workspace', 'team', 'issue'])
    .execute()
  await db.schema
    .createIndex('tracker_issues_key')
    .on('tracker_issues')
    .columns(['workspace', 'key'])
    .execute()
}

async function createTrackerRelations(db: Kysely<unknown>) {
  await db.schema
    .createTable('tracker_relations')
    .addColumn('workspace', 'text', column => column.notNull())
    .addColumn('team', 'text', column => column.notNull())
    .addColumn('from_issue', 'text', column => column.notNull())
    .addColumn('kind', 'text', column => column.notNull())
    .addColumn('to_issue', 'text', column => column.notNull())
    .addColumn('by', 'text', column => column.notNull())
    .addColumn('at', 'timestamptz', column => column.notNull())
    .addPrimaryKeyConstraint('tracker_relations_pk', [
      'workspace',
      'team',
      'from_issue',
      'kind',
      'to_issue',
    ])
    .execute()
}

async function createTrackerStateChanges(db: Kysely<unknown>) {
  await db.schema
    .createTable('tracker_state_changes')
    .addColumn('workspace', 'text', column => column.notNull())
    .addColumn('team', 'text', column => column.notNull())
    .addColumn('issue', 'text', column => column.notNull())
    .addColumn('event', 'text', column => column.notNull())
    .addColumn('from_state', 'text')
    .addColumn('to_state', 'text', column => column.notNull())
    .addColumn('at', 'timestamptz', column => column.notNull())
    .addColumn('actor_kind', 'text', column => column.notNull())
    .addColumn('actor_id', 'text', column => column.notNull())
    .addPrimaryKeyConstraint('tracker_state_changes_pk', ['workspace', 'team', 'issue', 'event'])
    .execute()
}

export const MIGRATIONS: Readonly<Record<string, Migration>> = {
  /** The key ledger of FR-37: teams, prefixes, numbers, the issues and the old keys of imports. */
  '2026-12-06-01-key-ledger': {
    async up(db: Kysely<unknown>) {
      await createKeyWorkspaces(db)
      await createKeyTeams(db)
      await createKeyPrefixes(db)
      await createKeyNumbers(db)
      await createKeyIssues(db)
      await createKeyAliases(db)
    },
    async down(db: Kysely<unknown>) {
      for (const table of [
        'key_aliases',
        'key_issues',
        'key_numbers',
        'key_prefixes',
        'key_teams',
        'key_workspaces',
      ])
        await db.schema.dropTable(table).execute()
    },
  },
  /**
   * The sessions of POST /session (FR-1) and the members of each team (the rooms of WI-4). A
   * session keeps the SHA-256 of its token, never the token, and never the GitHub token.
   */
  '2026-12-06-02-sessions': {
    async up(db: Kysely<unknown>) {
      await db.schema
        .createTable('kiln_sessions')
        .addColumn('digest', 'text', column => column.primaryKey())
        .addColumn('login', 'text', column => column.notNull())
        .addColumn('node_id', 'text', column => column.notNull())
        .addColumn('expires_at', 'timestamptz', column => column.notNull())
        .execute()
      await db.schema
        .createIndex('kiln_sessions_expires')
        .on('kiln_sessions')
        .column('expires_at')
        .execute()
      await db.schema
        .createTable('kiln_team_members')
        .addColumn('team', 'text', column => column.notNull())
        .addColumn('login', 'text', column => column.notNull())
        .addPrimaryKeyConstraint('kiln_team_members_pk', ['team', 'login'])
        .execute()
    },
    async down(db: Kysely<unknown>) {
      await db.schema.dropTable('kiln_team_members').execute()
      await db.schema.dropTable('kiln_sessions').execute()
    },
  },
  /**
   * The saved state of each polled flag source (Kiln Tracker WI-6): the `SnapshotHistory` of
   * `@kiln/flags` as JSON, and the time of the last poll. Waffle keeps no history of its own.
   */
  '2026-12-07-01-flag-snapshots': {
    async up(db: Kysely<unknown>) {
      await db.schema
        .createTable('kiln_flag_snapshots')
        .addColumn('source', 'text', column => column.primaryKey())
        .addColumn('history', 'jsonb', column => column.notNull())
        .addColumn('polled_at', 'timestamptz', column => column.notNull())
        .execute()
    },
    async down(db: Kysely<unknown>) {
      await db.schema.dropTable('kiln_flag_snapshots').execute()
    },
  },
  /**
   * The projection of the team documents (Kiln Tracker WI-12): one row for each team, issue,
   * relation and change of state. Only the projector of the server writes these tables. The
   * documents stay the source of truth, so the projector can write each table again from them.
   */
  '2026-12-07-02-tracker-projection': {
    async up(db: Kysely<unknown>) {
      await createTrackerTeams(db)
      await createTrackerIssues(db)
      await createTrackerRelations(db)
      await createTrackerStateChanges(db)
    },
    async down(db: Kysely<unknown>) {
      for (const table of [
        'tracker_state_changes',
        'tracker_relations',
        'tracker_issues',
        'tracker_teams',
      ])
        await db.schema.dropTable(table).execute()
    },
  },
  /**
   * The search of the palette across teams (Kiln Tracker WI-21, FR-22): a view of the issues of
   * the projection with the column `id` that Scribe reads, and pg_trgm for its score. Neon and
   * Supabase have pg_trgm.
   * shortcut: no stored tsvector and no GIN index, so each search reads each issue of the teams
   * of the user. Add `tsvectorColumnSql` of Scribe when a workspace has many thousand issues.
   */
  '2026-12-07-03-issue-search': {
    async up(db: Kysely<unknown>) {
      await sql`create extension if not exists pg_trgm`.execute(db)
      await sql`
        create view tracker_issue_search as
        select issue as id, workspace, team, coalesce(key, '') as key, title from tracker_issues
      `.execute(db)
    },
    async down(db: Kysely<unknown>) {
      await db.schema.dropView('tracker_issue_search').execute()
    },
  },
  /**
   * The Linear link of a Linear-backed team (Kiln Tracker FR-27, WI-24). `token` is the Linear API
   * key, sealed with AES-256-GCM (`sealToken` of the server): the PRD keeps no token in clear
   * text. One Linear team backs one Kiln team at most.
   */
  '2026-12-07-04-linear-links': {
    async up(db: Kysely<unknown>) {
      await db.schema
        .createTable('kiln_linear_links')
        .addColumn('team', 'text', column => column.primaryKey())
        .addColumn('linear_team', 'text', column => column.notNull().unique())
        .addColumn('token', 'text', column => column.notNull())
        .addColumn('linked_by', 'text', column => column.notNull())
        .addColumn('linked_at', 'timestamptz', column => column.notNull())
        .execute()
    },
    async down(db: Kysely<unknown>) {
      await db.schema.dropTable('kiln_linear_links').execute()
    },
  },
  /**
   * The agent tokens (Kiln Tracker FR-28, WI-25). The table keeps only the SHA-256 of a token.
   * A token is for one agent of one team. A new token of the same agent replaces the old one.
   */
  '2026-12-07-05-agent-tokens': {
    async up(db: Kysely<unknown>) {
      await db.schema
        .createTable('kiln_agent_tokens')
        .addColumn('digest', 'text', column => column.primaryKey())
        .addColumn('team', 'text', column => column.notNull())
        .addColumn('agent', 'text', column => column.notNull())
        .addColumn('created_by', 'text', column => column.notNull())
        .addColumn('created_at', 'timestamptz', column => column.notNull())
        .addUniqueConstraint('kiln_agent_tokens_team_agent', ['team', 'agent'])
        .execute()
    },
    async down(db: Kysely<unknown>) {
      await db.schema.dropTable('kiln_agent_tokens').execute()
    },
  },
  /**
   * The parity rows of step 10 (Kiln Tracker FR-29, WI-26): the role of each member of a team,
   * and the webhooks out. `secret` is the signing secret of a webhook, sealed with AES-256-GCM
   * (`KILN_WEBHOOK_KEY`). A delivery row marks a change of state that a webhook got.
   */
  '2026-12-07-06-parity': {
    async up(db: Kysely<unknown>) {
      await db.schema
        .alterTable('kiln_team_members')
        .addColumn('role', 'text', column =>
          column
            .notNull()
            .defaultTo('member')
            .check(sql`role in ('admin', 'member', 'guest')`),
        )
        .execute()
      await db.schema
        .createTable('kiln_webhooks')
        .addColumn('id', 'text', column => column.primaryKey())
        .addColumn('team', 'text', column => column.notNull())
        .addColumn('url', 'text', column => column.notNull())
        .addColumn('secret', 'text', column => column.notNull())
        .addColumn('created_by', 'text', column => column.notNull())
        .addColumn('created_at', 'timestamptz', column => column.notNull())
        .execute()
      await db.schema
        .createTable('kiln_webhook_deliveries')
        .addColumn('webhook', 'text', column =>
          column.notNull().references('kiln_webhooks.id').onDelete('cascade'),
        )
        .addColumn('event', 'text', column => column.notNull())
        .addColumn('delivered_at', 'timestamptz', column => column.notNull())
        .addPrimaryKeyConstraint('kiln_webhook_deliveries_pk', ['webhook', 'event'])
        .execute()
    },
    async down(db: Kysely<unknown>) {
      await db.schema.dropTable('kiln_webhook_deliveries').execute()
      await db.schema.dropTable('kiln_webhooks').execute()
      await db.schema.alterTable('kiln_team_members').dropColumn('role').execute()
    },
  },
  /**
   * The team livery of the White label screen (three-pane plan TP-8, TP-9): the values that
   * `readLivery` of `@kiln/stacks` kept, as JSON, and the choice of "Built on Kiln".
   */
  '2026-12-08-01-team-livery': {
    async up(db: Kysely<unknown>) {
      await db.schema
        .createTable('kiln_team_liveries')
        .addColumn('team', 'text', column => column.primaryKey())
        .addColumn('livery', 'text', column => column.notNull())
        .addColumn('built_on_kiln', 'boolean', column => column.notNull())
        .addColumn('updated_by', 'text', column => column.notNull())
        .addColumn('updated_at', 'timestamptz', column => column.notNull())
        .execute()
    },
    async down(db: Kysely<unknown>) {
      await db.schema.dropTable('kiln_team_liveries').execute()
    },
  },
  // An estimate is in days from the start to Live (the time-estimates plan, 2026-12-14). The
  // scale of points goes, and the projection forgets the old estimates in points. The next pass
  // of each room writes the estimates in days again from the field `time` of the document.
  '2026-12-14-01-time-estimates': {
    async up(db: Kysely<unknown>) {
      await db.schema.alterTable('tracker_teams').dropColumn('scale').execute()
      await sql`update tracker_issues
        set estimate_min = null, estimate_median = null, estimate_max = null`.execute(db)
    },
    async down(db: Kysely<unknown>) {
      await db.schema
        .alterTable('tracker_teams')
        .addColumn('scale', 'jsonb', column => column.notNull().defaultTo(sql`'[]'::jsonb`))
        .execute()
    },
  },
  /**
   * The room tokens of a host app (ADR 0015): a token of a short life that only the Dovetail rooms
   * accept. `digest` is the SHA-256 of the token, as for a session.
   */
  '2026-12-29-01-room-tokens': {
    async up(db: Kysely<unknown>) {
      await db.schema
        .createTable('kiln_room_tokens')
        .addColumn('digest', 'text', column => column.primaryKey())
        .addColumn('login', 'text', column => column.notNull())
        .addColumn('node_id', 'text', column => column.notNull())
        .addColumn('expires_at', 'timestamptz', column => column.notNull())
        .execute()
      await db.schema
        .createIndex('kiln_room_tokens_expires')
        .on('kiln_room_tokens')
        .column('expires_at')
        .execute()
    },
    async down(db: Kysely<unknown>) {
      await db.schema.dropTable('kiln_room_tokens').execute()
    },
  },
}

/** The Migrator of Kysely on the list, with tables of its own: Benchdog can share the database. */
export function migrator<DB>(db: Kysely<DB>): Migrator {
  return new Migrator({
    db,
    provider: { getMigrations: async () => ({ ...MIGRATIONS }) },
    migrationTableName: 'kiln_migration',
    migrationLockTableName: 'kiln_migration_lock',
  })
}

/** Runs each migration that has not run. Gives the names of the migrations that ran. */
export async function migrateToLatest<DB>(db: Kysely<DB>): Promise<string[]> {
  const { error, results = [] } = await migrator(db).migrateToLatest()
  if (error) throw error
  return results.filter(result => result.status === 'Success').map(result => result.migrationName)
}
