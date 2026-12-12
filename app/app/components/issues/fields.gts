import Component from '@glimmer/component'
import type Owner from '@ember/owner'
import { service } from '@ember/service'
import { Form, type ErrorMap } from '@ember-formwright/ember'
import '@ember-formwright/ember/theme.css'
import {
  checkFieldValue,
  customFields,
  FieldKind,
  fieldValues,
  issueTypes,
  type CustomField,
  type IssueRow,
} from '@kiln/tracker-docs'
import type TrackerService from 'kiln/services/tracker'

/** The draft of the form: the type and the value of each custom field, by field ID. */
interface FieldsDraft {
  type: string | null
  /** Unknown: the fields come from the team, so each path takes the control of its kind. */
  values: Record<string, unknown>
}

/** The Formwright control of each kind of field. */
type Control = 'input' | 'number' | 'date' | 'select' | 'url'
const CONTROL: ReadonlyMap<FieldKind, Control> = new Map<FieldKind, Control>([
  [FieldKind.Text, 'input'],
  [FieldKind.Number, 'number'],
  [FieldKind.Date, 'date'],
  [FieldKind.Select, 'select'],
  [FieldKind.Url, 'url'],
])

/** What a bad value of each kind needs, in the words of the form. */
const NEEDS: ReadonlyMap<FieldKind, string> = new Map<FieldKind, string>([
  [FieldKind.Text, 'has 1 to 500 characters.'],
  [FieldKind.Number, 'needs a number.'],
  [FieldKind.Date, 'needs a date.'],
  [FieldKind.Select, 'needs one of its options.'],
  [FieldKind.Url, 'needs an https link.'],
])

const isEmpty = (value: unknown) => value === null || value === undefined || value === ''

interface Signature {
  Args: { row: IssueRow }
}

/**
 * The type and the custom fields of an issue (Kiln Tracker WI-26, FR-29), as a Formwright form
 * in the issue panel. The form checks each value with `checkFieldValue` of @kiln/tracker-docs,
 * the same check that the team document and the server use. An empty value removes the value.
 */
export default class IssueFields extends Component<Signature> {
  @service declare tracker: TrackerService

  /**
   * The draft of the issue. The panel makes a new form for each issue (`key` of its `each`), so
   * the draft is for one issue only, and a change of the team does not reset what the person typed.
   */
  readonly draft: FieldsDraft

  constructor(owner: Owner, args: Signature['Args']) {
    super(owner, args)
    const team = this.tracker.team!
    const values = fieldValues(team, args.row.id)
    this.draft = {
      type: team.issue(args.row.id)?.type ?? null,
      values: Object.fromEntries(customFields(team).map(f => [f.id, values.get(f.id) ?? null])),
    }
  }

  get team() {
    void this.tracker.revision
    return this.tracker.team!
  }

  get types() {
    return issueTypes(this.team)
  }

  get fields(): (CustomField & { path: `values.${string}`; control: Control })[] {
    return customFields(this.team).map(field => ({
      ...field,
      path: `values.${field.id}` as const,
      control: CONTROL.get(field.kind) ?? 'input',
    }))
  }

  check = (draft: FieldsDraft): ErrorMap => {
    const errors: Record<string, string[]> = {}
    for (const field of customFields(this.team)) {
      const value = draft.values[field.id]
      if (!isEmpty(value) && !checkFieldValue(field, value))
        errors[`values.${field.id}`] = [`${field.name} ${NEEDS.get(field.kind)}`]
    }
    return errors
  }

  save = (draft: FieldsDraft) => {
    const id = this.args.row.id
    this.tracker.change(`the fields of ${this.args.row.display}`, (team, author) => {
      const issue = team.issue(id)
      if (issue && issue.type !== draft.type) team.set(id, 'type', draft.type, author)
      const now = fieldValues(team, id)
      for (const field of customFields(team)) {
        const value = draft.values[field.id]
        const next = isEmpty(value) ? null : (value as string | number)
        if ((now.get(field.id) ?? null) !== next) team.setValue(id, field.id, next, author)
      }
    })
  }

  <template>
    <section
      aria-label='Fields'
      class='kiln-issue-fields kiln-fw'
      data-test-kiln-issue-custom-fields
    >
      <h3 class='kiln-label'>Fields</h3>
      <Form
        @model={{this.draft}}
        @name='issue-fields'
        @validator={{this.check}}
        @onSubmit={{this.save}}
        as |f|
      >
        <f.Field
          @for='type'
          @control='select'
          @label='Type'
          @options={{this.types}}
          @storeKey={{true}}
          @placeholder='No type'
        />
        {{#each this.fields as |field|}}
          <f.Field
            @for={{field.path}}
            @control={{field.control}}
            @label={{field.name}}
            @options={{field.options}}
          />
        {{/each}}
        <f.Submit>Save the fields</f.Submit>
      </Form>
    </section>
  </template>
}
