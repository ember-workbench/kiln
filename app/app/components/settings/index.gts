import ShellToolbar from 'kiln/components/shell/toolbar'
import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import { LinkTo } from '@ember/routing'
import { service } from '@ember/service'
import { Alert, Breadcrumb, Card, Empty, Tabs } from '@ember-joinery/ember'
import { Form, type ErrorMap } from '@ember-formwright/ember'
import '@ember-formwright/ember/theme.css'
import {
  customFields,
  DocProblem,
  FieldKind,
  issueTypes,
  Priority,
  roleOf,
  RuleField,
  rules,
  SETTING_NAME_MAX,
  TeamRole,
  templates,
} from '@kiln/tracker-docs'
import type TrackerService from 'kiln/services/tracker'
import { fieldLine, ruleLine, templateLine } from './text.ts'

/** The drafts of the forms. Formwright writes each control into its draft. */
interface TypeDraft {
  name: string
}
interface FieldDraft {
  name: string
  /** A select stores null for its blank option. */
  kind: string | null
  options: string
}
interface TemplateDraft {
  name: string
  type: string | null
  title: string
}
interface RuleDraft {
  name: string
  state: string | null
  field: string | null
  value: string
}
interface IssueDraft {
  template: string | null
  title: string
}

const NAME_WORDS = `Give a name of 1 to ${SETTING_NAME_MAX} characters.`

/** The error of a name, or none. */
const nameErrors = (name: string): string[] =>
  name.trim().length === 0 || name.length > SETTING_NAME_MAX ? [NAME_WORDS] : []

const splitOptions = (text: string) =>
  text
    .split(',')
    .map(option => option.trim())
    .filter(Boolean)

/**
 * The issue types, the custom fields, the templates and the rules of the team (Kiln Tracker
 * WI-26, FR-29). No design board has this screen, so it uses the parts of the Issues board: its
 * head, its cards and its tabs. The forms are Formwright forms. Only an admin of the team adds an
 * entry: the team document refuses the writes of the others, and the page says so.
 */
export default class TeamSettingsPage extends Component {
  @service declare tracker: TrackerService

  @tracked tab = 'types'
  @tracked typeDraft: TypeDraft = { name: '' }
  @tracked fieldDraft: FieldDraft = { name: '', kind: FieldKind.Text.value, options: '' }
  @tracked templateDraft: TemplateDraft = { name: '', type: null, title: '' }
  @tracked ruleDraft: RuleDraft = {
    name: '',
    state: null,
    field: RuleField.Assignee.value,
    value: '',
  }
  @tracked issueDraft: IssueDraft = { template: null, title: '' }

  get team() {
    void this.tracker.revision
    return this.tracker.team
  }

  get teamKey(): string {
    return this.team?.team().key ?? ''
  }

  get isAdmin(): boolean {
    return (
      this.team !== null && roleOf(this.team, this.tracker.source?.login ?? '') === TeamRole.Admin
    )
  }

  get adminWords(): string {
    return DocProblem.AdminOnly.word
  }

  get types() {
    return this.team ? issueTypes(this.team) : []
  }

  get fields() {
    const team = this.team
    return team ? customFields(team).map(field => ({ id: field.id, line: fieldLine(field) })) : []
  }

  get templates() {
    const team = this.team
    if (!team) return []
    const types = this.types
    return templates(team).map(template => ({
      id: template.id,
      name: template.name,
      line: templateLine(template, types),
    }))
  }

  get workflow() {
    return this.team?.team().workflow ?? []
  }

  get rules() {
    const team = this.team
    if (!team) return []
    return rules(team).map(rule => ({ id: rule.id, line: ruleLine(rule, this.workflow) }))
  }

  get kinds() {
    return FieldKind.values
  }

  get ruleFields() {
    return RuleField.values
  }

  pickTab = (value: string) => {
    this.tab = value
  }

  /* The checks of the forms: Formwright shows them under each field. */

  checkType = (draft: TypeDraft): ErrorMap => ({ name: nameErrors(draft.name) })

  checkField = (draft: FieldDraft): ErrorMap => ({
    name: nameErrors(draft.name),
    options:
      draft.kind === FieldKind.Select.value && splitOptions(draft.options).length === 0
        ? ['A select field needs one option or more, with commas.']
        : [],
  })

  checkTemplate = (draft: TemplateDraft): ErrorMap => ({ name: nameErrors(draft.name) })

  checkRule = (draft: RuleDraft): ErrorMap => ({
    name: nameErrors(draft.name),
    state: draft.state ? [] : ['Choose a state.'],
    value:
      draft.field !== RuleField.Assignee.value && draft.value.trim() === ''
        ? ['Give a value.']
        : [],
  })

  checkIssue = (draft: IssueDraft): ErrorMap => ({
    template: draft.template ? [] : ['Choose a template.'],
    title: draft.title.trim() ? [] : ['Give a title.'],
  })

