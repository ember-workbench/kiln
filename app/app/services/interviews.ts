import Service, { service } from '@ember/service'
import { tracked } from '@glimmer/tracking'
import type { ChatSession } from '@foreman-ts/ember'
import type { Agent, AgentEvent } from '@foreman-ts/core'
import { foremanAgent, type ForemanPort } from '@kiln/host'
import type { InterviewKind } from 'kiln/enums'
import type HostService from 'kiln/services/host'

/** The ID of Foreman in the chat of an interview. */
const FOREMAN = 'foreman'

/** The page that Foreman asks to write: its path in the repo, and its HTML. */
export interface Draft {
  path: string
  html: string
}

/** An interview with Foreman: its repo folder, the line of the user, the chat and the draft. */
export class Interview {
  /** The last page that Foreman asked to write (K-6). The inspector shows it. */
  @tracked draft: Draft | null = null
  declare session: ChatSession

  constructor(
    readonly id: string,
    readonly folder: string,
    readonly kind: InterviewKind,
    readonly text: string,
  ) {}

  /**
   * Reads the events of a turn. A tool call that writes an HTML file gives the draft: Claude Code
   * sends the path as `file_path` and the page as `content`.
   */
  see(event: AgentEvent): void {
    if (event.type !== 'tool-call') return
    const { file_path: path, content: html } = event.arguments
    if (typeof path === 'string' && typeof html === 'string' && /\.html?$/i.test(path))
      this.draft = { path, html }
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
 * The interviews with Foreman (plan "Kiln, pared down", K-5). The agent of an interview runs in
 * the main process of the desktop, behind the port `foreman` of the host. The chat is the
 * `LocalConnection` of Foreman, so the page keeps the turns.
 * shortcut: the interviews stay in memory and a reload loses them, keep them on disk when users
 * want an interview of an earlier day.
 */
export default class InterviewsService extends Service {
  @service declare host: HostService

  /** The interviews of this run of Kiln, the newest first. */
  @tracked list: readonly Interview[] = []

  /** The Foreman port of the host, or null: the PWA and the demo have none. */
  get port(): ForemanPort | null {
    return this.host.ready ? (this.host.host?.foreman ?? null) : null
  }

  find(id: string): Interview | null {
    return this.list.find(interview => interview.id === id) ?? null
  }

  /**
   * Starts an interview: the user picks the repo folder, then Foreman gets the skill of the kind
   * and the line. Null when the host has no Foreman, or the user picks no folder.
   */
  async start(kind: InterviewKind, text: string): Promise<Interview | null> {
    const port = this.port
    const opened = await port?.open()
    if (!port || !opened) return null
    // The chat of Foreman loads with the first interview, so the start of Kiln does not load it.
    const { ChatSession, LocalConnection } = await import('@foreman-ts/ember')
    const user = this.host.account ?? 'you'
    const interview = new Interview(opened.id, opened.folder, kind, text)
    const connection = new LocalConnection({
      session: opened.id,
      agent: FOREMAN,
      user,
      agentFor: () =>
        watched(foremanAgent(port, opened.id, FOREMAN), event => interview.see(event)),
    })
    interview.session = ChatSession.for(this, {
      id: opened.id,
      user: { id: user, name: user },
      connection,
      agents: [{ id: FOREMAN, name: 'Foreman' }],
    })
    this.list = [interview, ...this.list]
    await interview.session.send(`${kind.command} ${text}`)
    return interview
  }
}

declare module '@ember/service' {
  interface Registry {
    interviews: InterviewsService
  }
}
