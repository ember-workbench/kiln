import Service, { service } from '@ember/service'
import { tracked } from '@glimmer/tracking'
import type { JsonValue, UndoScope } from '@dovetail-ts/crdt'
import type { TeamSource, TrackerPort } from '@kiln/host'
import type { EstimateInput } from '@kiln/tracker'
import type * as TrackerDocs from '@kiln/tracker-docs'
import type {
  Author,
  BulkEdit,
  BulkReport,
  ImportReport,
  SavedViewInput,
  IssueField,
  PlanImport,
  RelationKind,
  TeamDoc,
} from '@kiln/tracker-docs'
import { waitForPromise } from '@ember/test-waiters'
import { defineValue, readValue, text } from '@kiln/github'
import { Flag, SyncState } from 'kiln/enums'
import type ClockService from 'kiln/services/clock'
import type FlagsService from 'kiln/services/flags'
import type HostService from 'kiln/services/host'

/** The schema of the team document. It loads with the issues, so the start of Kiln does not. */
type Docs = typeof TrackerDocs

/**
 * The fields of an issue that Kiln sends to Linear for a Linear-backed team (FR-27). Not the
 * estimate: Linear keeps points, and Kiln estimates in days (time-estimates plan, D3).
 */
const LINEAR_FIELDS: readonly string[] = ['title', 'state', 'priority']

/** The answer of the server to a refused edit. */
const ServerErrorValue = defineValue<{ error: string }>('server-error', { error: text() })

/**
 * The team document of the user (Kiln Tracker WI-13): the issues, the writes of the person with
 * undo for that person only (FR-31), the edits that wait to sync (FR-12) and who else has an
 * issue open. Each change of the document, here or from a peer, renders the page again.
 */
export default class TrackerService extends Service {
  @service declare clock: ClockService
  @service declare flags: FlagsService
  @service declare host: HostService

  /** A change of the document or of the sync: each read of the page renders again. */
  @tracked revision = 0
  @tracked source: TeamSource | null = null
  /** The issue of the panel. */
  @tracked selected: string | null = null
  /** True after the user closes the panel: the issues page then opens no issue by itself. */
  @tracked closed = false
  /** The words of each edit that waits to sync, for example "the estimate of HAR-62". */
  @tracked waiting: readonly string[] = []
  /** True when the last open of the team failed, for example when GET /teams failed. */
  @tracked unreachable = false
  /** Why the document refused the last write, or null. */
  @tracked error: string | null = null

  @tracked team: TeamDoc | null = null
  #docs: Docs | null = null
  #undo: UndoScope | null = null
  /** The origin of the writes of this person: the undo scope tracks only it (FR-31). */
  readonly #origin = Symbol('kiln:person')
  #stops: (() => void)[] = []

  /** The open of the team room that runs now, or null. The issues show skeleton rows meanwhile. */
  @tracked opening: Promise<void> | null = null

