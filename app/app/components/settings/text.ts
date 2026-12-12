// The words of the settings of a team (Kiln Tracker WI-26). The pure reads are in
// @kiln/tracker-docs: this file only gives the lines that the page shows.
import {
  Priority,
  RuleField,
  type CustomField,
  type IssueType,
  type Rule,
  type Template,
  type WorkflowState,
} from '@kiln/tracker-docs'

/** "Size · Select · S, M", or "Customer · Text". */
export function fieldLine(field: CustomField): string {
  const parts = [field.name, field.kind.label]
  if (field.options.length > 0) parts.push(field.options.join(', '))
  return parts.join(' · ')
}

/** "Bug report · Bug · Bug:", with "No type" for a template with no type. */
export function templateLine(template: Template, types: readonly IssueType[]): string {
  const type = types.find(t => t.id === template.type)?.name ?? 'No type'
  return [template.name, type, template.title].join(' · ')
}

/** "<name> · When an issue moves to In review, set the assignee to joegaudet". */
export function ruleLine(rule: Rule, workflow: readonly WorkflowState[]): string {
  const state = workflow.find(s => s.id === rule.state)?.name ?? rule.state
  return `${rule.name} · When an issue moves to ${state}, ${actionOf(rule)}`
}

function actionOf(rule: Rule): string {
  switch (rule.field) {
    case RuleField.Label:
      return `add the label ${rule.value ?? ''}`
    case RuleField.Priority:
      return `set the priority to ${Priority.valueFor(rule.value ?? '')?.label ?? rule.value}`
    case RuleField.Assignee:
      return rule.value === null ? 'remove the assignee' : `set the assignee to ${rule.value}`
    default:
      return rule.value === null ? 'remove the type' : 'set the type'
  }
}
