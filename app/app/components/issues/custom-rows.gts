import Component from '@glimmer/component'
import { service } from '@ember/service'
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
import type { Part, Values } from './inline-edit.gts'
import { EditRow } from './panel-parts.gts'

/** What a bad value of each kind needs, in the words of the field. */
const NEEDS: ReadonlyMap<FieldKind, string> = new Map<FieldKind, string>([
  [FieldKind.Text, 'has 1 to 500 characters.'],
  [FieldKind.Number, 'needs a number.'],
  [FieldKind.Date, 'needs a date.'],
  [FieldKind.Select, 'needs one of its options.'],
  [FieldKind.Url, 'needs an https link.'],
])

/** The control of each kind of field. */
function partOf(field: CustomField, value: string): Part {
  const part: Part = { name: field.name, value }
  switch (field.kind) {
    case FieldKind.Select:
      return {
        ...part,
        choices: field.options.map(option => ({ value: option, text: option })),
        blank: 'No value',
      }
    case FieldKind.Date:
      return { ...part, type: 'date' }
    case FieldKind.Url:
      return { ...part, type: 'url', placeholder: 'https://' }
    case FieldKind.Number:
      return { ...part, inputmode: 'decimal' }
    default:
      return part
  }
}

/** A row of the panel: the type, or one custom field. */
interface Row {
  id: string
  name: string
  text: string
  parts: Part[]
  save: (values: Values) => string
}

/**
 * The type and the custom fields of an issue (Kiln Tracker WI-26, FR-29), as rows of the issue
 * panel. Each value has the check of @kiln/tracker-docs, the same one that the team document and
 * the server use. An empty value removes the value.
 */
export default class CustomRows extends Component<{
  Args: { row: IssueRow; answer: (done: boolean) => string }
}> {
  @service declare tracker: TrackerService

  get rows(): Row[] {
    void this.tracker.revision
    const team = this.tracker.team!
    const { row } = this.args
    const types = issueTypes(team).map(type => ({ value: type.id, text: type.name }))
    const type = team.issue(row.id)?.type ?? ''
    const values = fieldValues(team, row.id)
    return [
      {
        id: 'type',
        name: 'Type',
        text: types.find(choice => choice.value === type)?.text ?? '',
        parts: [{ name: 'Type', value: type, choices: types, blank: 'No type' }],
        save: ({ Type }) =>
          this.args.answer(
            this.tracker.setField(row.id, 'type', Type || null, `the type of ${row.display}`),
          ),
      },
      ...customFields(team).map(field => {
        const value = String(values.get(field.id) ?? '')
        return {
          id: field.id,
          name: field.name,
          text: value,
          parts: [partOf(field, value)],
          save: (typed: Values) => this.#save(field, typed[field.name] ?? ''),
        }
      }),
    ]
  }

  #save(field: CustomField, text: string): string {
    const { row } = this.args
    const value = text === '' ? null : field.kind === FieldKind.Number ? Number(text) : text
    if (value !== null && !checkFieldValue(field, value))
      return `${field.name} ${NEEDS.get(field.kind)}`
    return this.args.answer(
      this.tracker.change(`the ${field.name} of ${row.display}`, (team, author) =>
        team.setValue(row.id, field.id, value, author),
      ),
    )
  }

  <template>
    {{#each this.rows key='id' as |row|}}
      <EditRow
        @name={{row.name}}
        @parts={{row.parts}}
        @onSave={{row.save}}
        @empty={{not row.text}}
      >{{if row.text row.text 'None'}}</EditRow>
    {{/each}}
  </template>
}
