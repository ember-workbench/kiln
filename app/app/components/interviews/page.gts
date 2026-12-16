import type { TOC } from '@ember/component/template-only'
import { LinkTo } from '@ember/routing'
import { Breadcrumb } from '@ember-joinery/ember'
import InterviewChat from 'kiln/components/interviews/chat'
import ShellToolbar from 'kiln/components/shell/toolbar'
import type { Interview } from 'kiln/services/interviews'

/**
 * The page of one interview (plan "Kiln, pared down", K-5): the toolbar with the line of the
 * user, and the chat of Foreman.
 */
const InterviewPage: TOC<{ Args: { interview: Interview } }> = <template>
  <div class='kiln-page kiln-interview-page' data-test-kiln-interview>
    <ShellToolbar>
      <:default><Breadcrumb class='kiln-crumbs' as |b|>
          <b.List>
            <b.Item><LinkTo @route='interviews'>Interviews</LinkTo></b.Item>
            <b.Separator>/</b.Separator>
            <b.Item><b.Page data-test-kiln-title>{{@interview.text}}</b.Page></b.Item>
          </b.List>
        </Breadcrumb></:default>
    </ShellToolbar>
    <InterviewChat @session={{@interview.session}} />
  </div>
</template>

export default InterviewPage
