import type { TOC } from '@ember/component/template-only'
import { Chat, type ChatSession } from '@foreman-ts/ember'

/**
 * The interview screen (plan "Kiln, pared down", K-6): the chat of Foreman for one interview.
 * Foreman draws the thread, the composer, each tool call and each approval.
 */
const InterviewChat: TOC<{ Args: { session: ChatSession } }> = <template>
  <section class='kiln-interview-chat' aria-label='Interview' data-test-kiln-interview-chat>
    <Chat @session={{@session}} />
  </section>
</template>

export default InterviewChat