  /* The writes: each one goes through the writers of `TeamDoc` with the undo of the person. */

  addType = () => {
    const name = this.typeDraft.name
    if (
      this.tracker.change(`the type ${name}`, (team, author) => team.defineType({ name }, author))
    )
      this.typeDraft = { name: '' }
  }

  addField = () => {
    const { name, kind, options } = this.fieldDraft
    const fieldKind = FieldKind.valueFor(kind ?? '') ?? FieldKind.Text
    const done = this.tracker.change(`the field ${name}`, (team, author) =>
      team.defineField(
        {
          name,
          kind: fieldKind,
          options: fieldKind === FieldKind.Select ? splitOptions(options) : [],
        },
        author,
      ),
    )
    if (done) this.fieldDraft = { name: '', kind: FieldKind.Text.value, options: '' }
  }

  addTemplate = () => {
    const { name, type, title } = this.templateDraft
    const done = this.tracker.change(`the template ${name}`, (team, author) =>
      team.saveTemplate({ name, type, title, priority: Priority.None, labels: [] }, author),
    )
    if (done) this.templateDraft = { name: '', type: null, title: '' }
  }

  addRule = () => {
    const { name, state, field, value } = this.ruleDraft
    const ruleField = RuleField.valueFor(field ?? '') ?? RuleField.Assignee
    const done = this.tracker.change(`the rule ${name}`, (team, author) =>
      team.saveRule(
        { name, state: state ?? '', field: ruleField, value: value.trim() || null },
        author,
      ),
    )
    if (done) this.ruleDraft = { name: '', state: null, field: RuleField.Assignee.value, value: '' }
  }

  makeIssue = () => {
    const { template, title } = this.issueDraft
    if (!template) return
    const done = this.tracker.change(`the issue ${title}`, (team, author) =>
      team.createFromTemplate(template, title, author),
    )
    if (done) this.issueDraft = { template: null, title: '' }
  }

