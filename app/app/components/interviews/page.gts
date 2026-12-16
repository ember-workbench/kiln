import Component from '@glimmer/component'
import { LinkTo } from '@ember/routing'
import { Breadcrumb } from '@ember-joinery/ember'
import InterviewChat from 'kiln/components/interviews/chat'
import { scriptless } from 'kiln/components/polish-report'
import ShellInspector from 'kiln/components/shell/inspector'
import ShellToolbar from 'kiln/components/shell/toolbar'
import type { Interview } from 'kiln/services/interviews'

/**
 * The page of one interview (plan "Kiln, pared down", K-5 and K-6): the toolbar with the line of
 * the user, the chat of Foreman, and the draft page in the inspector. The draft is the page that
 * Foreman asks to write, so the user reads it before the approval. An agent wrote it, so it is
 * untrusted HTML: Kiln shows it in a frame with an empty `sandbox`, with no script.
 */
export default class InterviewPage extends Component<{ Args: { interview: Interview } }> {
  get frameDoc(): string | null {
    const draft = this.args.interview.draft
    return draft === null ? null : scriptless(draft.html)
  }

  <template>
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
    <ShellInspector @label='The page so far' @width={{420}}>
      <div class='kiln-interview-draft' data-test-kiln-interview-draft>
        <h2 class='kiln-interviews-eyebrow'>The page so far</h2>
        {{#if @interview.draft}}
          <p class='kiln-interview-folder' data-test-kiln-interview-draft-path>
            {{@interview.draft.path}}</p>
          {{! No Joinery or Lattice part shows a document in a frame. An empty sandbox lets the
          page run no script, so the frame cannot size itself: the page scrolls inside it. }}
          <iframe
            class='kiln-interview-draft-frame'
            title='The draft page'
            sandbox=''
            referrerpolicy='no-referrer'
            srcdoc={{this.frameDoc}}
            data-test-kiln-interview-draft-frame
          ></iframe>
        {{else}}
          <p class='kiln-muted' data-test-kiln-interview-draft-note>Foreman has no page yet. The
            page shows here before Foreman writes it to the repo.</p>
        {{/if}}
      </div>
    </ShellInspector>
  </template>
}
