import type { TOC } from '@ember/component/template-only'
import type { OperateModel } from 'kiln/routes/operate'

/** Operate (Kiln Tracker FR-3). With the flag off, the route shows the list. */
const OperateTemplate: TOC<{ Args: { model: OperateModel | null } }> = <template>
  {{#if @model}}
    <@model.Page
      @state={{@model.operate.state}}
      @answer={{@model.operate.answer}}
      @error={{@model.operate.error}}
      @busy={{@model.operate.busy}}
      @onEnvironment={{@model.operate.load}}
      @onControl={{@model.operate.run}}
    />
  {{/if}}
</template>

export default OperateTemplate
