import type { TOC } from '@ember/component/template-only'
import { Toaster } from '@ember-joinery/ember'
import ShellFrame from 'kiln/components/shell/frame'
import UpdatePrompt from 'kiln/components/update-prompt'
import LiveryStyle from 'kiln/components/livery/style'

// The frame of Kiln: the three panes (board Main), with no top bar and no footer (D2 of the
// three-pane plan). Each page renders its toolbar in the centre and its inspector beside it.
const ApplicationTemplate: TOC<object> = <template>
  {{! The livery of the team: the brand colours and the window title (TP-7). }}
  <LiveryStyle />
  <ShellFrame>
    <UpdatePrompt />
    {{outlet}}
  </ShellFrame>
  {{! The toasts of the app, for example "Copied" after "Run a round" (FR-27). }}
  <Toaster />
</template>

export default ApplicationTemplate
