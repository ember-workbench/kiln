// The tracker rooms on the server (Kiln Tracker WI-12): the check of each client update, the
// keys of the ledger at the first sync (FR-37), and the projection of each team document into
// the `tracker_*` tables. The documents stay the source of truth. Only this file writes the
// projection, and only the server writes keys and aliases into a document.
import type { DocHandle } from '@dovetail-ts/crdt'
import { yjsEngine } from '@dovetail-ts/crdt-yjs'
import type { DocPersistence, ServerBus, UpdateContext } from '@dovetail-ts/server'
import { PostgresKeyLedger, type KilnDatabase } from '@kiln/db'
import { findIssue } from '@kiln/stacks'
import { parseKey, PREFIX } from '@kiln/tracker'
import type { TeamRole } from '@kiln/tracker-docs'
import {
  ActorKind,
  agentIssue,
  Backing,
  checkUpdate,
  DocProblem,
  findIssueByKey,
  issueTextDoc,
  readyIssues,
  runRules,
  takeIssue,
  type AgentIssue,
  DocRefused,
  fileOpsIssue,
  GITHUB_ISSUE,
  importIssues,
  isId,
  linearAuthor,
  linkLinear,
  mirrorIssue,
  moveByPullRequest,
  moveFlagIssues,
  type Author,
  type ExternalIssue,
  type ImportSource,
  type Issue,
  type OpsIssue,
  type Relation,
  type StateChange,
  type WorkflowState,
  type ReleaseStep,
  TeamDoc,
  TEAM_DOC,
  workflowWire,
} from '@kiln/tracker-docs'
import { sql } from 'kysely'
import { randomUUID } from 'node:crypto'
import { AGENT_COMMENTS, AGENT_THREADS, ToolError } from './agents.ts'
import { authorMayMove, type PullRequestMove } from './hooks.ts'
import type { KilnUser } from './sessions.ts'
import { GitHubOrgError } from '@benchdog-ts/authz'
import type { GrantSource } from './org-roles.ts'
import { hasRole, rolesIn, WRITER_ROLES } from './policy.ts'

/** The one workspace of a Kiln server: the key ledger and the projection are for it. */
export const WORKSPACE = 'kiln'

/** The engine of the documents (DEC-12, FW-4: Yjs). */
export const ENGINE = yjsEngine()

/** The id of the tracker on the bus. Each server relays its messages, this server too. */
const BUS_ID = 'kiln-tracker'
/** The origin of the writes of the server, as `SERVER_ORIGIN` of Dovetail WI-27. */
const SERVER_ORIGIN = 'server'

/** The team where Benchdog files the halts and the stale flags (FR-19). */
export const OPS_TEAM = 'OPS'

/** The author of the writes of Benchdog: the issues that it files, and the release moves. */
const benchdogAt = (at: number): Author => ({
  actor: { kind: ActorKind.Benchdog, id: 'benchdog' },
  at,
  origin: SERVER_ORIGIN,
})

/**
 * The start of the description, as a Yjs relative position in JSON (`relativePositionToJSON` of
 * yjs 13). The Tiptap binding of Dovetail resolves the anchor of a thread from it.
 */
const START = { tname: 'description', assoc: 0 }

/** The longest comment of an agent: 10 KB of UTF-8, so a token cannot fill an issue text. */
const COMMENT_LIMIT = 10_240

/** The issue of `key` that an agent can change, or a `ToolError` with the words for the agent. */
function issueFor(doc: TeamDoc, team: string, key: string) {
  if (doc.team().backing === Backing.Linear) throw new ToolError(DocProblem.LinearBacked.word)
  const issue = findIssueByKey(doc, key)
  if (!issue) throw new ToolError(`No issue ${key} in the team ${team}.`)
  return issue
}

const TEAM_ROOM = /^team:(.+)$/
const ISSUE_TEXT = /^issue:(.+)$/

/** The team of a room `team:<KEY>`, or null. */
export function teamOf(room: string): string | null {
  const team = TEAM_ROOM.exec(room)?.[1]
  return team !== undefined && PREFIX.test(team) ? team : null
}

const toBase64 = (bytes: Uint8Array) => Buffer.from(bytes).toString('base64')
const fromBase64 = (text: string) => new Uint8Array(Buffer.from(text, 'base64'))

