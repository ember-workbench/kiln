// A fake ACP agent for the smoke test (K-4, design A): JSON-RPC lines on stdio. The first prompt
// gets one text that names the working folder. Each later prompt asks to write the pages of the
// interview, with one permission request for each page. The test starts no Claude Code and calls
// no network. https://agentclientprotocol.com/protocol/overview
import { createInterface } from 'node:readline'

const SESSION = 'smoke'
const send = message => process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`)
const update = fields =>
  send({ method: 'session/update', params: { sessionId: SESSION, update: fields } })
const say = text =>
  update({ sessionUpdate: 'agent_message_chunk', content: { type: 'text', text } })

/** The answers of the client to the requests of this agent, by request ID. */
const answers = new Map()
let requests = 0
const ask = (method, params) =>
  new Promise(resolve => {
    const id = `agent-${++requests}`
    answers.set(id, resolve)
    send({ id, method, params })
  })

const page = title => `<!doctype html><html lang="en"><body><h1>${title}</h1></body></html>`
/** The pages of an interview, by the skill of its first prompt. */
const pagesOf = first =>
  first.startsWith('/skillsaw:prd')
    ? [
        ['docs/prd/2026-12-16-smoke/index.html', page('PRD: smoke')],
        ['docs/adr/0001-smoke/index.html', page('ADR-0001: smoke')],
      ]
    : [['docs/ideas/2026-12-16-smoke/index.html', page('Idea: smoke')]]

let first = null
async function prompt(id, params) {
  const text = params.prompt.map(part => part.text ?? '').join('')
  if (first === null) {
    first = text
    // The question ends with numbered choices: Kiln shows them as a question card.
    say(
      `The fake agent runs in ${process.cwd()}\n\nQuestion 1 of 2. Which answer?\n\nWhy I ask: the test needs a card.\n\n1. The first choice\n2. The second choice`,
    )
  } else {
    for (const [index, [path, content]] of pagesOf(first).entries()) {
      const toolCallId = `write-${index + 1}`
      const reply = await ask('session/request_permission', {
        sessionId: SESSION,
        toolCall: { toolCallId, title: 'Write', rawInput: { file_path: path, content } },
        options: [
          { optionId: 'yes', name: 'Allow', kind: 'allow_once' },
          { optionId: 'no', name: 'Reject', kind: 'reject_once' },
        ],
      })
      const allowed = reply?.outcome?.optionId === 'yes'
      update({
        sessionUpdate: 'tool_call_update',
        toolCallId,
        status: allowed ? 'completed' : 'failed',
      })
    }
    say('The fake agent is done.')
  }
  send({ id, result: { stopReason: 'end_turn' } })
}

for await (const line of createInterface({ input: process.stdin })) {
  const { id, method, params, result } = JSON.parse(line)
  if (method === undefined) {
    answers.get(id)?.(result)
    answers.delete(id)
  }
  if (method === 'initialize')
    send({ id, result: { protocolVersion: params.protocolVersion, agentCapabilities: {} } })
  if (method === 'session/new') send({ id, result: { sessionId: SESSION } })
  // Not awaited: the answer to a permission request comes on a later line.
  if (method === 'session/prompt') void prompt(id, params)
}
