import type { TOC } from '@ember/component/template-only'
import type { CyclesModel } from 'kiln/routes/cycles'

/** The feature cycles (Kiln Tracker WI-32). With the flag off, the route shows the list. */
const CyclesTemplate: TOC<{ Args: { model: CyclesModel | null } }> = <template>
  {{#if @model}}
    <@model.Page
      @state={{@model.cycles.state}}
      @answer={{@model.cycles.answer}}
      @error={{@model.cycles.error}}
    />
  {{/if}}
</template>

export default CyclesTemplate