export interface TrackerOptions {
  db: KilnDatabase
  /** The store of the Dovetail documents. */
  docs: DocPersistence
  /** The bus of the Dovetail servers: the writes of the server go to each member on it. */
  bus: ServerBus
  now: () => number
  log: (line: string) => void
  /** Runs after each pass of a team, for example the webhooks out (FR-29). */
  afterPass?: (team: string) => Promise<unknown>
  /** The grants of each login, from the source of KILN_ROLES: the roles of a member. */
  grants: GrantSource
}

export class Tracker {
  readonly #options: TrackerOptions
  readonly #ledger: PostgresKeyLedger
  /** The pass of each room that runs now, and the rooms that need one more pass after it. */
  readonly #running = new Map<string, Promise<void>>()
  readonly #again = new Set<string>()

  /**
   * The store to give to the Dovetail server. After it stores a client update of a team
   * document, it gives the keys and projects the document.
   */
  readonly docs: DocPersistence

  constructor(options: TrackerOptions) {
    this.#options = options
    this.#ledger = new PostgresKeyLedger(options.db, WORKSPACE)
    const inner = options.docs
    this.docs = {
      load: (room, doc) => inner.load(room, doc),
      append: async (room, doc, update) => {
        await inner.append(room, doc, update)
        if (doc === TEAM_DOC && teamOf(room) !== null) this.#schedule(room)
      },
    }
  }

  /**
   * `validateUpdate` of the Dovetail server. A team room has the team document and one text for
   * each issue. An update of the team document goes through the checks of WI-11, on a copy of the
   * stored document. The log of a refusal names the map, the key and the problem, never a value.
   */
  validateUpdate = async (update: Uint8Array, context: UpdateContext<KilnUser>) => {
    const { user, room, doc } = context
    if (!user || teamOf(room) === null) return false
    const text = ISSUE_TEXT.exec(doc)?.[1]
    if (text !== undefined) return this.#mayWriteText(user, teamOf(room)!, text)
    return doc === TEAM_DOC && this.#checkTeamUpdate(update, user, room)
  }

  /**
   * Only the server writes a Linear-backed team (FR-27); Kiln does not mirror the issue texts.
   * An agent comments through the MCP tools only: it does not write an issue text (FR-28).
   * Only an owner, an admin or a member of the team writes an issue text (FR-29). A guest, a
   * revoked login and a login with a deny grant only read: the check fails closed.
   */
  async #mayWriteText(user: KilnUser, team: string, issue: string): Promise<boolean> {
    return (
      user.agentTeam === undefined &&
      isId(issue) &&
      !(await this.linearBacked(team)) &&
      (await this.#writer(team, user.id))
    )
  }

