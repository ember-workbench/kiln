import Service, { service } from '@ember/service'
import { tracked } from '@glimmer/tracking'
import type { ChatSession } from '@foreman-ts/ember'
import type { Agent, AgentEvent } from '@foreman-ts/core'
import { foremanAgent, type ForemanPort } from '@kiln/host'
import { InterviewKind } from 'kiln/enums'
import type HostService from 'kiln/services/host'
import type PreferencesService from 'kiln/services/preferences'

/** The ID of Foreman in the chat of an interview. */
const FOREMAN = 'foreman'
/** The key of the kept features in the storage of the preferences. */
const KEPT = 'kiln.features'
/** Kiln keeps this many features, the newest first. */
const KEPT_LIMIT = 20

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

/** A page that Foreman asks to write: its path in the repo, and its HTML. */
export class FeatureDocument {
  @tracked html: string
  /** True after the user approved the write, and Foreman wrote the page. */
  @tracked approved = false
  /** The HTML of the last approved write, which is in the repo, or null. */
  written: string | null = null

  constructor(
    readonly kind: InterviewKind,
    readonly path: string,
    html: string,
  ) {
    this.html = html
  }

  /** Shows the write that waits for the user, else the page of the repo. */
  show(waiting: string | null): void {
    this.html = waiting ?? this.written ?? this.html
    this.approved = waiting === null && this.written !== null
  }
}

/** One interview of a feature: the chat of its idea, of its PRD or of one decision. */
export interface FeatureSession {
  id: string
  kind: InterviewKind
  chat: ChatSession
}

/**
 * A feature (design A of the plan "Kiln, pared down"): one line of the user in one repo folder,
 * with the interviews and the documents of its idea, its PRD and its ADRs.
 */
export class Feature {
  @tracked sessions: readonly FeatureSession[] = []
  @tracked documents: readonly FeatureDocument[] = []
  /** The step that the page shows: the interview of a kind, or null for the Stack step. */
  @tracked step: InterviewKind | null = null
  /** The kind of the last interview of an earlier run of Kiln: a kept feature has no session. */
  kept: InterviewKind = InterviewKind.Idea
  /** Each write that waits for its result, by tool call. */
  readonly #writes = new Map<string, { document: FeatureDocument; html: string }>()

  constructor(
    readonly id: string,
    readonly folder: string,
    readonly text: string,
  ) {}

  /** The last page that Foreman asked to write. */
  get draft(): FeatureDocument | null {
    return this.documents.at(-1) ?? null
  }

  documentsOf(kind: InterviewKind): FeatureDocument[] {
    return this.documents.filter(document => document.kind === kind)
  }

  /** The last interview of a kind. The ADRs come from the PRD interview, when no interview is for one decision. */
  sessionOf(kind: InterviewKind): FeatureSession | null {
    const of = (wanted: InterviewKind) =>
      this.sessions.findLast(session => session.kind === wanted) ?? null
    return of(kind) ?? (kind === InterviewKind.Adr ? of(InterviewKind.Prd) : null)
  }

  /** The kind of the interview that started last. */
  get current(): InterviewKind {
    return this.sessions.at(-1)?.kind ?? this.kept
  }

  /** True when the kind has documents, and the user approved each one. */
  done(kind: InterviewKind): boolean {
    const documents = this.documentsOf(kind)
    return documents.length > 0 && documents.every(document => document.approved)
  }

  /** True when the documents of the last interview are approved, and no interview comes after it. */
  get ready(): boolean {
    return (
      this.current !== InterviewKind.Idea &&
      this.done(this.current) &&
      this.documents.every(document => document.approved)
    )
  }

  /** The stage of the feature: the kind of its last interview, or Ready. */
  get stage(): string {
    return this.ready ? 'Ready' : this.current.label
  }

  /** The PRD interview comes after an approved idea, when the feature is still at its idea. */
  get next(): InterviewKind | null {
    return this.current === InterviewKind.Idea && this.done(InterviewKind.Idea)
      ? InterviewKind.Prd
      : null
  }

  /** The feature as the storage keeps it: only the approved documents are in the repo. */
  toJSON(): unknown {
    return {
      folder: this.folder,
      text: this.text,
      kind: this.current.value,
      documents: this.documents
        .filter(document => document.written !== null)
        .map(({ path, written }) => ({ path, html: written })),
    }
  }

  /** A feature from the storage, or null when the value is not a feature. */
  static from(id: string, value: unknown): Feature | null {
    if (!isRecord(value) || typeof value.folder !== 'string' || typeof value.text !== 'string')
      return null
    const feature = new Feature(id, value.folder, value.text)
    feature.kept = InterviewKind.valueFor(String(value.kind)) ?? InterviewKind.Idea
    const documents = Array.isArray(value.documents) ? value.documents : []
    feature.documents = documents.flatMap(document => {
      if (!isRecord(document)) return []
      const { path, html } = document
      if (typeof path !== 'string' || typeof html !== 'string') return []
      const kept = new FeatureDocument(InterviewKind.ofPath(path), path, html)
      kept.written = html
      kept.show(null)
      return [kept]
    })
    return feature
  }

  /**
   * Reads the events of a turn. A tool call that writes an HTML file gives a document: Claude Code
   * sends the path as `file_path` and the page as `content`. The result of the call approves the
   * document. After a denial, the page of the repo shows again, or the document goes.
   */
  see(event: AgentEvent): void {
    if (event.type === 'tool-call') this.#write(event.toolCall, event.arguments)
    if (event.type === 'tool-result') this.#result(event.toolCall, event.outcome.ok)
  }

