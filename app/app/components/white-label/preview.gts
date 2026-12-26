import type { TOC } from '@ember/component/template-only'

interface Signature {
  Args: {
    name: string
    mark: string
  }
}

/**
 * The mini app of the White label preview (board Branding): the sidebar with the mark and the
 * selected row, a page with a tab, a selected row, two stick bars, a link and an accent button.
 * It is a picture of the app with the livery now, so it is hidden from a screen reader. It is
 * markup, because no Joinery part draws a small copy of the app.
 */
const WhiteLabelPreview: TOC<Signature> = <template>
  <div class='kiln-wl-preview' aria-hidden='true'>
    <div class='kiln-wl-preview-side'>
      <div class='kiln-wl-preview-brand'><span class='kiln-wl-preview-mark'>{{@mark}}</span><span
          class='kiln-wl-preview-name'
          data-test-kiln-white-label-preview-name
        >{{@name}}</span></div>
      <span class='kiln-wl-preview-current'>Stacks</span>
      <span class='kiln-wl-preview-link'>Issues</span>
      <span class='kiln-wl-preview-link'>Story stick</span>
    </div>
    <div class='kiln-wl-preview-page'>
      <b class='kiln-wl-preview-title'>Measure rows #229</b>
      <span class='kiln-wl-preview-tabs'><span class='kiln-wl-preview-tab'>Conversation</span><span
          class='kiln-wl-preview-tab-off'
        >Files</span></span>
      <span class='kiln-wl-preview-row'>HAR-62 The Playwright driver</span>
      <span class='kiln-wl-preview-bars'><span class='kiln-wl-preview-bar-mid'></span><span
          class='kiln-wl-preview-bar-faint'
        ></span></span>
      <span class='kiln-wl-preview-a'>Open on GitHub ↗</span>
      <span class='kiln-wl-preview-button'>Request a review</span>
    </div>
  </div>
</template>

export default WhiteLabelPreview