  /**
   * Opens the team of the user from the tracker port. A failed open is not "no team": the page
   * says that the server does not answer. A second call while the room opens waits for that open.
   */
  open(port: TrackerPort): Promise<void> {
    if (this.opening !== null && this.#openingPort === port) return this.opening
    const opening = this.#open(port).finally(() => {
      if (this.opening === opening) {
        this.opening = null
        this.#openingPort = null
      }
    })
    this.opening = opening
    this.#openingPort = port
    return opening
  }

  /** The port of the open that runs now: an open of another port (another user) starts anew. */
  #openingPort: TrackerPort | null = null

  async #open(port: TrackerPort): Promise<void> {
    const team = await port.openTeam().then(
      team => {
        this.unreachable = false
        return team
      },
      () => {
        this.unreachable = true
        return null
      },
    )
    if (team && team !== this.source) await this.use(team)
  }

  /** Reads the document of this source, and stops the one before. */
  async use(source: TeamSource): Promise<void> {
    const docs = (this.#docs ??= await import('@kiln/tracker-docs'))
    this.#stop()
    this.source = source
    this.team = new docs.TeamDoc(source.handle)
    this.#undo = source.handle.undoScope?.(this.#origin) ?? null
    const bump = () => this.revision++
    this.#stops = [
      ...docs.MAPS.map(map => source.handle.map(map).onChange(bump)),
      source.handle.awareness.onChange(bump),
      source.onChange(() => {
        if (source.synced) this.waiting = []
        bump()
      }),
    ]
    source.handle.awareness.setLocalStateField('user', source.login)
    this.selected = null
    this.waiting = []
    this.error = null
    this.revision++
  }

  get sync(): SyncState {
    void this.revision
    const source = this.source
    if (!source || source.synced) return SyncState.Synced
    return source.online ? SyncState.Syncing : SyncState.Offline
  }

  /** True when Linear backs the team: only the server writes its document (FR-27). */
  get linearBacked(): boolean {
    void this.revision
    return this.team?.team().backing.value === 'linear'
  }

  /**
   * The count of the issues that the issues page lists (the open ones, and the ones that closed
   * in the last days), for the Tracker group of the sidebar. Null before the team opens.
   */
  get listedCount(): number | null {
    void this.revision
    const team = this.team
    return team && this.#docs ? this.#docs.listedIssues(team, this.clock.clock.now()).length : null
  }

  author(): Author {
    return {
      actor: { kind: this.#docs!.ActorKind.Person, id: this.source?.login ?? '' },
      at: this.clock.clock.now(),
      origin: this.#origin,
    }
  }

  select = (id: string | null): void => {
    this.selected = id
    this.closed = id === null
    this.error = null
    this.source?.handle.awareness.setLocalStateField('issue', id)
  }

  /** The logins of the other peers that have the issue `id` open now. */
  peersOn = (id: string): string[] => {
    void this.revision
    const awareness = this.source?.handle.awareness
    if (!awareness) return []
    return [...awareness.getStates()]
      .filter(([client, state]) => client !== awareness.clientId && state['issue'] === id)
      .map(([, state]) => (typeof state['user'] === 'string' ? state['user'] : ''))
      .filter(Boolean)
  }

  /** Sets one field of an issue. False, with `error`, when the document refuses it. */
  setField = (
    id: string,
    field: Exclude<IssueField, 'key'>,
    value: JsonValue,
    words: string,
  ): boolean =>
    this.#toLinear(id, field, value) ??
    this.#write(words, team => team.set(id, field, value, this.author()))

  setEstimate = (id: string, estimate: EstimateInput, words: string): boolean =>
    this.setField(
      id,
      'time',
      { min: estimate.min ?? null, median: estimate.median ?? null, max: estimate.max ?? null },
      words,
    )

  /** Adds a relation, for example a blocker from the story stick (FR-16). */
  relate = (from: string, kind: RelationKind, to: string, words: string): boolean =>
    this.#write(words, team => team.relate(from, kind, to, this.author()))

  move = (id: string, state: string, words: string): boolean =>
    this.#toLinear(id, 'state', state) ??
    this.#write(words, team => team.move(id, state, this.author()))

  /**
   * Moves an issue to a state and to a place of the board, with one undo step. A drop in another
   * swimlane also sets its field (FR-21). A drop in the same state writes no change of state.
   */
  moveTo = (
    id: string,
    state: string,
    rank: string,
    words: string,
    swimlane?: { field: 'assignee' | 'priority' | 'project' | 'cycle'; value: string | null },
  ): boolean =>
    (swimlane || this.team?.issue(id)?.state === state
      ? null
      : this.#toLinear(id, 'state', state)) ??
    this.#write(words, team => {
      const author = this.author()
      // The move first: a refused move writes nothing, so the rank stays too.
      if (team.issue(id)?.state !== state) team.move(id, state, author)
      if (swimlane) team.set(id, swimlane.field, swimlane.value, author)
      team.set(id, 'rank', rank, author)
    })

  /** Sets one field of many issues: the sheet (FR-21). Null when no team is open. */
  bulkSet = (ids: readonly string[], edit: BulkEdit, words: string): BulkReport | null => {
    if (!this.team || !this.#docs) return null
    const report = this.#docs.bulkSet(this.team, ids, edit, this.author())
    if (report.changed.length > 0) this.#wrote(words)
    return report
  }

  /** Saves a view of this person or of the team (FR-21). Its ID, or null when refused. */
  saveView = (view: SavedViewInput): string | null => {
    let id: string | null = null
    const done = this.#write(`the view ${view.name}`, team => {
      id = team.saveView(view, this.author())
    })
    return done ? id : null
  }

  deleteView = (id: string, name: string): boolean =>
    this.#write(`the delete of the view ${name}`, team => team.deleteView(id, this.author()))

  /**
   * Imports the work items of a plan into the team (FR-14). Null, with `error`, when the
   * document refuses a write.
   */
  importPlan = async (plan: PlanImport): Promise<ImportReport | null> => {
    const docs = this.#docs
    if (!this.team || !docs) return null
    try {
      const report = await docs.importPlan(this.team, plan, this.author())
      this.#wrote(`the import of ${plan.title}`)
      return report
    } catch (error) {
      if (!(error instanceof docs.DocRefused)) throw error
      this.error = error.problems[0]?.problem.word ?? error.message
      return null
    }
  }

  /** Deletes the issues of an import that did not move (FR-14). */
  deleteImport = (plan: string, words: string): { deleted: string[]; kept: string[] } | null => {
    let result: { deleted: string[]; kept: string[] } | null = null
    const done = this.#write(words, team => {
      result = this.#docs!.deleteImport(team, plan, this.author())
    })
    return done ? result : null
  }

  /**
   * Any other write of the person through the writers of `TeamDoc` (Tracker WI-22): projects,
   * cycles, triage, subscriptions, attachments and the inbox. False, with `error`, when refused.
   */
  change = (words: string, write: (team: TeamDoc, author: Author) => unknown): boolean =>
    this.#write(words, team => void write(team, this.author()))

  /** True when this person has a change to take back. Each change bumps `revision`. */
  get canUndo(): boolean {
    void this.revision
    return this.#undo?.canUndo ?? false
  }

  /** Takes back the last change of this person only (FR-31). */
  undo = (): boolean => this.#undo?.undo() ?? false

  redo = (): boolean => this.#undo?.redo() ?? false

  /**
   * Sends an edit of a Linear-backed team to Linear through the server (FR-27): Linear first,
   * then the server writes the answer of Linear into the team document. Null when the edit is
   * not for Linear: then the local copy refuses it with the words of the backing.
   */
  #toLinear(id: string, field: string, value: JsonValue): boolean | null {
    const server = this.host.host?.kilnServer
    const key = this.team?.team().key
    if (!this.linearBacked || !LINEAR_FIELDS.includes(field) || !this.flags.on(Flag.Linear))
      return null
    if (!server || !key || !this.source?.online) {
      this.error = this.#docs!.DocProblem.LinearBacked.word
      return false
    }
    this.error = null
    const sent = server.request('POST', `/teams/${key}/linear/issues/${id}`, { field, value }).then(
      answer => {
        if (answer.status === 200) return
        try {
          this.error = readValue(ServerErrorValue, answer.body).value.error
        } catch {
          this.error = `The server refused the edit (HTTP ${answer.status}).`
        }
      },
      () => {
        this.error = 'The server does not answer. Try the edit again.'
      },
    )
    void waitForPromise(sent)
    return true
  }

  #write(words: string, write: (team: TeamDoc) => void): boolean {
    if (!this.team) return false
    try {
      write(this.team)
    } catch (error) {
      if (!(error instanceof this.#docs!.DocRefused)) throw error
      this.error = error.problems[0]?.problem.word ?? error.message
      return false
    }
    this.#wrote(words)
    return true
  }

  #wrote(words: string): void {
    this.error = null
    if (this.source && !this.source.synced) this.waiting = [...this.waiting, words]
  }

  #stop(): void {
    for (const stop of this.#stops.splice(0)) stop()
    this.#undo?.destroy()
    this.#undo = null
  }

  override willDestroy(): void {
    this.#stop()
    // The connection has the name of the person: it ends with Kiln.
    this.source?.destroy()
    super.willDestroy()
  }
}
