// The key ledger of the server on Postgres (Kiln Tracker PRD FR-37, DEC-11, DEC-15, WI-12 and
// WI-34). It passes the same tests as `MemoryKeyLedger`, the reference of the rules. Each write
// is one transaction, and locks rows in one order: the workspace, then one team, then one issue.
// So two writes never wait on each other in a circle.
// - `assign` and `move` lock the row of the team: two syncs never take the same number.
// - A change of the prefixes or of the aliases locks the row of the workspace.
// The ledger keeps no session state, so it runs through a pooler in transaction mode.
import {
  KeyProblem,
  PREFIX,
  formatKey,
  normalizeKey,
  parseKey,
  type Assigned,
  type IssueRef,
  type KeyLedger,
  type KeyResult,
  type Resolved,
} from '@kiln/tracker'
import type { Transaction } from 'kysely'
import type { KilnDatabase } from './database.ts'
import type { KilnTables } from './schema.ts'

type Trx = Transaction<KilnTables>

const ok = <T>(value: T): KeyResult<T> => ({ ok: true, value })
const refuse = <T>(problem: KeyProblem): KeyResult<T> => ({ ok: false, problem })
/** The order of the text, by code point, as `MemoryKeyLedger`: not the collation of the server. */
const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)

/**
 * The codes of Postgres after which a write runs again: a unique key that another transaction
 * took first (two syncs of one issue to two teams), a failed serialization and a deadlock.
 */
const RETRY = new Set(['23505', '40001', '40P01'])
const ATTEMPTS = 3
/** The largest `integer` of Postgres. The ledger gives no larger number. */
const MAX_NUMBER = 2_147_483_647

const codeOf = (error: unknown) =>
  typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : null

export class PostgresKeyLedger implements KeyLedger {
  readonly #db: KilnDatabase
  readonly #workspace: string

  constructor(db: KilnDatabase, workspace: string) {
    this.#db = db
    this.#workspace = workspace
  }

