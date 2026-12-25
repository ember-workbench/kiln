// Foreman on the desktop (plan "Kiln, pared down", K-4). The agent of an interview runs in the
// main process, because the page has no Node.js and connects to nothing (NFR-1). The page sends
// each turn through the Foreman port, and reads the events of the turn with a long poll: the IPC
// of the desktop has only a request and a reply. `foremanSessions` is the side of the main
// process, and `foremanAgent` is the side of the page.
import type {
  Agent,
  AgentEvent,
  ApprovalAnswer,
  ApprovalRequest,
  Approver,
  TurnInput,
} from '@foreman-ts/core'

/** An interview that the main process holds: its ID, and the repo folder of its agent. */
export interface Interview {
  id: string
  folder: string
}

/** The events of a turn that came since the last read. */
export interface ForemanEvents {
  events: AgentEvent[]
  /** True after the last event of the turn. */
  done: boolean
  /** The message of the error that stopped the turn, if any. */
  error?: string
}

/** The interviews with Foreman. Only the desktop host has it. */
export interface ForemanPort {
  /**
   * Starts an interview in a repo folder. The user picks the folder in a dialog of the system, so
   * the page never sends a path. Null when the user picks no folder. With `like`, the interview
   * starts in the folder of that interview, with no dialog: a feature has an interview for its
   * idea, and one for its PRD.
   */
  open(like?: string): Promise<Interview | null>
  /** Starts a turn of the agent. The events come with `next`. */
  start(id: string, input: TurnInput): Promise<void>
  /** The next events of the turn. It waits until one event comes, or the turn ends. */
  next(id: string): Promise<ForemanEvents>
  /** The answer of the person to the approval of a tool call. */
  answer(id: string, toolCall: string, approved: boolean): Promise<void>
  /** Stops the turn that runs. */
  stop(id: string): Promise<void>
}

export interface ForemanDeps {
  /** Makes the agent of an interview in a folder. The main process fixes its command. */
  agentFor: (folder: string) => Agent
  /** The folder dialog of the system: the folder, or null. */
  pickFolder: () => Promise<string | null>
}

interface Turn {
  events: AgentEvent[]
  done: boolean
  error?: string
  wake: (() => void) | null
  stop: AbortController
  /** The approvals that wait for the person, by tool call. */
  approvals: Map<string, (answer: ApprovalAnswer) => void>
}

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error))

/** Wakes the read that waits for the next event of the turn, if one waits. */
function wake(turn: Turn): void {
  turn.wake?.()
  turn.wake = null
}

/** Runs a turn of the agent, and keeps its events until the next read. */
async function run(agent: Agent, turn: Turn, input: TurnInput): Promise<void> {
  const approve = (request: ApprovalRequest) =>
    new Promise<ApprovalAnswer>(resolve => turn.approvals.set(request.toolCall, resolve))
  try {
    for await (const event of agent.run(input, { signal: turn.stop.signal, approve })) {
      turn.events.push(event)
      wake(turn)
    }
  } catch (error) {
    turn.error = messageOf(error)
  }
  turn.done = true
  wake(turn)
}

/** The interviews of the main process. `closeAll` stops the process of each agent. */
export function foremanSessions(deps: ForemanDeps): ForemanPort & { closeAll(): void } {
  const sessions = new Map<string, { agent: Agent; folder: string; turn: Turn | null }>()
  let count = 0

  const sessionOf = (id: string) => {
    const session = sessions.get(id)
    if (session === undefined) throw new Error(`Kiln has no interview ${id}`)
    return session
  }

  return {
    async open(like) {
      const folder = like === undefined ? await deps.pickFolder() : sessionOf(like).folder
      if (folder === null) return null
      const id = `interview-${++count}`
      sessions.set(id, { agent: deps.agentFor(folder), folder, turn: null })
      return { id, folder }
    },
    async start(id, input) {
      const session = sessionOf(id)
      if (session.turn !== null && !session.turn.done) throw new Error('The agent holds the turn.')
      const turn: Turn = {
        events: [],
        done: false,
        wake: null,
        stop: new AbortController(),
        approvals: new Map(),
      }
      session.turn = turn
      void run(session.agent, turn, input)
    },
    async next(id) {
      const { turn } = sessionOf(id)
      if (turn === null) throw new Error('This interview has no turn.')
      if (turn.events.length === 0 && !turn.done)
        await new Promise<void>(resolve => (turn.wake = resolve))
      const answer: ForemanEvents = { events: turn.events.splice(0), done: turn.done }
      if (turn.done && turn.error !== undefined) answer.error = turn.error
      return answer
    },
    async answer(id, toolCall, approved) {
      const approvals = sessionOf(id).turn?.approvals
      const resolve = approvals?.get(toolCall)
      approvals?.delete(toolCall)
      resolve?.(approved ? { approved: true } : { approved: false, reason: 'denied' })
    },
    async stop(id) {
      sessionOf(id).turn?.stop.abort()
    },
    closeAll() {
      for (const { agent, turn } of sessions.values()) {
        turn?.stop.abort()
        void agent.close?.()
      }
      sessions.clear()
    },
  }
}

/**
 * The agent of an interview, for the `LocalConnection` of Foreman in the page. Each turn runs in
 * the main process. An approval goes to the `approve` function of the run; with none, the answer
 * is a denial.
 * shortcut: a form step of an agent gets no answer, add it when an agent of Kiln asks for a form.
 */
export function foremanAgent(port: ForemanPort, id: string, name = 'claude'): Agent {
  /** Sends the answer of the person, when it comes, to the turn. */
  const decide = (request: ApprovalRequest, signal: AbortSignal, approve?: Approver) => {
    const answer = approve?.(request, signal) ?? { approved: false }
    void Promise.resolve(answer).then(
      ({ approved }) => port.answer(id, request.toolCall, approved),
      () => port.answer(id, request.toolCall, false),
    )
  }
  return {
    name,
    async *run(input, options = {}) {
      const signal = options.signal ?? new AbortController().signal
      const stop = () => void port.stop(id)
      await port.start(id, input)
      signal.addEventListener('abort', stop, { once: true })
      if (signal.aborted) stop()
      try {
        for (;;) {
          const { events, done, error } = await port.next(id)
          for (const event of events) {
            if (event.type === 'approval') decide(event.request, signal, options.approve)
            yield event
          }
          if (error !== undefined) throw new Error(error)
          if (done) return
        }
      } finally {
        signal.removeEventListener('abort', stop)
      }
    },
  }
}
