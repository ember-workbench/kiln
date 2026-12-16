import type { PlayContext } from '@jig-ts/harnessed'
import { ApprovalHarness, ChatHarness } from '@foreman-ts/test-support'
import { INTERVIEW_DRAFT_PATH, INTERVIEW_QUESTION } from '@kiln/host'
import { FeatureHarness, InterviewDraftHarness } from '@kiln/test-support'
import Component from '@glimmer/component'
import { service } from '@ember/service'
import InterviewPage from 'kiln/components/interviews/page'
import ShellFrame from 'kiln/components/shell/frame'
import type InterviewsService from 'kiln/services/interviews'
import { withInterviews } from 'kiln/stories/interviews/seed'

/** The interview that the setup started. */
class Stage extends Component {
  @service declare interviews: InterviewsService

  get interview() {
    return this.interviews.list[0]
  }

  <template>
    <ShellFrame>
      {{#if this.interview}}<InterviewPage @interview={{this.interview}} />{{/if}}
    </ShellFrame>
  </template>
}

/**
 * The interview screen (plan "Kiln, pared down", K-6, board "Interview with Foreman"): the chat
 * of Foreman, and the draft page in the inspector. The play function answers the question, so
 * the write of the page waits for an approval beside the page.
 */
export const story = {
  name: 'Kiln/Interviews/Interview',
  setup: withInterviews({ started: true }),
  play: async ({ env, step }: PlayContext) => {
    const chat = new ChatHarness(env)
    const draft = new InterviewDraftHarness(env)
    await step('Foreman asks its question, and has no page yet', async () => {
      await chat.thread.bodies.should.contain(INTERVIEW_QUESTION)
      await draft.note.should.match(/^Foreman has no page yet/)
    })
    await step('After the answer, the write waits beside the draft page', async () => {
      await chat.composer.write('The row keeps its place.')
      await new ApprovalHarness(env).prompt.should.equal('Run Write?')
      await draft.path.should.equal(INTERVIEW_DRAFT_PATH)
    })
    await step('After the approval, the idea is done and the PRD interview can start', async () => {
      await new ApprovalHarness(env).approve()
      const feature = new FeatureHarness(env)
      await feature.next.should.equal('Start the PRD interview')
      await feature.steps.should.contain('✓ Idea (done)')
    })
  },
}

export const template = <template><Stage /></template>
