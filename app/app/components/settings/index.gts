import ShellToolbar from 'kiln/components/shell/toolbar'
import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import { LinkTo } from '@ember/routing'
import { service } from '@ember/service'
import { Breadcrumb, Card, Empty, Tabs } from '@ember-joinery/ember'
import { type ErrorMap } from '@ember-formwright/ember'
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
import {
  FieldsList,
  NewField,
  NewIssueForm,
  NewRule,
  NewTemplate,
  NewType,
  RulesList,
  SettingsNotes,
  TemplatesList,
  TypesList,
  type FieldDraft,
  type IssueDraft,
  type RuleDraft,
  type TemplateDraft,
  type TypeDraft,
} from './forms.gts'
import { fieldLine, ruleLine, templateLine } from './text.ts'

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

          <SettingsNotes
            @adminOnly={{if this.isAdmin '' this.adminWords}}
            @error={{this.tracker.error}}
          />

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
                  <TypesList @types={{this.types}} />
                  {{#if this.isAdmin}}
                    <NewType
                      @model={{this.typeDraft}}
                      @check={{this.checkType}}
                      @onSubmit={{this.addType}}
                    />
                  {{/if}}
                </c.Content>
              </Card>
            </t.Content>

            <t.Content @value='fields'>
              <Card class='kiln-planning-detail' as |c|>
                <c.Content class='kiln-planning-card-body'>
                  <FieldsList @fields={{this.fields}} />
                  {{#if this.isAdmin}}
                    <NewField
                      @model={{this.fieldDraft}}
                      @check={{this.checkField}}
                      @onSubmit={{this.addField}}
                      @kinds={{this.kinds}}
                    />
                  {{/if}}
                </c.Content>
              </Card>
            </t.Content>

            <t.Content @value='templates'>
              <Card class='kiln-planning-detail' as |c|>
                <c.Content class='kiln-planning-card-body'>
                  {{#if this.templates.length}}
                    <TemplatesList @templates={{this.templates}} />
                    <NewIssueForm
                      @model={{this.issueDraft}}
                      @check={{this.checkIssue}}
                      @onSubmit={{this.makeIssue}}
                      @templates={{this.templates}}
                    />
                  {{else}}
                    <Empty as |e|><e.Description>No templates yet.</e.Description></Empty>
                  {{/if}}
                  {{#if this.isAdmin}}
                    <NewTemplate
                      @model={{this.templateDraft}}
                      @check={{this.checkTemplate}}
                      @onSubmit={{this.addTemplate}}
                      @types={{this.types}}
                    />
                  {{/if}}
                </c.Content>
              </Card>
            </t.Content>

            <t.Content @value='rules'>
              <Card class='kiln-planning-detail' as |c|>
                <c.Content class='kiln-planning-card-body'>
                  <RulesList @rules={{this.rules}} />
                  {{#if this.isAdmin}}
                    <NewRule
                      @model={{this.ruleDraft}}
                      @check={{this.checkRule}}
                      @onSubmit={{this.addRule}}
                      @workflow={{this.workflow}}
                      @ruleFields={{this.ruleFields}}
                    />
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