  /** The check of an update of the team document, on a copy of the stored document. */
  async #checkTeamUpdate(update: Uint8Array, user: KilnUser, room: string): Promise<boolean> {
    // shortcut: loads each stored update for each check; keep a copy of each room in memory, or
    // compact the updates (Dovetail ADR 0029), when a team document gets slow to load.
    const current = await this.#load(room)
    // An agent token joins as its agent (FR-28): `checkChange` allows it less than a person.
    const kind = user.agentTeam === undefined ? ActorKind.Person : ActorKind.Agent
    try {
      const problems = checkUpdate(current, update, { kind, id: user.id })
      if (problems.length === 0) return true
      const named = problems.map(p => `${p.map}/${safeKey(p.key)} ${p.problem.value}`).join(', ')
      this.#options.log(`refused update ${room}/${TEAM_DOC}: ${named}`)
      return false
    } finally {
      current.destroy()
    }
  }

  /**
   * Moves the issue of a pull request (FR-15): the key in the branch, the title or after a magic
   * word, of a team of the ledger. The author of the pull request must have a role
   * (`authorMayMove`): `isMember` runs only for a key of an issue that exists, and its error goes
   * to the caller. The move has the author GitHub, with the pull request as its ID. The load, the
   * check and the write run in the lock of the team, so two deliveries at one time write one
   * event. Then the pass projects the move. Gives the keys that moved.
   */
  async movePullRequest(
    move: PullRequestMove,
    isMember: (login: string) => Promise<boolean>,
  ): Promise<{ moved: string[]; state?: string }> {
    const step = move.step
    if (!step) return { moved: [] }
    const found = findIssue(move.pr, new Set(await this.#ledger.prefixes()))
    const resolved = found && parseKey(found.id) ? await this.#ledger.resolve(found.id) : null
    if (!resolved) return { moved: [] }
    const row = await this.#options.db
      .selectFrom('key_issues')
      .select('team')
      .where('workspace', '=', WORKSPACE)
      .where('issue', '=', resolved.issue)
      .executeTakeFirst()
    if (!row || !(await authorMayMove(move, isMember))) return { moved: [] }
    const pr = `${move.pr.repo}#${move.pr.number}`
    const author = { actor: { kind: ActorKind.GitHub, id: pr }, at: move.at, origin: SERVER_ORIGIN }
    const state = await this.#change(row.team, doc => {
      try {
        return moveByPullRequest(doc, resolved.issue, step, author)
      } catch (error) {
        // A refusal is a rule of the team, not a failure of the server: log it and answer 200.
        // GitHub does not send a failed delivery again by itself
        // (https://docs.github.com/webhooks/using-webhooks/handling-failed-webhook-deliveries).
        if (!(error instanceof DocRefused)) throw error
        const problems = error.problems.map(p => p.problem.value).join(', ')
        this.#options.log(`github hook: ${resolved.key} stays: ${problems}`)
        return null
      }
    })
    if (!state) return { moved: [] }
    this.#options.log(`github hook: ${move.action} ${pr} moved ${resolved.key} to ${state.id}`)
    return { moved: [resolved.key], state: state.id }
  }

  /**
   * Moves the issues of the flag `flag` in each team forward to In release or Live (FR-20), as
   * Benchdog, at the time of the flag event. Gives the keys that moved.
   */
  async releaseFlag(flag: string, step: ReleaseStep, at: number): Promise<{ moved: string[] }> {
    const rows = await this.#options.db
      .selectFrom('tracker_issues')
      .select('team')
      .distinct()
      .where('workspace', '=', WORKSPACE)
      .where('flag', '=', flag)
      .orderBy('team')
      .execute()
    const moved: string[] = []
    for (const { team } of rows) {
      const keys = await this.#change(team, doc =>
        moveFlagIssues(doc, flag, step, benchdogAt(at)).map(id => doc.displayKey(id)),
      )
      moved.push(...keys)
    }
    return { moved }
  }

  /**
   * Files an issue in the team OPS (FR-19). The owners join its room with the team role that the
   * GitHub org gives them. Gives the key of a new issue, or null when an open issue of the same
   * kind and flag has it already.
   */
  async fileOps(issue: OpsIssue, at: number): Promise<string | null> {
    const { id, filed } = await this.#change(OPS_TEAM, doc =>
      fileOpsIssue(doc, issue, benchdogAt(at)),
    )
    if (!filed) return null
    const row = await this.#options.db
      .selectFrom('tracker_issues')
      .select('key')
      .where('workspace', '=', WORKSPACE)
      .where('issue', '=', id)
      .executeTakeFirst()
    return row?.key ?? null
  }

  /**
   * True when the login writes the issue texts of the team (FR-29): its effective roles (deny
   * grants applied) have `owner`, `team-admin` or `team-member`. Else false: fail closed, also
   * when GitHub does not give the roles.
   */
  async #writer(team: string, login: string): Promise<boolean> {
    try {
      return hasRole(await rolesIn(this.#options.grants, team, login), WRITER_ROLES)
    } catch (error) {
      if (!(error instanceof GitHubOrgError)) throw error
      this.#options.log(`roles: ${error.message}`)
      return false
    }
  }

  /** True when Linear backs the team (FR-27). */
  async linearBacked(team: string): Promise<boolean> {
    const row = await this.#options.db
      .selectFrom('kiln_linear_links')
      .select('team')
      .where('team', '=', team)
      .executeTakeFirst()
    return row !== undefined
  }

  /**
   * Makes the team Linear-backed (FR-27): the workflow of Linear, then a mirror of each issue.
   * Then it keeps the sealed key of Linear, and lets the owner who linked it into the room.
   */
  async linkLinear(
    team: string,
    link: {
      linearTeam: string
      name: string
      states: readonly WorkflowState[]
      issues: readonly ExternalIssue[]
      sealed: string
      by: string
    },
  ): Promise<void> {
    const at = this.#options.now()
    const row = {
      team,
      linear_team: link.linearTeam,
      token: link.sealed,
      linked_by: link.by,
      linked_at: new Date(at),
    }
    await this.#options.db
      .insertInto('kiln_linear_links')
      .values(row)
      .onConflict(conflict => conflict.column('team').doUpdateSet(row))
      .execute()
    // The link goes first: the pass of the room then gives no key of the ledger.
    await this.#change(team, doc => {
      linkLinear(doc, { key: team, name: link.name, states: link.states })
      for (const issue of link.issues) mirrorIssue(doc, issue, linearAuthor(at))
    })
    await this.#options.db
      .insertInto('kiln_team_members')
      .values({ team, login: link.by })
      .onConflict(conflict => conflict.columns(['team', 'login']).doNothing())
      .execute()
  }

  /** Writes a Linear issue into its team, as Linear. Gives its key. */
  async mirrorLinear(team: string, issue: ExternalIssue): Promise<string> {
    const at = this.#options.now()
    await this.#change(team, doc => mirrorIssue(doc, issue, linearAuthor(at)))
    return issue.key
  }

  /** Deletes an issue that Linear removed. Its history and its key stay. */
  async removeLinear(team: string, id: string): Promise<void> {
    const at = this.#options.now()
    await this.#change(team, doc => {
      if (doc.issue(id)) doc.deleteIssue(id, linearAuthor(at))
    })
  }

  /**
   * Imports issues of another tracker into a team of Kiln (FR-27): the issues, then the pass
   * gives their keys, then each old key goes into the ledger and the document as an alias. The
   * ledger refuses an old key that another issue or a team prefix has, and the document has no
   * alias for a text that is no key: `refused` names each one, and its issue stays.
   */
  async importIssues(team: string, source: ImportSource, issues: readonly ExternalIssue[]) {
    const report = await this.#change(team, doc =>
      importIssues(doc, source, issues, this.#options.now()),
    )
    const aliases: [string, string][] = []
    const refused: string[] = []
    for (const [key, id] of report.ids) {
      const added = isOldKey(key) ? await this.#ledger.addAlias(key, id) : null
      if (added?.ok) aliases.push([added.value, id])
      else refused.push(key)
    }
    await this.#change(team, doc => {
      const map = doc.doc.map('aliases')
      for (const [alias, id] of aliases) if (map.get(alias) !== id) doc.addAlias(alias, id)
    })
    return {
      created: report.created,
      changed: report.changed,
      same: report.same,
      aliases: aliases.map(([alias]) => alias),
      refused,
    }
  }

  /* The tools of an agent (FR-28, WI-25) -------------------------------------------------- */

  /** The ready issues of the team, by rank (`kiln_ready_issues`). */
  async agentReadyIssues(team: string): Promise<AgentIssue[]> {
    return this.#read(team, doc =>
      // An agent cannot take an issue of a Linear-backed team: only the server writes it.
      doc.team().backing === Backing.Linear
        ? []
        : readyIssues(doc).map(issue => agentIssue(doc, issue)),
    )
  }

  /** One issue by its key or an old key (`kiln_issue`), or null. */
  async agentIssue(team: string, key: string): Promise<AgentIssue | null> {
    return this.#read(team, doc => {
      const issue = findIssueByKey(doc, key)
      return issue ? agentIssue(doc, issue) : null
    })
  }

  /**
   * Gives a ready issue to the agent (`kiln_take_issue`), in the lock of the team, so two agents
   * do not take one issue. Throws a `ToolError` with the words for the agent.
   */
  async agentTake(team: string, key: string, agent: string): Promise<AgentIssue> {
    const author: Author = {
      actor: { kind: ActorKind.Agent, id: agent },
      at: this.#options.now(),
      origin: SERVER_ORIGIN,
    }
    return this.#change(team, doc => {
      const issue = issueFor(doc, team, key)
      const problem = takeIssue(doc, issue.id, author)
      if (problem) throw new ToolError(problem.word)
      return agentIssue(doc, doc.issue(issue.id)!)
    })
  }

  /**
   * Adds a comment of the agent to the text of an issue (`kiln_comment_issue`): a thread with one
   * comment, in the maps of `@dovetail-ts/tiptap`. The anchor is the start of the description.
   */
  async agentComment(team: string, key: string, agent: string, body: string) {
    if (Buffer.byteLength(body, 'utf8') > COMMENT_LIMIT)
      throw new ToolError('A comment of an agent has 10 KB or less.')
    const id = await this.#read(team, doc => issueFor(doc, team, key).id)
    const room = `team:${team}`
    const doc = issueTextDoc(id)
    const at = new Date(this.#options.now()).toISOString()
    const thread = `${agent}-${randomUUID()}`
    const comment = { id: `${thread}-1`, threadId: thread, body, by: agent, createdAt: at }
    const handle = await loadDoc(this.#options.docs, room, doc)
    try {
      const before = handle.encodeStateVector()
      handle
        .map(AGENT_THREADS)
        .set(thread, { id: thread, resolved: false, by: agent, createdAt: at, anchor: START })
      handle.map(AGENT_COMMENTS).set(`${thread}/${comment.id}`, comment)
      await this.#write(room, handle.encodeUpdate(before), doc)
    } finally {
      handle.destroy()
    }
    return { key, ...comment }
  }

  /** Runs `read` on the stored team document, with no lock. */
  async #read<T>(team: string, read: (doc: TeamDoc) => T): Promise<T> {
    const handle = await this.#load(`team:${team}`)
    try {
      return read(new TeamDoc(handle))
    } finally {
      handle.destroy()
    }
  }

  /**
   * Runs `change` on the team document in the lock of the team, stores and relays what it
   * wrote, then runs the pass. So two deliveries at one time write one event.
   */
  async #change<T>(team: string, change: (doc: TeamDoc) => T | Promise<T>): Promise<T> {
    const room = `team:${team}`
    const { result, changed } = await this.#options.db.transaction().execute(async trx => {
      await lockTeam(trx, team)
      const handle = await this.#load(room)
      try {
        const before = handle.encodeStateVector()
        // A delete does not change the state vector of Yjs, so watch for each update instead.
        let changed = false
        const stop = handle.onUpdate(() => void (changed = true))
        let result: T
        try {
          result = await change(new TeamDoc(handle))
        } finally {
          stop()
        }
        if (changed) await this.#write(room, handle.encodeUpdate(before))
        return { result, changed }
      } finally {
        handle.destroy()
      }
    })
    if (changed) {
      this.#schedule(room)
      await this.idle()
    }
    return result
  }

  /** Resolves when each pass that started has ended. For the tests and for a clean stop. */
  async idle(): Promise<void> {
    while (this.#running.size > 0) await Promise.all(this.#running.values())
  }

  /** Starts a pass of the room, or asks the pass that runs for one more pass after it. */
  #schedule(room: string) {
    if (this.#running.has(room)) {
      this.#again.add(room)
      return
    }
    const run = (async () => {
      try {
        do {
          this.#again.delete(room)
          try {
            await this.#pass(room)
          } catch (error) {
            // The update is stored already: a failed pass must not refuse it. The next pass
            // writes the keys and the projection again from the document.
            const message = error instanceof Error ? error.message : String(error)
            this.#options.log(`tracker pass ${room} failed: ${message}`)
          }
        } while (this.#again.has(room))
      } finally {
        // In the same turn as the last check of `#again`: a later `#schedule` starts a new pass.
        this.#running.delete(room)
      }
    })()
    this.#running.set(room, run)
  }

  /** Gives the keys, then projects the document. Two passes at one time write the same values. */
  async #pass(room: string) {
    const team = teamOf(room) as string
    await this.#giveKeys(room, team)
    await this.#runRules(room)
    await this.#project(room, team)
    this.#afterPass(team)
  }

  /** The work after the passes, for example the webhooks out. A write does not wait for it. */
  #after: Promise<void> = Promise.resolve()

  #afterPass(team: string) {
    const after = this.#options.afterPass
    if (!after) return
    this.#after = this.#after
      .then(() => after(team))
      .then(
        () => {},
        (error: unknown) =>
          this.#options.log(
            `after the pass of ${team}: ${error instanceof Error ? error.message : String(error)}`,
          ),
      )
  }

  /** Resolves when the work after each pass that ended is done. For the tests and a clean stop. */
  async afterIdle(): Promise<void> {
    await this.idle()
    await this.#after
  }

  /**
   * Runs the automation rules of the team (FR-29) as the server. A rule sets no state, so the
   * next pass finds no new change of state from it, and the map `fired` stops a second run.
   */
  async #runRules(room: string) {
    const handle = await this.#load(room)
    try {
      const before = handle.encodeStateVector()
      if (runRules(new TeamDoc(handle), this.#options.now()) > 0)
        await this.#write(room, handle.encodeUpdate(before))
    } finally {
      handle.destroy()
    }
  }

  /** Runs `change` on the team document in the lock of the team, then the pass. */
  change<T>(team: string, change: (doc: TeamDoc) => T | Promise<T>): Promise<T> {
    return this.#change(team, change)
  }

  /** Writes the role of a member into the team document (FR-29), or removes it with null. */
  async setRole(team: string, login: string, role: TeamRole | null): Promise<void> {
    await this.#change(team, doc => {
      if (doc.doc.map('roles').get(login) !== role?.value) doc.setRole(login, role)
    })
  }

  /**
   * Writes the key of the team, the key of each issue with no key or an old key, and the aliases
   * of these issues (FR-37). `assign` gives the same key again to an issue that has one, so a
   * second instance that runs the same pass writes the same values.
   */
  async #giveKeys(room: string, team: string) {
    // A Linear-backed team keeps the keys of Linear: the ledger gives it none (FR-27).
    if (await this.linearBacked(team)) return
    const prefix = await this.#prefixOf(team)
    const handle = await this.#load(room)
    try {
      const doc = new TeamDoc(handle)
      const before = handle.encodeStateVector()
      if (doc.team().key !== prefix) doc.giveTeamKey(prefix)
      const stale = doc
        .issues()
        .issues.filter(issue => issue.key === null || parseKey(issue.key)?.prefix !== prefix)
      if (stale.length > 0) await this.#assignKeys(team, doc, stale)
      const update = handle.encodeUpdate(before)
      if (!sameState(before, handle.encodeStateVector())) await this.#write(room, update)
    } finally {
      handle.destroy()
    }
  }

  /** Gives each issue its key of the ledger, and the aliases of an issue that had a key before. */
  async #assignKeys(team: string, doc: TeamDoc, stale: readonly Issue[]) {
    const result = await this.#ledger.assign(team, stale)
    if (!result.ok) throw new Error(`the ledger refused the keys: ${result.problem.value}`)
    const aliases = doc.doc.map('aliases')
    for (const { issue, key, fresh } of result.value) {
      if (doc.issue(issue)?.key !== key) doc.giveKey(issue, key)
      if (fresh) continue
      for (const alias of await this.#ledger.aliasesOf(issue))
        if (aliases.get(alias) !== issue) doc.addAlias(alias, issue)
    }
  }

  /** The prefix of the team now. The ledger gets the team at its first sync, with its room key. */
  async #prefixOf(team: string): Promise<string> {
    const row = await this.#options.db
      .selectFrom('key_teams')
      .select('prefix')
      .where('workspace', '=', WORKSPACE)
      .where('team', '=', team)
      .executeTakeFirst()
    if (row) return row.prefix
    const made = await this.#ledger.createTeam(team, team)
    if (made.ok) return made.value
    // Another instance made the team first.
    const again = await this.#options.db
      .selectFrom('key_teams')
      .select('prefix')
      .where('workspace', '=', WORKSPACE)
      .where('team', '=', team)
      .executeTakeFirst()
    if (!again) throw new Error(`the ledger refused the team: ${made.problem.value}`)
    return again.prefix
  }

  /**
   * Writes the rows of the team again from the document, in one transaction. A transaction lock
   * on the team puts two passes in order, and each pass reads the document in its lock. A
   * transaction lock is free at the commit, so it runs through a pooler in transaction mode.
   */
  async #project(room: string, team: string) {
    await this.#options.db.transaction().execute(async trx => {
      await lockTeam(trx, team)
      const handle = await this.#load(room)
      try {
        const doc = new TeamDoc(handle)
        await deleteRows(trx, team)
        const row = teamRow(team, doc, this.#options.now())
        await trx
          .insertInto('tracker_teams')
          .values(row)
          .onConflict(conflict => conflict.columns(['workspace', 'team']).doUpdateSet(row))
          .execute()
        for (const part of partsOf(doc.issues().issues))
          await trx
            .insertInto('tracker_issues')
            .values(part.map(issue => issueRow(team, issue)))
            .execute()
        for (const part of partsOf(doc.relations()))
          await trx
            .insertInto('tracker_relations')
            .values(part.map(relation => relationRow(team, relation)))
            .execute()
        for (const part of partsOf(doc.history()))
          await trx
            .insertInto('tracker_state_changes')
            .values(part.map(change => changeRow(team, change)))
            .execute()
      } finally {
        handle.destroy()
      }
    })
  }

  /** The team document of the room, from the stored updates. */
  async #load(room: string): Promise<DocHandle> {
    return loadDoc(this.#options.docs, room, TEAM_DOC)
  }

  /**
   * Stores an update of the server and relays it to each member of the room, on each server.
   * shortcut: it writes to the store and the bus itself; use `writeDoc` of the Dovetail server
   * (since 2.1.0) when the HTTP functions have a Dovetail server too.
   */
  async #write(room: string, update: Uint8Array, doc = TEAM_DOC) {
    const encoded = toBase64(update)
    await this.#options.docs.append(room, doc, encoded)
    await this.#options.bus.publish({
      type: 'doc-update',
      server: BUS_ID,
      room,
      doc,
      update: encoded,
      origin: SERVER_ORIGIN,
    })
  }
}

