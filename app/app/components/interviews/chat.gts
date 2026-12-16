import Component from '@glimmer/component'
import { toastsFor } from '@ember-joinery/ember'
import { Chat, type ChatSession } from '@foreman-ts/ember'

/**
 * The interview screen (plan "Kiln, pared down", K-6): the chat of Foreman for one interview.
 * Foreman draws the thread, the composer, each tool call and each approval.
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

  <template>
    <section class='kiln-interview-chat' aria-label='Interview' data-test-kiln-interview-chat>
      <Chat @session={{@session}} @toasts={{this.toasts}} />
    </section>
  </template>
}
