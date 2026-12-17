import Component from '@glimmer/component'
import { toastsFor } from '@ember-joinery/ember'
import { Chat, type ChatSession } from '@foreman-ts/ember'
import InterviewQuestion from 'kiln/components/interviews/question'
import { questionOf, type Question } from 'kiln/components/interviews/question-text'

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

  /** A choice is the answer of the user, as a typed message is. */
  choose = (choice: string): void => {
    void this.args.session.send(choice)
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
            <InterviewQuestion @question={{this.question}} @onChoose={{this.choose}} />
          {{/if}}
          <chat.TurnBar />
          <chat.Composer />
        </div>
      </Chat>
    </section>
  </template>
}
