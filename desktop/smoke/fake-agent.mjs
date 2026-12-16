// A fake ACP agent for the smoke test (K-4): JSON-RPC lines on stdio. It answers each prompt with
// one text that names its working folder, so the test starts no Claude Code and calls no network.
// https://agentclientprotocol.com/protocol/overview
import { createInterface } from 'node:readline'

const send = message => process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`)

for await (const line of createInterface({ input: process.stdin })) {
  const { id, method, params } = JSON.parse(line)
  if (method === 'initialize')
    send({ id, result: { protocolVersion: params.protocolVersion, agentCapabilities: {} } })
  if (method === 'session/new') send({ id, result: { sessionId: 'smoke' } })
  if (method === 'session/prompt') {
    send({
      method: 'session/update',
      params: {
        sessionId: 'smoke',
        update: {
          sessionUpdate: 'agent_message_chunk',
          content: { type: 'text', text: `The fake agent runs in ${process.cwd()}` },
        },
      },
    })
    send({ id, result: { stopReason: 'end_turn' } })
  }
}