  <template>
    <div class='kiln-page' data-test-kiln-team-settings>
      <ShellToolbar><Breadcrumb class='kiln-crumbs' as |b|>
          <b.List>
            <b.Item><LinkTo @route='issues'>Issues</LinkTo></b.Item>
            <b.Separator>/</b.Separator>
            <b.Item><b.Page>{{this.teamKey}} settings</b.Page></b.Item>
          </b.List>
        </Breadcrumb></ShellToolbar>
      <section class='kiln-issues kiln-planning kiln-fw'>
        {{#if this.team}}

          <header class='kiln-issues-head'>
            <div class='kiln-issues-intro'>
              <p class='kiln-operate-eyebrow'>TEAM {{this.teamKey}}</p>
              <h1 class='kiln-title'>Types, fields, templates and rules</h1>
              <p class='kiln-muted'>A custom field is a typed value on each issue. A rule sets a
                field when an issue moves to a state.</p>
            </div>
          </header>

          {{#unless this.isAdmin}}
            <Alert class='kiln-error' as |alert|>
              <alert.Description
                data-test-kiln-settings-note
              >{{this.adminWords}}</alert.Description>
            </Alert>
          {{/unless}}
          {{#if this.tracker.error}}
            <Alert @variant='destructive' class='kiln-error' as |alert|>
              <alert.Description
                data-test-kiln-settings-error
              >{{this.tracker.error}}</alert.Description>
            </Alert>
          {{/if}}

          <Tabs @value={{this.tab}} @onValueChange={{this.pickTab}} @name='settings' as |t|>
            <t.List>
              <t.Trigger @value='types'>Types</t.Trigger>
              <t.Trigger @value='fields'>Fields</t.Trigger>
              <t.Trigger @value='templates'>Templates</t.Trigger>
              <t.Trigger @value='rules'>Rules</t.Trigger>
            </t.List>

            <t.Content @value='types'>
              <Card class='kiln-planning-detail' as |c|>
                <c.Content class='kiln-planning-card-body'>
                  {{#if this.types.length}}
                    <ul class='kiln-planning-lines'>
                      {{#each this.types as |type|}}
                        <li data-test-kiln-settings-type>{{type.name}}</li>
                      {{/each}}
                    </ul>
                  {{else}}
                    <Empty as |e|><e.Description>No issue types yet.</e.Description></Empty>
                  {{/if}}
                  {{#if this.isAdmin}}
                    <Form
                      @model={{this.typeDraft}}
                      @name='new-type'
                      @validator={{this.checkType}}
                      @onSubmit={{this.addType}}
                      class='kiln-planning-form'
                      data-test-kiln-settings-form
                      as |f|
                    >
                      <f.Field @for='name' @label='Name of the type' />
                      <f.Submit>Add the type</f.Submit>
                    </Form>
                  {{/if}}
                </c.Content>
              </Card>
            </t.Content>

            <t.Content @value='fields'>
              <Card class='kiln-planning-detail' as |c|>
                <c.Content class='kiln-planning-card-body'>
                  {{#if this.fields.length}}
                    <ul class='kiln-planning-lines'>
                      {{#each this.fields as |field|}}
                        <li data-test-kiln-settings-field>{{field.line}}</li>
                      {{/each}}
                    </ul>
                  {{else}}
                    <Empty as |e|><e.Description>No custom fields yet.</e.Description></Empty>
                  {{/if}}
                  {{#if this.isAdmin}}
                    <Form
                      @model={{this.fieldDraft}}
                      @name='new-field'
                      @validator={{this.checkField}}
                      @onSubmit={{this.addField}}
                      class='kiln-planning-form'
                      data-test-kiln-settings-form
                      as |f|
                    >
                      <f.Field @for='name' @label='Name of the field' />
                      <f.Field
                        @for='kind'
                        @control='select'
                        @label='Kind'
                        @options={{this.kinds}}
                        @storeKey={{true}}
                      />
                      <f.Field
                        @for='options'
                        @label='Options'
                        @hint='For a select field: the choices, with commas.'
                      />
                      <f.Submit>Add the field</f.Submit>
                    </Form>
                  {{/if}}
                </c.Content>
              </Card>
            </t.Content>

            <t.Content @value='templates'>
              <Card class='kiln-planning-detail' as |c|>
                <c.Content class='kiln-planning-card-body'>
                  {{#if this.templates.length}}
                    <ul class='kiln-planning-lines'>
                      {{#each this.templates as |template|}}
                        <li data-test-kiln-settings-template>{{template.line}}</li>
                      {{/each}}
                    </ul>
                    <Form
                      @model={{this.issueDraft}}
                      @name='new-issue'
                      @validator={{this.checkIssue}}
                      @onSubmit={{this.makeIssue}}
                      class='kiln-planning-form'
                      as |f|
                    >
                      <f.Field
                        @for='template'
                        @control='select'
                        @label='Template of the new issue'
                        @options={{this.templates}}
                        @optionLabel='name'
                        @storeKey={{true}}
                      />
                      <f.Field @for='title' @label='Title of the new issue' />
                      <f.Submit>Make the issue</f.Submit>
                    </Form>
                  {{else}}
                    <Empty as |e|><e.Description>No templates yet.</e.Description></Empty>
                  {{/if}}
                  {{#if this.isAdmin}}
                    <Form
                      @model={{this.templateDraft}}
                      @name='new-template'
                      @validator={{this.checkTemplate}}
                      @onSubmit={{this.addTemplate}}
                      class='kiln-planning-form'
                      data-test-kiln-settings-form
                      as |f|
                    >
                      <f.Field @for='name' @label='Name of the template' />
                      <f.Field
                        @for='type'
                        @control='select'
                        @label='Type of the template'
                        @options={{this.types}}
                        @storeKey={{true}}
                      />
                      <f.Field @for='title' @label='Title of a new issue' />
                      <f.Submit>Add the template</f.Submit>
                    </Form>
                  {{/if}}
                </c.Content>
              </Card>
            </t.Content>

            <t.Content @value='rules'>
              <Card class='kiln-planning-detail' as |c|>
                <c.Content class='kiln-planning-card-body'>
                  {{#if this.rules.length}}
                    <ul class='kiln-planning-lines'>
                      {{#each this.rules as |rule|}}
                        <li data-test-kiln-settings-rule>{{rule.line}}</li>
                      {{/each}}
                    </ul>
                  {{else}}
                    <Empty as |e|><e.Description>No rules yet.</e.Description></Empty>
                  {{/if}}
                  {{#if this.isAdmin}}
                    <Form
                      @model={{this.ruleDraft}}
                      @name='new-rule'
                      @validator={{this.checkRule}}
                      @onSubmit={{this.addRule}}
                      class='kiln-planning-form'
                      data-test-kiln-settings-form
                      as |f|
                    >
                      <f.Field @for='name' @label='Name of the rule' />
                      <f.Field
                        @for='state'
                        @control='select'
                        @label='When an issue moves to'
                        @options={{this.workflow}}
                        @storeKey={{true}}
                      />
                      <f.Field
                        @for='field'
                        @control='select'
                        @label='Set the field'
                        @options={{this.ruleFields}}
                        @storeKey={{true}}
                      />
                      <f.Field
                        @for='value'
                        @label='To the value'
                        @hint='A login, a priority, a label, or the ID of a type.'
                      />
                      <f.Submit>Add the rule</f.Submit>
                    </Form>
                  {{/if}}
                </c.Content>
              </Card>
            </t.Content>
          </Tabs>
        {{/if}}
      </section>
    </div>
  </template>
}
