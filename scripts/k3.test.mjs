// The tests of the spike K-3 (scripts/k3.mjs). They use a fake agent: no claude starts.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ADAPTER, isQuestion, run } from './k3.mjs'

/** An agent that gives these events, and asks `approve` for each approval event. */
const agentOf = events => ({
  name: 'fake',
  async *run(input, options) {
    for (const event of events) {
      if (event.type === 'approval')
        event.answer = await options.approve(event.request, new AbortController().signal)
      yield event
    }
  },
})

test('the adapter is the ACP adapter of Claude Code', () => {
  assert.equal(ADAPTER, '@agentclientprotocol/claude-agent-acp')
})

test('a question tool is a tool with "question" in its name', () => {
  assert.ok(isQuestion('AskUserQuestion'))
  assert.ok(isQuestion('mcp__skillsaw__ask_question'))
  assert.ok(!isQuestion('Write'))
})

test('the report has the text, each tool call, each question and each permission request', async () => {
  const write = {
    turnId: 't',
    toolCall: 'c2',
    name: 'Write',
    arguments: { file_path: 'a.html' },
    rule: null,
  }
  const events = [
    { type: 'text-delta', message: 'm1', text: 'Which lists ' },
    { type: 'text-delta', message: 'm1', text: 'get it first?' },
    { type: 'tool-call', toolCall: 'c1', name: 'AskUserQuestion', arguments: { questions: [] } },
    { type: 'tool-call', toolCall: 'c2', name: 'Write', arguments: { file_path: 'a.html' } },
    { type: 'approval', request: write },
    { type: 'done', result: { state: 'completed' } },
  ]

  const report = await run({ agent: agentOf(events), prompt: '/skillsaw:idea Virtual scroll' })

  assert.equal(report.prompt, '/skillsaw:idea Virtual scroll')
  assert.equal(report.text, 'Which lists get it first?')
  assert.deepEqual(
    report.toolCalls.map(call => call.name),
    ['AskUserQuestion', 'Write'],
  )
  assert.deepEqual(report.questions, [{ name: 'AskUserQuestion', arguments: { questions: [] } }])
  assert.deepEqual(report.permissions, [{ name: 'Write', arguments: { file_path: 'a.html' } }])
  assert.equal(report.questionArrives, 'tool-call')
})

test('the spike denies each permission request, so the agent writes no file', async () => {
  const request = { turnId: 't', toolCall: 'c1', name: 'Write', arguments: {}, rule: null }
  const events = [{ type: 'approval', request }]

  await run({ agent: agentOf(events), prompt: 'x' })

  assert.deepEqual(events[0].answer, { approved: false, reason: 'spike' })
})

test('with no question tool, the report says the question arrives as text or not at all', async () => {
  const text = await run({
    agent: agentOf([{ type: 'text-delta', message: 'm', text: 'Which one?' }]),
    prompt: 'x',
  })
  const none = await run({ agent: agentOf([]), prompt: 'x' })

  assert.equal(text.questionArrives, 'text')
  assert.equal(none.questionArrives, 'none')
})

test('an error of the agent goes into the report', async () => {
  const next = () => Promise.reject(new Error('the process stopped'))
  const agent = { name: 'fake', run: () => ({ [Symbol.asyncIterator]: () => ({ next }) }) }

  const report = await run({ agent, prompt: 'x' })

  assert.equal(report.error, 'the process stopped')
})
