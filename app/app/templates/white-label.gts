import type { TOC } from '@ember/component/template-only'
import ShellToolbar from 'kiln/components/shell/toolbar'

// The White label settings: TP-8 of the three-pane plan builds the screen (board Branding).
const WhiteLabelTemplate: TOC<object> = <template>
  <ShellToolbar><h1 data-test-kiln-title>White label</h1></ShellToolbar>
  <section class='kiln-white-label' data-test-kiln-white-label>
    <p class='kiln-muted'>Kiln uses its own look now. A later release adds the name, the logo, the
      accent and the paper of your team, with a check of the contrast of each colour.</p>
  </section>
</template>

export default WhiteLabelTemplate
