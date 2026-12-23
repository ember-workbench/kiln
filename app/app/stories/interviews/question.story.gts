import type { PlayContext } from '@jig-ts/harnessed'
import { INTERVIEW_PRD_ASK, INTERVIEW_PRD_CHOICES, INTERVIEW_PRD_COUNT } from '@kiln/host'
import { FeatureHarness, InterviewQuestionHarness } from '@kiln/test-support'
import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import InterviewQuestion from 'kiln/components/interviews/question'
import ShellFrame from 'kiln/components/shell/frame'
import { questionOf } from 'kiln/components/interviews/question-text'

/** The card until the user answers, as the interview shows it. */
class Stage extends Component {
  @tracked answer = ''
  question = questionOf(INTERVIEW_PRD_ASK)!

  answered = (choice: string): void => {
    this.answer = choice
  }

  <template>
    <ShellFrame>
      {{#if this.answer}}
        <p>{{this.answer}}</p>
      {{else}}
        <InterviewQuestion @question={{this.question}} @onChoose={{this.answered}} />
      {{/if}}
    </ShellFrame>
  </template>
}

/**
 * The question card of an interview (design A, board A2): the question of Foreman with its
 * place in the interview, its reason and its choices. A click on a choice is the answer.
 */
export const story = {
  name: 'Kiln/Interviews/Question',
  play: async ({ env, step }: PlayContext) => {
    const question = new InterviewQuestionHarness(env)
    await step('The card shows the place of the question and each choice', async () => {
      await question.place.should.equal(INTERVIEW_PRD_COUNT)
      await question.choices.should.eql(
        INTERVIEW_PRD_CHOICES.map((choice, index) => `${index + 1} ${choice}`),
      )
    })
    await step('A click on a choice answers the question', async () => {
      await question.choose(INTERVIEW_PRD_CHOICES[0]!)
      await new FeatureHarness(env).hasQuestion.should.equal(false)
    })
  },
}

export const template = <template><Stage /></template>
