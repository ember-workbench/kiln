import type { TOC } from '@ember/component/template-only'
import { Alert, Empty } from '@ember-joinery/ember'
import { Form, type ErrorMap } from '@ember-formwright/ember'
import type { FieldKind, IssueType, RuleField, WorkflowState } from '@kiln/tracker-docs'

/** The drafts of the forms. Formwright writes each control into its draft. */
export interface TypeDraft {
  name: string
}
export interface FieldDraft {
  name: string
  /** A select stores null for its blank option. */
  kind: string | null
  options: string
}
export interface TemplateDraft {
  name: string
  type: string | null
  title: string
}
export interface RuleDraft {
  name: string
  state: string | null
  field: string | null
  value: string
}
export interface IssueDraft {
  template: string | null
  title: string
}

export const NewType: TOC<{
  Args: { model: TypeDraft; check: (draft: TypeDraft) => ErrorMap; onSubmit: () => void }
}> = <template>
  <Form
    @model={{@model}}
    @name='new-type'
    @validator={{@check}}
    @onSubmit={{@onSubmit}}
    class='kiln-planning-form'
    data-test-kiln-settings-form
    as |f|
  >
    <f.Field @for='name' @label='Name of the type' />
    <f.Submit>Add the type</f.Submit>
  </Form>
</template>

export const NewField: TOC<{
  Args: {
    model: FieldDraft
    check: (draft: FieldDraft) => ErrorMap
    onSubmit: () => void
    kinds: readonly FieldKind[]
  }
}> = <template>
  <Form
    @model={{@model}}
    @name='new-field'
    @validator={{@check}}
    @onSubmit={{@onSubmit}}
    class='kiln-planning-form'
    data-test-kiln-settings-form
    as |f|
  >
    <f.Field @for='name' @label='Name of the field' />
    <f.Field @for='kind' @control='select' @label='Kind' @options={{@kinds}} @storeKey={{true}} />
    <f.Field
      @for='options'
      @label='Options'
      @hint='For a select field: the choices, with commas.'
    />
    <f.Submit>Add the field</f.Submit>
  </Form>
</template>

export const NewIssueForm: TOC<{
  Args: {
    model: IssueDraft
    check: (draft: IssueDraft) => ErrorMap
    onSubmit: () => void
    templates: { id: string; name: string }[]
  }
}> = <template>
  <Form
    @model={{@model}}
    @name='new-issue'
    @validator={{@check}}
    @onSubmit={{@onSubmit}}
    class='kiln-planning-form'
    as |f|
  >
    <f.Field
      @for='template'
      @control='select'
      @label='Template of the new issue'
      @options={{@templates}}
      @optionLabel='name'
      @storeKey={{true}}
    />
    <f.Field @for='title' @label='Title of the new issue' />
    <f.Submit>Make the issue</f.Submit>
  </Form>
</template>

export const NewTemplate: TOC<{
  Args: {
    model: TemplateDraft
    check: (draft: TemplateDraft) => ErrorMap
    onSubmit: () => void
    types: IssueType[]
  }
}> = <template>
  <Form
    @model={{@model}}
    @name='new-template'
    @validator={{@check}}
    @onSubmit={{@onSubmit}}
    class='kiln-planning-form'
    data-test-kiln-settings-form
    as |f|
  >
    <f.Field @for='name' @label='Name of the template' />
    <f.Field
      @for='type'
      @control='select'
      @label='Type of the template'
      @options={{@types}}
      @storeKey={{true}}
    />
    <f.Field @for='title' @label='Title of a new issue' />
    <f.Submit>Add the template</f.Submit>
  </Form>
</template>

export const NewRule: TOC<{
  Args: {
    model: RuleDraft
    check: (draft: RuleDraft) => ErrorMap
    onSubmit: () => void
    workflow: readonly WorkflowState[]
    ruleFields: readonly RuleField[]
  }
}> = <template>
  <Form
    @model={{@model}}
    @name='new-rule'
    @validator={{@check}}
    @onSubmit={{@onSubmit}}
    class='kiln-planning-form'
    data-test-kiln-settings-form
    as |f|
  >
    <f.Field @for='name' @label='Name of the rule' />
    <f.Field
      @for='state'
      @control='select'
      @label='When an issue moves to'
      @options={{@workflow}}
      @storeKey={{true}}
    />
    <f.Field
      @for='field'
      @control='select'
      @label='Set the field'
      @options={{@ruleFields}}
      @storeKey={{true}}
    />
    <f.Field
      @for='value'
      @label='To the value'
      @hint='A login, a priority, a label, or the ID of a type.'
    />
    <f.Submit>Add the rule</f.Submit>
  </Form>
</template>

export const TypesList: TOC<{ Args: { types: { name: string }[] } }> = <template>
  {{#if @types.length}}
    <ul class='kiln-planning-lines'>
      {{#each @types as |type|}}
        <li data-test-kiln-settings-type>{{type.name}}</li>
      {{/each}}
    </ul>
  {{else}}
    <Empty as |e|><e.Description>No issue types yet.</e.Description></Empty>
  {{/if}}
</template>

export const FieldsList: TOC<{ Args: { fields: { line: string }[] } }> = <template>
  {{#if @fields.length}}
    <ul class='kiln-planning-lines'>
      {{#each @fields as |field|}}
        <li data-test-kiln-settings-field>{{field.line}}</li>
      {{/each}}
    </ul>
  {{else}}
    <Empty as |e|><e.Description>No custom fields yet.</e.Description></Empty>
  {{/if}}
</template>

export const RulesList: TOC<{ Args: { rules: { line: string }[] } }> = <template>
  {{#if @rules.length}}
    <ul class='kiln-planning-lines'>
      {{#each @rules as |rule|}}
        <li data-test-kiln-settings-rule>{{rule.line}}</li>
      {{/each}}
    </ul>
  {{else}}
    <Empty as |e|><e.Description>No rules yet.</e.Description></Empty>
  {{/if}}
</template>

export const TemplatesList: TOC<{ Args: { templates: { line: string }[] } }> = <template>
  <ul class='kiln-planning-lines'>
    {{#each @templates as |template|}}
      <li data-test-kiln-settings-template>{{template.line}}</li>
    {{/each}}
  </ul>
</template>

/** Why the person cannot add an entry, and the error of the last write. */
export const SettingsNotes: TOC<{ Args: { adminOnly: string; error: string | null } }> = <template>
  {{#if @adminOnly}}
    <Alert class='kiln-error' as |alert|>
      <alert.Description data-test-kiln-settings-note>{{@adminOnly}}</alert.Description>
    </Alert>
  {{/if}}
  {{#if @error}}
    <Alert @variant='destructive' class='kiln-error' as |alert|>
      <alert.Description data-test-kiln-settings-error>{{@error}}</alert.Description>
    </Alert>
  {{/if}}
</template>