/** True for a key that the document takes as an alias: `ENG-12`, or an issue of GitHub. */
const isOldKey = (key: string) => parseKey(key) !== null || GITHUB_ISSUE.test(key.trim())

/** Takes the lock of the team until the transaction ends. */
const lockTeam = (trx: KilnDatabase, team: string) =>
  sql`select pg_advisory_xact_lock(hashtext(${`tracker:${WORKSPACE}:${team}`}))`.execute(trx)

/* The rows of the projection --------------------------------------------------------------- */

/**
 * Deletes the rows of the team, but the row of `tracker_teams`.
 * shortcut: writes each row of the team again at each pass; write only the changed keys when a
 * team gets near the 20,000 issues of DEC-10.
 */
async function deleteRows(trx: KilnDatabase, team: string): Promise<void> {
  for (const table of ['tracker_state_changes', 'tracker_relations', 'tracker_issues'] as const)
    await trx
      .deleteFrom(table)
      .where('workspace', '=', WORKSPACE)
      .where('team', '=', team)
      .execute()
}

function teamRow(team: string, doc: TeamDoc, now: number) {
  const settings = doc.team()
  return {
    workspace: WORKSPACE,
    team,
    key: settings.key,
    name: settings.name,
    workflow: JSON.stringify(workflowWire(settings.workflow)),
    projected_at: new Date(now),
  }
}

