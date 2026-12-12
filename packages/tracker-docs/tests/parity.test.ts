// The parity rows of step 10 (Kiln Tracker WI-26, FR-29): issue types, custom fields,
// templates, automation rules and team roles in the team document. They run on Yjs (DEC-12).
import { describe, expect, it } from 'vitest'
import { yjsEngine } from '@dovetail-ts/crdt-yjs'
import type { DocHandle } from '@dovetail-ts/crdt'
import {
  ActorKind,
  checkFieldValue,
  checkUpdate,
  customFields,
  DocProblem,
  DocRefused,
  FieldKind,
  fieldFilters,
  fieldValues,
  filterByFields,
  IssueColumn,
  IssueDimension,
  issueRows,
  issueTypes,
  NO_FILTERS,
  Priority,
  roleOf,
  RuleField,
  rules,
  runRules,
  savedViews,
  TeamDoc,
  TeamRole,
  templates,
  ViewLayout,
  type Author,
} from '@kiln/tracker-docs'

const engine = yjsEngine({ now: () => 0 })
const person = (id: string, at = 1000): Author => ({
  actor: { kind: ActorKind.Person, id },
  at,
  origin: id,
})
const ana = person('ana')
const bo = person('bo')

/** A team with ana as an admin and gus as a guest. */
function team(): TeamDoc {
  const doc = new TeamDoc(engine.create())
  doc.createTeam({ name: 'Kiln' }, ana)
  doc.setRole('ana', TeamRole.Admin)
  doc.setRole('gus', TeamRole.Guest)
  return doc
}

function updateOf(of: DocHandle, change: (doc: TeamDoc) => void): Uint8Array {
  const copy = engine.load(of.snapshot())
  const before = copy.encodeStateVector()
  change(new TeamDoc(copy))
  return copy.encodeUpdate(before)
}

const refusal = (write: () => unknown) => {
  try {
    write()
  } catch (error) {
    if (error instanceof DocRefused) return error.problems.map(p => p.problem)
    throw error
  }
  return []
}

describe('team roles (FR-29)', () => {
  it('gives a member with no role the role Member, and reads the roles of the server', () => {
    const doc = team()
    expect([roleOf(doc, 'ana'), roleOf(doc, 'gus'), roleOf(doc, 'bo')]).toEqual([
      TeamRole.Admin,
      TeamRole.Guest,
      TeamRole.Member,
    ])
  })

  it('lets only the server write a role', () => {
    const doc = team()
    const update = updateOf(doc.doc, copy => copy.doc.map('roles').set('bo', 'admin'))
    expect(checkUpdate(doc.doc, update, bo.actor).map(p => p.problem)).toEqual([
      DocProblem.ServerOnly,
    ])
  })

  it('refuses each write of a guest: a guest reads only', () => {
    const doc = team()
    expect(new Set(refusal(() => doc.createIssue({ title: 'A' }, person('gus'))))).toEqual(
      new Set([DocProblem.ReadOnly]),
    )
    const id = crypto.randomUUID()
    const update = updateOf(doc.doc, copy => copy.doc.map('issues').set(`${id}/title`, 'A'))
    expect(checkUpdate(doc.doc, update, person('gus').actor).map(p => p.problem)).toEqual([
      DocProblem.ReadOnly,
    ])
  })

  it('lets a guest mark its own inbox read and follow an issue, as a reader does', () => {
    const doc = team()
    const id = doc.createIssue({ title: 'A' }, ana)
    const gus = person('gus')
    expect(refusal(() => doc.markRead(gus))).toEqual([])
    expect(refusal(() => doc.subscribe(id, gus))).toEqual([])
    expect(refusal(() => doc.unsubscribe(id, gus))).toEqual([])
    // A guest still marks nothing for another person.
    const update = updateOf(doc.doc, copy => copy.doc.map('inbox').set('bo', 2000))
    expect(checkUpdate(doc.doc, update, gus.actor).map(p => p.problem)).not.toEqual([])
  })
})

