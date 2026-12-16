import Component from '@glimmer/component'
import { on } from '@ember/modifier'
import { fn } from '@ember/helper'
import { Button, toastsFor } from '@ember-joinery/ember'
import { Chat, type ChatSession } from '@foreman-ts/ember'
import { questionOf, type Question } from 'kiln/components/interviews/question-text'

interface Choice {
  number: number
  text: string
}

/**
 * The interview screen (plan "Kiln, pared down", K-6): the chat of Foreman for one interview.
 * Foreman draws the thread, the composer, each tool call and each approval. An interview has one
 * agent, so the page leaves out the session panel of Foreman (agents, turn mode, skills).
 */
export default class InterviewChat extends Component<{ Args: { session: ChatSession } }> {
  /**
   * The toasts of the chat, with no toast for a turn that ends well. The thread and the steps
   * show that already, and one toast for each turn covers the document in the inspector. A turn
   * that fails and a write that waits keep their toast.
   */
  get toasts() {
    const toasts = toastsFor(this)
    return Object.assign(Object.create(toasts) as typeof toasts, { success: () => '' })
  }

  /** The question card (board A2): the last answer of Foreman, when it ends with choices. */
  get question(): Question | null {
    const { session } = this.args
    const last = session.lastTurn
    return last?.author === 'agent' && session.canSend ? questionOf(last.text) : null
  }

  get choices(): Choice[] {
    return (this.question?.choices ?? []).map((text, index) => ({ number: index + 1, text }))
  }

  /** A choice is the answer of the user, as a typed message is. */
  choose = (choice: Choice): void => {
    void this.args.session.send(choice.text)
  }

  <template>
    <section class='kiln-interview-chat' aria-label='Interview' data-test-kiln-interview-chat>
      <Chat @session={{@session}} @toasts={{this.toasts}} as |chat|>
        <div class='foreman-chat-main'>
          <chat.Thread />
          {{#if chat.streamError}}
            <p class='foreman-error' role='alert'>{{chat.streamError.message}}</p>
          {{/if}}
          {{#if chat.commandError}}
            <p class='foreman-error' role='alert'>{{chat.commandError}}</p>
          {{/if}}
          {{#if this.question}}
            {{! No Joinery or Lattice part is a question with choices: a group of Joinery buttons. }}
            <div
              class='kiln-interview-question'
              role='group'
              aria-labelledby='iv-question'
              data-test-kiln-interview-question
            >
              <p class='kiln-interviews-eyebrow'>Foreman asks</p>
              <p
                id='iv-question'
                class='kiln-interview-question-prompt'
                data-test-kiln-interview-question-prompt
              >
                {{this.question.prompt}}</p>
              {{#if this.question.why}}
                <p class='kiln-muted' data-test-kiln-interview-question-why>Why I ask:
                  {{this.question.why}}</p>
              {{/if}}
              {{#each this.choices as |choice|}}
                <Button
                  @variant='outline'
                  class='kiln-interview-choice'
                  data-test-kiln-interview-choice
                  {{on 'click' (fn this.choose choice)}}
                ><span class='kiln-interview-choice-number'>{{choice.number}}</span>
                  <span>{{choice.text}}</span></Button>
              {{/each}}
              <p class='kiln-muted'>Or write your own answer in the message field.</p>
            </div>
          {{/if}}
          <chat.TurnBar />
          <chat.Composer />
        </div>
      </Chat>
    </section>
  </template>
}
