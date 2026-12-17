#!/usr/bin/env node
// `node scripts/k3.mjs --cwd <repo> [--prompt TEXT] [--out FILE]`: spike K-3 of the plan "Kiln,
// pared down". It answers two questions before the interview screen is built:
//
// 1. How does a choice question of a skillsaw interview arrive from Claude Code over ACP: as a
//    tool call, as text, or not at all?
// 2. How does the permission request for a file write arrive?
//
// The script starts Claude Code through its ACP adapter with `AcpAgent` of Foreman, in the
// folder `--cwd`, on the claude login of this computer. It sends one prompt and records each
// event of the turn. It denies each permission request, so the agent writes no file.
//
// The owner runs it: it uses the claude login and the usage of the owner, and `npx` downloads
// the adapter. The gate runs only its tests (scripts/k3.test.mjs), which start no process.
import { writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

/** The ACP adapter of Claude Code. Claude Code has no ACP command of its own. */
export const ADAPTER = '@agentclientprotocol/claude-agent-acp'
const PROMPT = '/skillsaw:idea Virtual scroll for long lists in the Lattice grid'

/** True when the tool asks the person a question, by its name. */
export const isQuestion = name => /question/i.test(name)

/**
 * Runs one turn of `agent` with `prompt` and gives the report: the text, each tool call, each
 * question tool call, each permission request, and how the question arrives.
 */
export async function run({ agent, prompt }) {
  const report = { prompt, text: '', toolCalls: [], questions: [], permissions: [], events: [] }
  const approve = request => {
    report.permissions.push({ name: request.name, arguments: request.arguments })
    return Promise.resolve({ approved: false, reason: 'spike' })
  }
  const history = [{ role: 'user', content: [{ type: 'text', text: prompt }] }]
  try {
    for await (const event of agent.run({ turnId: 'k3', history }, { approve })) {
      report.events.push(event.type)
      if (event.type === 'text-delta') report.text += event.text
      if (event.type === 'tool-call') {
        const call = { name: event.name, arguments: event.arguments }
        report.toolCalls.push(call)
        if (isQuestion(event.name)) report.questions.push(call)
      }
    }
  } catch (error) {
    report.error = error instanceof Error ? error.message : String(error)
  }
  report.questionArrives =
    report.questions.length > 0 ? 'tool-call' : report.text.includes('?') ? 'text' : 'none'
  return report
}

async function main() {
  const { values } = parseArgs({
    options: { cwd: { type: 'string' }, prompt: { type: 'string' }, out: { type: 'string' } },
  })
  if (!values.cwd) throw new Error('Give the folder of a repo: --cwd <repo>')
  const { AcpAgent } = await import('@foreman-ts/agent-acp')
  const agent = new AcpAgent({
    name: 'claude',
    command: 'npx',
    args: ['-y', ADAPTER],
    cwd: resolve(values.cwd),
    stderr: text => process.stderr.write(text),
  })
  const report = await run({ agent, prompt: values.prompt ?? PROMPT })
  const out = resolve(values.out ?? 'k3-report.json')
  writeFileSync(out, `${JSON.stringify(report, null, 2)}\n`)
  console.log(`The question arrives as: ${report.questionArrives}`)
  console.log(`Tool calls: ${report.toolCalls.map(call => call.name).join(', ') || 'none'}`)
  console.log(`Permission requests: ${report.permissions.length}`)
  if (report.error) console.log(`Error: ${report.error}`)
  console.log(`The report is in ${out}`)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main()
