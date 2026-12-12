import type { TOC } from '@ember/component/template-only'
import type { TeamSettingsModel } from 'kiln/routes/team-settings'

/** The types, fields, templates and rules of the team (Kiln Tracker WI-26). */
const TeamSettingsTemplate: TOC<{ Args: { model: TeamSettingsModel | null } }> = <template>
  {{#if @model}}
    <@model.Page />
  {{/if}}
</template>

export default TeamSettingsTemplate