  async createTeam(team: string, prefix: string): Promise<KeyResult<string>> {
    if (!PREFIX.test(prefix)) return refuse(KeyProblem.BadPrefix)
    return this.#write(async trx => {
      await this.#lockWorkspace(trx)
      const exists = await trx
        .selectFrom('key_teams')
        .select('team')
        .where('workspace', '=', this.#workspace)
        .where('team', '=', team)
        .executeTakeFirst()
      if (exists) return refuse(KeyProblem.TeamExists)
      if (await this.#prefixTaken(trx, prefix, null)) return refuse(KeyProblem.PrefixInUse)
      await trx
        .insertInto('key_teams')
        .values({ workspace: this.#workspace, team, prefix })
        .execute()
      await trx
        .insertInto('key_prefixes')
        .values({ workspace: this.#workspace, prefix, team })
        .execute()
      return ok(prefix)
    })
  }

  async renameTeam(team: string, prefix: string): Promise<KeyResult<string>> {
    if (!PREFIX.test(prefix)) return refuse(KeyProblem.BadPrefix)
    return this.#write(async trx => {
      await this.#lockWorkspace(trx)
      const keys = await this.#lockTeam(trx, team)
      if (!keys) return refuse(KeyProblem.UnknownTeam)
      if (keys.prefix === prefix) return ok(prefix)
      if (await this.#prefixTaken(trx, prefix, team)) return refuse(KeyProblem.PrefixInUse)
      await trx
        .insertInto('key_prefixes')
        .values({ workspace: this.#workspace, prefix, team })
        .onConflict(conflict => conflict.columns(['workspace', 'prefix']).doNothing())
        .execute()
      await trx
        .updateTable('key_teams')
        .set({ prefix })
        .where('workspace', '=', this.#workspace)
        .where('team', '=', team)
        .execute()
      return ok(prefix)
    })
  }

  async assign(team: string, issues: readonly IssueRef[]): Promise<KeyResult<Assigned[]>> {
    const seen = new Set<string>()
    const ordered = [...issues]
      .sort((a, b) => a.createdAt - b.createdAt || byText(a.id, b.id))
      .filter(issue => !seen.has(issue.id) && seen.add(issue.id))
    return this.#write(async trx => {
      const keys = await this.#lockTeam(trx, team)
      if (!keys) return refuse(KeyProblem.UnknownTeam)
      if (ordered.length === 0) return ok([])
      const known = new Map(
        (
          await this.#keys(trx)
            .where(
              'key_issues.issue',
              'in',
              ordered.map(issue => issue.id),
            )
            .execute()
        ).map(row => [row.issue, formatKey(row.prefix, row.number)]),
      )
      let next = keys.next
      const fresh: { issue: string; number: number }[] = []
      const assigned = ordered.map(({ id }): Assigned => {
        const key = known.get(id)
        if (key !== undefined) return { issue: id, key, fresh: false }
        fresh.push({ issue: id, number: next })
        next += 1
        return { issue: id, key: formatKey(keys.prefix, next - 1), fresh: true }
      })
      if (fresh.length > 0) {
        const rows = fresh.map(row => ({ workspace: this.#workspace, team, ...row }))
        await trx.insertInto('key_numbers').values(rows).execute()
        await trx.insertInto('key_issues').values(rows).execute()
        await trx
          .updateTable('key_teams')
          .set({ next })
          .where('workspace', '=', this.#workspace)
          .where('team', '=', team)
          .execute()
      }
      return ok(assigned)
    })
  }

  async move(issue: string, team: string): Promise<KeyResult<string>> {
    return this.#write(async trx => {
      const keys = await this.#lockTeam(trx, team)
      const now = await trx
        .selectFrom('key_issues')
        .select(['team', 'number'])
        .where('workspace', '=', this.#workspace)
        .where('issue', '=', issue)
        .forNoKeyUpdate()
        .executeTakeFirst()
      if (!now) return refuse(KeyProblem.UnknownIssue)
      if (!keys) return refuse(KeyProblem.UnknownTeam)
      if (now.team === team) return ok(formatKey(keys.prefix, now.number))
      const held = await trx
        .selectFrom('key_numbers')
        .select('number')
        .where('workspace', '=', this.#workspace)
        .where('team', '=', team)
        .where('issue', '=', issue)
        .executeTakeFirst()
      const number = held?.number ?? keys.next
      if (!held) {
        await trx
          .insertInto('key_numbers')
          .values({ workspace: this.#workspace, team, number, issue })
          .execute()
        await trx
          .updateTable('key_teams')
          .set({ next: keys.next + 1 })
          .where('workspace', '=', this.#workspace)
          .where('team', '=', team)
          .execute()
      }
      await trx
        .updateTable('key_issues')
        .set({ team, number })
        .where('workspace', '=', this.#workspace)
        .where('issue', '=', issue)
        .execute()
      return ok(formatKey(keys.prefix, number))
    })
  }

  async addAlias(alias: string, issue: string): Promise<KeyResult<string>> {
    return this.#write(async trx => {
      await this.#lockWorkspace(trx)
      const now = await trx
        .selectFrom('key_issues')
        .select('issue')
        .where('workspace', '=', this.#workspace)
        .where('issue', '=', issue)
        .executeTakeFirst()
      if (!now) return refuse(KeyProblem.UnknownIssue)
      const text = normalizeKey(alias)
      const prefix = parseKey(text)?.prefix ?? null
      if (prefix !== null && (await this.#teamOfPrefix(trx, prefix)) !== null)
        return refuse(KeyProblem.AliasTaken)
      const owner = await trx
        .selectFrom('key_aliases')
        .select('issue')
        .where('workspace', '=', this.#workspace)
        .where('alias', '=', text)
        .executeTakeFirst()
      if (owner && owner.issue !== issue) return refuse(KeyProblem.AliasTaken)
      await trx
        .insertInto('key_aliases')
        .values({ workspace: this.#workspace, alias: text, issue, prefix })
        .onConflict(conflict => conflict.columns(['workspace', 'alias']).doNothing())
        .execute()
      return ok(text)
    })
  }

  async keyOf(issue: string): Promise<string | null> {
    return this.#read(trx => this.#keyNow(trx, issue))
  }

  async aliasesOf(issue: string): Promise<string[]> {
    return this.#read(async trx => {
      const now = await this.#keyNow(trx, issue)
      const held = await trx
        .selectFrom('key_numbers')
        .innerJoin('key_prefixes', join =>
          join
            .onRef('key_prefixes.workspace', '=', 'key_numbers.workspace')
            .onRef('key_prefixes.team', '=', 'key_numbers.team'),
        )
        .select(['key_prefixes.prefix', 'key_numbers.number'])
        .where('key_numbers.workspace', '=', this.#workspace)
        .where('key_numbers.issue', '=', issue)
        .execute()
      const imported = await trx
        .selectFrom('key_aliases')
        .select('alias')
        .where('workspace', '=', this.#workspace)
        .where('issue', '=', issue)
        .execute()
      const keys = new Set([
        ...held.map(row => formatKey(row.prefix, row.number)),
        ...imported.map(row => row.alias),
      ])
      if (now !== null) keys.delete(now)
      return [...keys].sort(byText)
    })
  }

  async resolve(text: string): Promise<Resolved | null> {
    const normal = normalizeKey(text)
    const parsed = parseKey(normal)
    return this.#read(async trx => {
      const team = parsed ? await this.#teamOfPrefix(trx, parsed.prefix) : null
      if (team !== null && parsed && parsed.number > MAX_NUMBER) return null
      const row =
        team !== null && parsed
          ? await trx
              .selectFrom('key_numbers')
              .select('issue')
              .where('workspace', '=', this.#workspace)
              .where('team', '=', team)
              .where('number', '=', parsed.number)
              .executeTakeFirst()
          : await trx
              .selectFrom('key_aliases')
              .select('issue')
              .where('workspace', '=', this.#workspace)
              .where('alias', '=', normal)
              .executeTakeFirst()
      if (!row) return null
      const key = (await this.#keyNow(trx, row.issue)) as string
      return { issue: row.issue, key, alias: key !== normal }
    })
  }

  async prefixes(): Promise<string[]> {
    const rows = await this.#db
      .selectFrom('key_prefixes')
      .select('prefix')
      .where('workspace', '=', this.#workspace)
      .execute()
    return rows.map(row => row.prefix).sort(byText)
  }

  /** Runs a write in a transaction, and runs it again after a conflict with another write. */
  async #write<T>(work: (trx: Trx) => Promise<KeyResult<T>>): Promise<KeyResult<T>> {
    for (let attempt = 1; ; attempt++) {
      try {
        return await this.#db.transaction().execute(work)
      } catch (error) {
        if (attempt >= ATTEMPTS || !RETRY.has(codeOf(error) ?? '')) throw error
      }
    }
  }

  /** Runs reads on one snapshot. */
  #read<T>(work: (trx: Trx) => Promise<T>): Promise<T> {
    return this.#db
      .transaction()
      .setIsolationLevel('repeatable read')
      .setAccessMode('read only')
      .execute(work)
  }

  async #lockWorkspace(trx: Trx) {
    await trx
      .insertInto('key_workspaces')
      .values({ workspace: this.#workspace })
      .onConflict(conflict => conflict.column('workspace').doNothing())
      .execute()
    await trx
      .selectFrom('key_workspaces')
      .select('workspace')
      .where('workspace', '=', this.#workspace)
      .forUpdate()
      .execute()
  }

  /** The row of a team, locked until the end of the transaction, or undefined. */
  #lockTeam(trx: Trx, team: string) {
    return trx
      .selectFrom('key_teams')
      .select(['prefix', 'next'])
      .where('workspace', '=', this.#workspace)
      .where('team', '=', team)
      .forNoKeyUpdate()
      .executeTakeFirst()
  }

  /** The issues, with their number and the prefix of their team now. */
  #keys(trx: Trx) {
    return trx
      .selectFrom('key_issues')
      .innerJoin('key_teams', join =>
        join
          .onRef('key_teams.workspace', '=', 'key_issues.workspace')
          .onRef('key_teams.team', '=', 'key_issues.team'),
      )
      .select(['key_issues.issue', 'key_issues.number', 'key_teams.prefix'])
      .where('key_issues.workspace', '=', this.#workspace)
  }

  async #keyNow(trx: Trx, issue: string): Promise<string | null> {
    const row = await this.#keys(trx).where('key_issues.issue', '=', issue).executeTakeFirst()
    return row ? formatKey(row.prefix, row.number) : null
  }

  async #teamOfPrefix(trx: Trx, prefix: string): Promise<string | null> {
    const row = await trx
      .selectFrom('key_prefixes')
      .select('team')
      .where('workspace', '=', this.#workspace)
      .where('prefix', '=', prefix)
      .executeTakeFirst()
    return row?.team ?? null
  }

  /** True when another team has the prefix now or had it, or an old key of an import uses it. */
  async #prefixTaken(trx: Trx, prefix: string, team: string | null): Promise<boolean> {
    const owner = await this.#teamOfPrefix(trx, prefix)
    if (owner !== null && owner !== team) return true
    const imported = await trx
      .selectFrom('key_aliases')
      .select('alias')
      .where('workspace', '=', this.#workspace)
      .where('prefix', '=', prefix)
      .limit(1)
      .executeTakeFirst()
    return imported !== undefined
  }
}
