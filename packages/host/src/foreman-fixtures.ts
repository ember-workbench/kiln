// The interview of the tests, the stories and the boards (plan "Kiln, pared down", K-5): a
// Foreman port with an agent that asks one question, then writes the idea page.
import { runAgentTurn, type Agent } from '@foreman-ts/core'
import { foremanSessions, type ForemanPort } from './foreman.ts'

export const INTERVIEW_FOLDER = '/Users/joegaudet/dev/ember-lattice'
export const INTERVIEW_QUESTION = 'What does a row do when its height changes after it renders?'
export const INTERVIEW_DRAFT_PATH = 'docs/ideas/2026-12-16-virtual-scroll/index.html'
/** The idea page. It has a script, as a real page has: Kiln must not run it. */
export const INTERVIEW_DRAFT = `<!doctype html><html lang="en"><head><title>Virtual scroll</title></head><body><h1>Virtual scroll for long lists</h1><p>The grid renders only the rows that the user sees.</p><script>document.title = 'A script ran'</script></body></html>`

export const INTERVIEW_PRD_QUESTION =
  'FR-3: what does the grid show while it measures a row for the first time?'
export const INTERVIEW_PRD_WHY =
  'the idea says "no slow frame", and a first measure takes one frame.'
export const INTERVIEW_PRD_CHOICES = [
  'A row of the estimated height, then the real row',
  'A skeleton row',
  'Nothing: measure before the first paint',
]
/** The place of the PRD question in the interview. */
export const INTERVIEW_PRD_COUNT = '1 of 3'
/** The PRD question as the agent sends it: its place, the question, the reason, then numbered choices. */
export const INTERVIEW_PRD_ASK = [
  `Question ${INTERVIEW_PRD_COUNT}.`,
  INTERVIEW_PRD_QUESTION,
  `Why I ask: ${INTERVIEW_PRD_WHY}`,
  INTERVIEW_PRD_CHOICES.map((choice, index) => `${index + 1}. ${choice}`).join('\n'),
].join('\n\n')
export const INTERVIEW_PRD_PATH = 'docs/prd/2026-12-16-virtual-scroll/index.html'
export const INTERVIEW_ADR_PATH = 'docs/adr/0004-scroll-anchor/index.html'

const pageOf = (title: string) =>
  `<!doctype html><html lang="en"><head><title>${title}</title></head><body><h1>${title}</h1></body></html>`

/** The pages that an interview writes after the answer of the user, by the skill of its first line. */
const PAGES: ReadonlyArray<
  readonly [skill: string, pages: ReadonlyArray<readonly [string, string]>]
> = [
  [
    '/skillsaw:prd',
    [
      [INTERVIEW_PRD_PATH, pageOf('PRD: virtual scroll for long lists')],
      [INTERVIEW_ADR_PATH, pageOf('ADR-0004: keep the scroll position with an anchor row')],
    ],
  ],
  [
    '/skillsaw:adr',
    [[INTERVIEW_ADR_PATH, pageOf('ADR-0004: keep the scroll position with an anchor row')]],
  ],
  ['', [[INTERVIEW_DRAFT_PATH, INTERVIEW_DRAFT]]],
]

/**
 * The first turn asks one question. The next turn asks to write each page of the interview, one
 * approval for each page: the idea page, or the PRD and its ADR.
 */
const interviewer: Agent = {
  name: 'foreman',
  run: (input, options = {}) =>
    runAgentTurn(input, options, {}, async function* (turn) {
      const lines = input.history
        .filter(message => message.role === 'user')
        .map(message =>
          message.content.map(part => (part.type === 'text' ? part.text : '')).join(''),
        )
      const [skill, pages] = PAGES.find(([name]) => (lines[0] ?? '').startsWith(name))!
      if (lines.length < 2) {
        yield* turn.text(skill === '' ? INTERVIEW_QUESTION : INTERVIEW_PRD_ASK)
        return
      }
      yield* turn.text('I have what the page needs.')
      let written = 0
      for (const [index, [path, content]] of pages.entries()) {
        const id = `write-${index + 1}`
        yield* turn.toolCall(id, 'Write', { file_path: path, content }, { defer: true })
        if (!(yield* turn.approveCall(id))) continue
        yield* turn.toolResult(id, { ok: true, value: 'The file is written.' })
        written++
      }
      yield* turn.text(
        written === 0
          ? ' I did not write the page.'
          : skill === ''
            ? ' The idea page is in the repo.'
            : ' The pages are in the repo.',
      )
    }),
}

/** A Foreman port with the interview above. With `folder` null, the user picks no folder. */
export function fakeForeman(folder: string | null = INTERVIEW_FOLDER): ForemanPort {
  return foremanSessions({ agentFor: () => interviewer, pickFolder: async () => folder })
}