  #write(toolCall: string, { file_path: path, content: html }: Record<string, unknown>): void {
    if (typeof path !== 'string' || typeof html !== 'string' || !/\.html?$/i.test(path)) return
    let document = this.documents.find(known => known.path === path)
    if (document === undefined) {
      document = new FeatureDocument(InterviewKind.ofPath(path), path, html)
      this.documents = [...this.documents, document]
    }
    document.show(html)
    this.#writes.set(toolCall, { document, html })
  }

  /**
   * The agent can send a second write of a page before the user answers the first one, so a later
   * write still waits. An earlier one can be of a turn that the user stopped: it gets no result.
   */
  #result(toolCall: string, ok: boolean): void {
    const write = this.#writes.get(toolCall)
    if (write === undefined) return
    const { document, html } = write
    const calls = [...this.#writes.keys()]
    const later = calls.slice(calls.indexOf(toolCall) + 1).map(call => this.#writes.get(call)!)
    this.#writes.delete(toolCall)
    if (ok) document.written = html
    const waiting = later.findLast(other => other.document === document)?.html ?? null
    document.show(waiting)
    const others = this.documents.filter(known => known !== document)
    if (waiting === null && document.written === null) this.documents = others
    else if (others.length === this.documents.length) this.documents = [...others, document]
  }
}

/** The agent, with a reader of each event that it gives. */
function watched(agent: Agent, see: (event: AgentEvent) => void): Agent {
  return {
    name: agent.name,
    async *run(input, options) {
      for await (const event of agent.run(input, options)) {
        see(event)
        yield event
      }
    },
  }
}

/**
 * The interviews with Foreman (plan "Kiln, pared down", K-5 and design A). The agent of an
 * interview runs in the main process of the desktop, behind the port `foreman` of the host. The
 * chat is the `LocalConnection` of Foreman, so the page keeps the turns.
 * Kiln keeps each feature and its approved documents for the next start. The chat of an interview
 * does not come back: its agent stopped with Kiln.
 * shortcut: `localStorage` keeps the features, with the HTML of each document. Its limit is about
 * 5 MB, so a full storage keeps nothing new. Read the pages from the repo folder when that occurs.
 */
export default class InterviewsService extends Service {
  @service declare host: HostService
  @service declare preferences: PreferencesService

  /** The features that Kiln holds, the newest first. */
  @tracked list: readonly Feature[] = []

  /** The Foreman port of the host, or null: the PWA and the demo have none. */
  get port(): ForemanPort | null {
    return this.host.ready ? (this.host.host?.foreman ?? null) : null
  }

  constructor(...args: ConstructorParameters<typeof Service>) {
    super(...args)
    this.restore()
  }

  /**
   * Reads the features from the storage, as a start of Kiln does. A kept feature gets a new ID,
   * because the main process starts its interview IDs again with each run.
   */
  restore(): readonly Feature[] {
    let kept: unknown = []
    try {
      kept = JSON.parse(this.preferences.read(KEPT) ?? '[]')
    } catch {
      // A value that is not JSON is no feature.
    }
    this.list = (Array.isArray(kept) ? kept : []).flatMap((value, index) => {
      const feature = Feature.from(`kept-${index + 1}`, value)
      return feature === null ? [] : [feature]
    })
    return this.list
  }

  #keep(): void {
    this.preferences.write(KEPT, JSON.stringify(this.list.slice(0, KEPT_LIMIT)))
  }

  find(id: string): Feature | null {
    return this.list.find(feature => feature.id === id) ?? null
  }

  /**
   * Starts a feature: the user picks the repo folder, then Foreman gets the skill of the kind
   * and the line. Null when the host has no Foreman, or the user picks no folder.
   */
  async start(kind: InterviewKind, text: string): Promise<Feature | null> {
    const port = this.port
    const opened = await port?.open()
    if (!port || !opened) return null
    const feature = new Feature(opened.id, opened.folder, text)
    this.list = [feature, ...this.list]
    await this.#interview(port, feature, opened.id, kind, text)
    return feature
  }

  /**
   * Starts the next interview of a feature, in its repo folder: the PRD, from the idea page. The
   * main process does not know the folder of a kept feature, so the user picks the folder again.
   */
  async continue(feature: Feature): Promise<void> {
    const port = this.port
    const kind = feature.next
    const idea = feature.documentsOf(InterviewKind.Idea)[0]
    if (!port || kind === null || idea === undefined) return
    const opened = await port.open(feature.sessions[0]?.id)
    if (opened) await this.#interview(port, feature, opened.id, kind, idea.path)
  }

  async #interview(
    port: ForemanPort,
    feature: Feature,
    id: string,
    kind: InterviewKind,
    line: string,
  ): Promise<void> {
    // The chat of Foreman loads with the first interview, so the start of Kiln does not load it.
    const { ChatSession, LocalConnection } = await import('@foreman-ts/ember')
    const user = this.host.account ?? 'you'
    const connection = new LocalConnection({
      session: id,
      agent: FOREMAN,
      user,
      agentFor: () =>
        watched(foremanAgent(port, id, FOREMAN), event => {
          feature.see(event)
          // The result of a write changes the documents that Kiln keeps.
          if (event.type === 'tool-result') this.#keep()
        }),
    })
    const chat = ChatSession.for(this, {
      id,
      user: { id: user, name: user },
      connection,
      agents: [{ id: FOREMAN, name: 'Foreman' }],
    })
    feature.sessions = [...feature.sessions, { id, kind, chat }]
    feature.step = kind
    this.#keep()
    await chat.send(`${kind.command} ${line}`)
  }
}

declare module '@ember/service' {
  interface Registry {
    interviews: InterviewsService
  }
}