describe('issue types, custom fields and templates (FR-29)', () => {
  it('lets an admin define them, and refuses a member', () => {
    const doc = team()
    const bug = doc.defineType({ name: 'Bug' }, ana)
    const customer = doc.defineField({ name: 'Customer', kind: FieldKind.Text, options: [] }, ana)
    expect(customFields(doc).map(f => [f.id, f.kind])).toEqual([[customer, FieldKind.Text]])
    expect(issueTypes(doc).map(t => [t.id, t.name])).toEqual([[bug, 'Bug']])
    expect(refusal(() => doc.defineType({ name: 'Chore' }, bo))).toEqual([DocProblem.AdminOnly])
    expect(
      refusal(() => doc.defineField({ name: 'X', kind: FieldKind.Number, options: [] }, bo)),
    ).toEqual([DocProblem.AdminOnly])
  })

  it('refuses a select field with no option, and a field with no name', () => {
    const doc = team()
    expect(
      refusal(() => doc.defineField({ name: 'Size', kind: FieldKind.Select, options: [] }, ana)),
    ).toEqual([DocProblem.BadValue])
    expect(
      refusal(() => doc.defineField({ name: ' ', kind: FieldKind.Text, options: [] }, ana)),
    ).toEqual([DocProblem.BadValue])
  })

  it('checks the value of a custom field by its kind', () => {
    const select = { kind: FieldKind.Select, options: ['S', 'M'] }
    expect(checkFieldValue(select, 'M')).toBe(true)
    expect(checkFieldValue(select, 'XL')).toBe(false)
    expect(checkFieldValue({ kind: FieldKind.Number, options: [] }, 3)).toBe(true)
    expect(checkFieldValue({ kind: FieldKind.Number, options: [] }, '3')).toBe(false)
    expect(checkFieldValue({ kind: FieldKind.Date, options: [] }, '2026-12-07')).toBe(true)
    expect(checkFieldValue({ kind: FieldKind.Date, options: [] }, '7 Dec')).toBe(false)
    expect(checkFieldValue({ kind: FieldKind.Url, options: [] }, 'https://a.test')).toBe(true)
    expect(checkFieldValue({ kind: FieldKind.Url, options: [] }, 'javascript:alert(1)')).toBe(false)
    expect(checkFieldValue({ kind: FieldKind.Text, options: [] }, 'Acme')).toBe(true)
    expect(checkFieldValue({ kind: FieldKind.Text, options: [] }, '')).toBe(false)
  })

  it('lets a member fill a custom field, refuses a bad value, and the server refuses it too', () => {
    const doc = team()
    const size = doc.defineField({ name: 'Size', kind: FieldKind.Select, options: ['S', 'M'] }, ana)
    const issue = doc.createIssue({ title: 'Fix the login' }, bo)
    doc.setValue(issue, size, 'M', bo)
    expect(fieldValues(doc, issue)).toEqual(new Map([[size, 'M']]))
    expect(refusal(() => doc.setValue(issue, size, 'XL', bo))).toEqual([DocProblem.BadValue])
    const bad = updateOf(doc.doc, copy => copy.doc.map('values').set(`${issue}/${size}`, 'XL'))
    expect(checkUpdate(doc.doc, bad, bo.actor).map(p => p.problem)).toEqual([DocProblem.BadValue])
    doc.setValue(issue, size, null, bo)
    expect(fieldValues(doc, issue)).toEqual(new Map())
  })

  it('refuses a value of a field that the team does not have', () => {
    const doc = team()
    const issue = doc.createIssue({ title: 'A' }, bo)
    expect(refusal(() => doc.setValue(issue, crypto.randomUUID(), 'x', bo))).toEqual([
      DocProblem.BadValue,
    ])
  })

  it('gives an issue a type of the team only', () => {
    const doc = team()
    const bug = doc.defineType({ name: 'Bug' }, ana)
    const issue = doc.createIssue({ title: 'A' }, bo)
    doc.set(issue, 'type', bug, bo)
    expect(doc.issue(issue)?.type).toBe(bug)
    expect(refusal(() => doc.set(issue, 'type', crypto.randomUUID(), bo))).toEqual([
      DocProblem.BadValue,
    ])
  })

  it('makes a new issue from a template', () => {
    const doc = team()
    const bug = doc.defineType({ name: 'Bug' }, ana)
    const template = doc.saveTemplate(
      { name: 'Bug report', type: bug, title: 'Bug: ', priority: Priority.High, labels: ['bug'] },
      ana,
    )
    expect(templates(doc).map(t => t.name)).toEqual(['Bug report'])
    const id = doc.createFromTemplate(template, 'Bug: the login fails', bo)
    const issue = doc.issue(id)!
    expect([issue.title, issue.type, issue.priority, issue.labels]).toEqual([
      'Bug: the login fails',
      bug,
      Priority.High,
      ['bug'],
    ])
  })
})

