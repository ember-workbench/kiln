import type { TOC } from '@ember/component/template-only'

/**
 * The status of a feature that Kiln does not have yet, at the top of its page: "Planned." or
 * "In progress.", then what is built. The guide describes only what Kiln has (AGENTS.md).
 */
const GuideStatus: TOC<{ Args: { state: 'Planned' | 'In progress' }; Blocks: { default: [] } }> =
  <template>
    <p class='guide-status' data-test-kiln-guide-status>
      <strong>{{@state}}.</strong>
      {{yield}}
    </p>
  </template>

export default GuideStatus
