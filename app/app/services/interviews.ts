import Service, { service } from '@ember/service'
import { tracked } from '@glimmer/tracking'
import type { ChatSession } from '@foreman-ts/ember'
import { foremanAgent, type ForemanPort } from '@kiln/host'
import type { InterviewKind } from 'kiln/enums'
import type HostService from 'kiln/services/host'

/** The ID of Foreman in the chat of an interview. */
const FOREMAN = 'foreman'

/** An interview with Foreman: its repo folder, the line of the user, and the chat. */
export interface Interview {
  id: string
  folder: string
  kind: InterviewKind
  text: string
  session: ChatSession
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
    const connection = new LocalConnection({
      session: opened.id,
      agent: FOREMAN,
      user,
      agentFor: () => foremanAgent(port, opened.id, FOREMAN),
    })
    const session = ChatSession.for(this, {
      id: opened.id,
      user: { id: user, name: user },
      connection,
      agents: [{ id: FOREMAN, name: 'Foreman' }],
    })
    const interview: Interview = { ...opened, kind, text, session }
    this.list = [interview, ...this.list]
    await session.send(`${kind.command} ${text}`)
    return interview
  }
}

declare module '@ember/service' {
  interface Registry {
    interviews: InterviewsService
  }
}
