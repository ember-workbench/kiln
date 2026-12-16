// The interview of the tests, the stories and the boards (plan "Kiln, pared down", K-5): a
// Foreman port with an agent that asks one question, then writes the idea page.
import { runAgentTurn, type Agent } from '@foreman-ts/core'
import { foremanSessions, type ForemanPort } from './foreman.ts'

export const INTERVIEW_FOLDER = '/Users/joegaudet/dev/ember-lattice'
export const INTERVIEW_QUESTION = 'What does a row do when its height changes after it renders?'
export const INTERVIEW_DRAFT_PATH = 'docs/ideas/2026-12-16-virtual-scroll/index.html'
/** The idea page. It has a script, as a real page has: Kiln must not run it. */
export const INTERVIEW_DRAFT = `<!doctype html><html lang="en"><head><title>Virtual scroll</title></head><body><h1>Virtual scroll for long lists</h1><p>The grid renders only the rows that the user sees.</p><script>document.title = 'A script ran'</script></body></html>`

/** The first turn asks the question. Each later turn asks to write the idea page. */
const interviewer: Agent = {
  name: 'foreman',
  run: (input, options = {}) =>
    runAgentTurn(input, options, {}, async function* (turn) {
      if (input.history.filter(message => message.role === 'user').length < 2) {
        yield* turn.text(INTERVIEW_QUESTION)
        return
      }
      yield* turn.text('I have what the page needs.')
      yield* turn.toolCall(
        'write-1',
        'Write',
        { file_path: INTERVIEW_DRAFT_PATH, content: INTERVIEW_DRAFT },
        { defer: true },
      )
      const approved = yield* turn.approveCall('write-1')
      if (approved) yield* turn.toolResult('write-1', { ok: true, value: 'The file is written.' })
      yield* turn.text(approved ? ' The idea page is in the repo.' : ' I did not write the page.')
    }),
}

/** A Foreman port with the interview above. With `folder` null, the user picks no folder. */
export function fakeForeman(folder: string | null = INTERVIEW_FOLDER): ForemanPort {
  return foremanSessions({ agentFor: () => interviewer, pickFolder: async () => folder })
}
