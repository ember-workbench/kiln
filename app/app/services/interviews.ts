import Service, { service } from '@ember/service'
import { tracked } from '@glimmer/tracking'
import type { ChatSession } from '@foreman-ts/ember'
import type { Agent, AgentEvent } from '@foreman-ts/core'
import { foremanAgent, type ForemanPort } from '@kiln/host'
import { InterviewKind } from 'kiln/enums'
import type HostService from 'kiln/services/host'

/** The ID of Foreman in the chat of an interview. */
const FOREMAN = 'foreman'

/** A page that Foreman asks to write: its path in the repo, and its HTML. */
export class FeatureDocument {
  @tracked html: string
  /** True after the user approved the write, and Foreman wrote the page. */
  @tracked approved = false

  constructor(
    readonly kind: InterviewKind,
    readonly path: string,
    html: string,
  ) {
    this.html = html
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
  /** The document of each write that waits for its result, by tool call. */
  readonly #writes = new Map<string, FeatureDocument>()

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
    return this.sessions.at(-1)?.kind ?? InterviewKind.Idea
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

  /** The PRD interview comes after an approved idea. */
  get next(): InterviewKind | null {
    return this.done(InterviewKind.Idea) && this.sessionOf(InterviewKind.Prd) === null
      ? InterviewKind.Prd
      : null
  }

  /**
   * Reads the events of a turn. A tool call that writes an HTML file gives a document: Claude Code
   * sends the path as `file_path` and the page as `content`. The result of the call approves the
   * document, or removes it after a denial.
   */
  see(event: AgentEvent): void {
    if (event.type === 'tool-call') {
      const { file_path: path, content: html } = event.arguments
      if (typeof path !== 'string' || typeof html !== 'string' || !/\.html?$/i.test(path)) return
      let document = this.documents.find(known => known.path === path)
      if (document === undefined) {
        document = new FeatureDocument(InterviewKind.ofPath(path), path, html)
        this.documents = [...this.documents, document]
      }
      document.html = html
      document.approved = false
      this.#writes.set(event.toolCall, document)
    }
    if (event.type === 'tool-result') {
      const document = this.#writes.get(event.toolCall)
      this.#writes.delete(event.toolCall)
      if (document === undefined) return
      if (event.outcome.ok) document.approved = true
      else this.documents = this.documents.filter(known => known !== document)
    }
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
 * shortcut: the features stay in memory and a reload loses them, keep them on disk when users
 * want a feature of an earlier day.
 */
export default class InterviewsService extends Service {
  @service declare host: HostService

  /** The features of this run of Kiln, the newest first. */
  @tracked list: readonly Feature[] = []

  /** The Foreman port of the host, or null: the PWA and the demo have none. */
  get port(): ForemanPort | null {
    return this.host.ready ? (this.host.host?.foreman ?? null) : null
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

  /** Starts the next interview of a feature, in its repo folder: the PRD, from the idea page. */
  async continue(feature: Feature): Promise<void> {
    const port = this.port
    const kind = feature.next
    const idea = feature.documentsOf(InterviewKind.Idea)[0]
    if (!port || kind === null || idea === undefined) return
    const opened = await port.open(feature.id)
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
      agentFor: () => watched(foremanAgent(port, id, FOREMAN), event => feature.see(event)),
    })
    const chat = ChatSession.for(this, {
      id,
      user: { id: user, name: user },
      connection,
      agents: [{ id: FOREMAN, name: 'Foreman' }],
    })
    feature.sessions = [...feature.sessions, { id, kind, chat }]
    feature.step = kind
    await chat.send(`${kind.command} ${line}`)
  }
}

declare module '@ember/service' {
  interface Registry {
    interviews: InterviewsService
  }
}