describe('custom fields in a view (FR-29)', () => {
  it('filters the rows on a custom field, and a saved view keeps the filter', () => {
    const doc = team()
    const size = doc.defineField({ name: 'Size', kind: FieldKind.Select, options: ['S', 'M'] }, ana)
    const a = doc.createIssue({ title: 'A' }, bo)
    const b = doc.createIssue({ title: 'B' }, bo)
    doc.setValue(a, size, 'S', bo)
    doc.setValue(b, size, 'M', bo)
    const filters = fieldFilters([`${size}=M`])
    expect(filterByFields(doc, issueRows(doc), filters).map(row => row.id)).toEqual([b])
    expect(filterByFields(doc, issueRows(doc), new Map()).length).toBe(2)
    doc.saveView(
      {
        name: 'Medium',
        owner: null,
        layout: ViewLayout.List,
        group: IssueDimension.State,
        swimlanes: null,
        columns: [IssueColumn.Estimate],
        filters: NO_FILTERS,
        fields: [`${size}=M`],
      },
      bo,
    )
    expect(savedViews(doc, 'bo').map(view => view.fields)).toEqual([[`${size}=M`]])
  })

  it('still reads a view that was saved before the custom fields', () => {
    const doc = team()
    const id = crypto.randomUUID()
    doc.doc.map('views').set(id, {
      name: 'Old',
      owner: null,
      layout: 'list',
      group: 'state',
      swimlanes: null,
      columns: [],
      filters: { state: [], assignee: [], priority: [], project: [], cycle: [] },
      by: 'bo',
      at: 1,
    })
    expect(savedViews(doc, 'bo').map(view => [view.name, view.fields])).toEqual([['Old', []]])
  })
})

describe('automation rules (FR-29)', () => {
  it('sets a field when an issue moves to the state of a rule, one time for each move', () => {
    const doc = team()
    doc.saveRule(
      { name: 'Review goes to ana', state: 'review', field: RuleField.Assignee, value: 'ana' },
      ana,
    )
    expect(rules(doc).map(rule => rule.name)).toEqual(['Review goes to ana'])
    const issue = doc.createIssue(
      { title: 'A', state: 'started', estimate: { min: 1, median: 2, max: 3 } },
      person('bo', 2000),
    )
    expect(runRules(doc, 3000)).toBe(0)
    doc.move(issue, 'review', person('bo', 4000))
    expect(runRules(doc, 5000)).toBe(1)
    expect(doc.issue(issue)?.assignee).toBe('ana')
    // A person changes the assignee again: the rule does not run again for the same move.
    doc.set(issue, 'assignee', 'bo', bo)
    expect(runRules(doc, 6000)).toBe(0)
    expect(doc.issue(issue)?.assignee).toBe('bo')
  })

  it('adds a label, and does not run for the moves before the rule', () => {
    const doc = team()
    const issue = doc.createIssue(
      { title: 'A', state: 'started', estimate: { min: 1, median: 2, max: 3 } },
      person('bo', 500),
    )
    doc.move(issue, 'review', person('bo', 600))
    doc.saveRule(
      { name: 'Label', state: 'review', field: RuleField.Label, value: 'needs-qa' },
      person('ana', 1000),
    )
    expect(runRules(doc, 2000)).toBe(0)
    doc.move(issue, 'started', person('bo', 3000))
    doc.move(issue, 'review', person('bo', 4000))
    expect(runRules(doc, 5000)).toBe(1)
    expect(doc.issue(issue)?.labels).toEqual(['needs-qa'])
  })

  it('refuses a rule on an unknown state, and a rule that sets the state', () => {
    const doc = team()
    expect(
      refusal(() =>
        doc.saveRule({ name: 'R', state: 'nope', field: RuleField.Assignee, value: 'a' }, ana),
      ),
    ).toEqual([DocProblem.BadValue])
    expect(RuleField.values.map(f => f.value)).not.toContain('state')
  })
})