const issueRow = (team: string, issue: Issue) => ({
  workspace: WORKSPACE,
  team,
  issue: issue.id,
  key: issue.key,
  title: issue.title,
  state: issue.state,
  priority: issue.priority.value,
  estimate_min: issue.estimate.min ?? null,
  estimate_median: issue.estimate.median ?? null,
  estimate_max: issue.estimate.max ?? null,
  assignee: issue.assignee,
  labels: JSON.stringify(issue.labels),
  parent: issue.parent,
  project: issue.project,
  cycle: issue.cycle,
  due: issue.due,
  flag: issue.flag,
  rank: issue.rank,
  created_at: new Date(issue.createdAt),
  created_by: issue.createdBy,
})

const relationRow = (team: string, relation: Relation) => ({
  workspace: WORKSPACE,
  team,
  from_issue: relation.from,
  kind: relation.kind.value,
  to_issue: relation.to,
  by: relation.by,
  at: new Date(relation.at),
})

const changeRow = (team: string, change: StateChange) => ({
  workspace: WORKSPACE,
  team,
  issue: change.issue,
  event: change.event,
  from_state: change.from,
  to_state: change.to,
  at: new Date(change.at),
  actor_kind: change.actor.kind.value,
  actor_id: change.actor.id,
})

/** The rows of one insert. Postgres takes 65,535 parameters in one statement. */
const ROWS = 1000

/** The rows in parts that one insert can take. */
function partsOf<T>(rows: readonly T[]): T[][] {
  return Array.from({ length: Math.ceil(rows.length / ROWS) }, (_, part) =>
    rows.slice(part * ROWS, (part + 1) * ROWS),
  )
}

/** A document of the store, from its stored updates. */
export async function loadDoc(docs: DocPersistence, room: string, doc: string): Promise<DocHandle> {
  const handle = ENGINE.create()
  for (const update of await docs.load(room, doc))
    if (update !== '') handle.applyUpdate(fromBase64(update))
  return handle
}

/**
 * A key of a refusal for the log. A client chooses the key, so the log keeps only the IDs, the
 * keys of issues and short names, and puts `*` for each other part.
 */
const safeKey = (key: string) =>
  key
    .split('/')
    .map(part =>
      isId(part) || parseKey(part) !== null || /^[a-zA-Z-]{1,16}$/.test(part) ? part : '*',
    )
    .join('/')

const sameState = (a: Uint8Array, b: Uint8Array) =>
  a.length === b.length && a.every((byte, i) => byte === b[i])
