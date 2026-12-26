import { describe, expect, it } from 'vitest'
import { runAgentTurn, type Agent, type AgentEvent, type RunOptions } from '@foreman-ts/core'
import {
  DesktopHost,
  FakeHost,
  fakeMainProcess,
  foremanAgent,
  foremanSessions,
  type ForemanPort,
} from '@kiln/host'

const FOLDER = '/repos/ember-lattice'
const INPUT = {
  turnId: 't1',
  history: [{ role: 'user' as const, content: [{ type: 'text' as const, text: 'An idea' }] }],
}

/** An agent that writes one page, and asks for the approval of the write. */
const writer: Agent = {
  name: 'claude',
  run: (input, options = {}) =>
    runAgentTurn(input, options, {}, async function* (turn) {
      yield* turn.text('I write the page.')
      yield* turn.toolCall(
        'w1',
        'Write',
        { file_path: 'docs/idea.html', content: '<h1>Idea</h1>' },
        { defer: true },
      )
      const approved = yield* turn.approveCall('w1')
      yield* turn.text(approved ? ' The page is there.' : ' I did not write.')
    }),
}

/** An agent that waits until the turn stops. */
const waiter: Agent = {
  name: 'claude',
  run: (input, options = {}) =>
    runAgentTurn(input, options, {}, async function* () {
      yield* []
      await new Promise(() => {})
    }),
}

function setup(agent: Agent, folder: string | null = FOLDER) {
  const folders: string[] = []
  const sessions = foremanSessions({
    agentFor: at => {
      folders.push(at)
      return agent
    },
    pickFolder: async () => folder,
  })
  return { sessions, folders }
}

async function eventsOf(port: ForemanPort, id: string, options: RunOptions = {}) {
  const events: AgentEvent[] = []
  for await (const event of foremanAgent(port, id).run(INPUT, options)) events.push(event)
  return events
}

const textOf = (events: AgentEvent[]) =>
  events.flatMap(event => (event.type === 'text-delta' ? [event.text] : [])).join('')

describe('the Foreman port: an interview in the main process (K-4)', () => {
  it('opens an interview in the folder that the user picks, and gives the agent that folder', async () => {
    const { sessions, folders } = setup(writer)

    expect(await sessions.open()).toEqual({ id: 'interview-1', folder: FOLDER })
    expect(folders).toEqual([FOLDER])
  })

  it('opens a second interview in the folder of the first, with no dialog (design A)', async () => {
    const { sessions, folders } = setup(writer)
    const first = (await sessions.open())!

    expect(await sessions.open(first.id)).toEqual({ id: 'interview-2', folder: FOLDER })
    expect(folders).toEqual([FOLDER, FOLDER])
    await expect(sessions.open('interview-9')).rejects.toThrow('Kiln has no interview interview-9')
  })

  it('opens no interview when the user picks no folder', async () => {
    const { sessions, folders } = setup(writer, null)

    expect(await sessions.open()).toBeNull()
    expect(folders).toEqual([])
  })

  it('gives the page the events of a turn, and the answer of the person to the agent', async () => {
    const { sessions } = setup(writer)
    const { id } = (await sessions.open())!
    const asked: string[] = []

    const events = await eventsOf(sessions, id, {
      approve: async request => {
        asked.push(`${request.name} ${String(request.arguments.file_path)}`)
        return { approved: true }
      },
    })

    expect(asked).toEqual(['Write docs/idea.html'])
    expect(textOf(events)).toBe('I write the page. The page is there.')
    expect(events.at(-1)).toMatchObject({ type: 'done' })
  })

  it('denies a write when the page has no approver', async () => {
    const { sessions } = setup(writer)
    const { id } = (await sessions.open())!

    expect(textOf(await eventsOf(sessions, id))).toBe('I write the page. I did not write.')
  })

  it('denies a write when the approver of the page fails', async () => {
    const { sessions } = setup(writer)
    const { id } = (await sessions.open())!
    const approve = () => Promise.reject(new Error('The dialog closed'))

    expect(textOf(await eventsOf(sessions, id, { approve }))).toBe(
      'I write the page. I did not write.',
    )
  })

  it('gives the page the events before an error, then the error of the agent', async () => {
    const { sessions } = setup({
      name: 'claude',
      async *run() {
        yield { type: 'text-delta', text: 'I start.' } as AgentEvent
        throw new Error('The agent stopped')
      },
    })
    const { id } = (await sessions.open())!
    await sessions.start(id, INPUT)
    const read = [await sessions.next(id), await sessions.next(id)]

    expect(read.flatMap(answer => answer.events)).toHaveLength(1)
    expect(read[1]).toMatchObject({ done: true, error: 'The agent stopped' })
    await expect(eventsOf(sessions, id)).rejects.toThrow('The agent stopped')
  })

  it('stops the turn in the main process when the signal of the page aborts', async () => {
    const { sessions } = setup(waiter)
    const { id } = (await sessions.open())!
    const stop = new AbortController()

    const run = eventsOf(sessions, id, { signal: stop.signal })
    stop.abort()

    expect((await run).at(-1)).toMatchObject({ type: 'done' })
  })

  it('refuses a second turn while the agent holds the turn', async () => {
    const { sessions } = setup(waiter)
    const { id } = (await sessions.open())!
    await sessions.start(id, INPUT)

    await expect(sessions.start(id, INPUT)).rejects.toThrow('The agent holds the turn.')
  })

  it('refuses an interview that it did not open', async () => {
    const { sessions } = setup(writer)

    await expect(sessions.start('interview-9', INPUT)).rejects.toThrow(
      'Kiln has no interview interview-9',
    )
  })

  it('closes each agent', async () => {
    let closed = 0
    const { sessions } = setup({ ...writer, close: () => void closed++ })
    await sessions.open()
    await sessions.open()

    sessions.closeAll()

    expect(closed).toBe(2)
  })
})

describe('DesktopHost: the Foreman port over IPC (K-4)', () => {
  it('runs a turn through the channels of the main process', async () => {
    const { sessions } = setup(writer)
    const main = fakeMainProcess(new FakeHost({ foreman: sessions }))
    const port = new DesktopHost(main.invoke).foreman

    const { id } = (await port.open())!
    const events = await eventsOf(port, id, { approve: async () => ({ approved: true }) })

    expect(textOf(events)).toBe('I write the page. The page is there.')
    expect([...new Set(main.channels)]).toEqual([
      'foreman:open',
      'foreman:start',
      'foreman:next',
      'foreman:answer',
    ])
  })
})
