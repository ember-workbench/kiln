// The parity rows of step 10 (Kiln Tracker WI-26, FR-29): issue types, custom fields, templates,
// automation rules and team roles. The team document has one map for each, and each fact is one
// key (DEC-10):
//
//   types      <type id>                       an issue type of the team (admins)
//   fields     <field id>                      a custom field and its kind (admins)
//   templates  <template id>                   a template of a new issue (admins)
//   rules      <rule id>                       "when an issue moves to a state, set a field" (admins)
//   values     <issue id>/<field id>           the value of a custom field on an issue
//   roles      <login>                         the role of a person in the team (the server only)
//   fired      <rule id>/<issue id>/<event id> a rule ran for one change of state (the server only)
//
// The checks here are pure, so `checkChange` (schema.ts) and the form of the app use the same
// rules. This file imports no value from schema.ts, so the two files do not load in a loop.
import type { JsonValue } from '@dovetail-ts/crdt'
import { defineValue, list, num, orNull, readValue, text, type ValueClass } from '@kiln/github'
import { DocProblem, FieldKind, Priority, RuleField, TeamRole, ActorKind } from './enums.ts'
import type { IssueRow } from './views.ts'
import type { Author, TeamDoc } from './team-doc.ts'
import type { MapName } from './schema.ts'

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const isId = (raw: unknown): raw is string => typeof raw === 'string' && ID.test(raw)
const DATE = /^\d{4}-\d{2}-\d{2}$/

/** The longest name of a type, a field, a template or a rule, and of a text value. */
export const SETTING_NAME_MAX = 80
export const VALUE_MAX = 500

const isName = (raw: unknown): raw is string =>
  typeof raw === 'string' && raw.trim().length > 0 && raw.length <= SETTING_NAME_MAX

function readOr<W>(cls: ValueClass<W>, raw: unknown): W | undefined {
  try {
    return readValue(cls, raw).value as W
  } catch {
    return undefined
  }
}

/* The values ------------------------------------------------------------------------------- */

export interface IssueTypeWire {
  name: string
  by: string
  at: number
}
const IssueTypeValue = defineValue<IssueTypeWire>('tracker-issue-type', {
  name: text(),
  by: text(),
  at: num(),
})

export interface CustomFieldWire {
  name: string
  kind: string
  /** The choices of a select field. Empty for the other kinds. */
  options: string[]
  by: string
  at: number
}
const CustomFieldValue = defineValue<CustomFieldWire>('tracker-custom-field', {
  name: text(),
  kind: text(),
  options: list(text()),
  by: text(),
  at: num(),
})

export interface TemplateWire {
  name: string
  type: string | null
  title: string
  priority: string
  labels: string[]
  by: string
  at: number
}
const TemplateValue = defineValue<TemplateWire>('tracker-template', {
  name: text(),
  type: orNull(text()),
  title: text(),
  priority: text(),
  labels: list(text()),
  by: text(),
  at: num(),
})

export interface RuleWire {
  name: string
  /** The ID of a state of the workflow. */
  state: string
  field: string
  value: string | null
  by: string
  at: number
}
const RuleValue = defineValue<RuleWire>('tracker-rule', {
  name: text(),
  state: text(),
  field: text(),
  value: orNull(text()),
  by: text(),
  at: num(),
})

/** A custom field, as the form and the check of a value read it. */
export interface FieldShape {
  kind: FieldKind
  options: readonly string[]
}

function isHttps(raw: unknown): boolean {
  try {
    return typeof raw === 'string' && new URL(raw).protocol === 'https:'
  } catch {
    return false
  }
}

const isDay = (raw: unknown) =>
  typeof raw === 'string' && DATE.test(raw) && !Number.isNaN(Date.parse(raw))

/** True when `raw` is a good value of a field of this kind. */
export function checkFieldValue(field: FieldShape, raw: unknown): boolean {
  switch (field.kind) {
    case FieldKind.Number:
      return typeof raw === 'number' && Number.isFinite(raw)
    case FieldKind.Date:
      return isDay(raw)
    case FieldKind.Select:
      return typeof raw === 'string' && field.options.includes(raw)
    case FieldKind.Url:
      return isHttps(raw)
    default:
      return typeof raw === 'string' && raw.trim().length > 0 && raw.length <= VALUE_MAX
  }
}

/** A select field has one option or more, each one different. Another kind has none. */
function optionsOk(kind: FieldKind, options: readonly string[]): boolean {
  if (kind !== FieldKind.Select) return options.length === 0
  return options.length > 0 && options.every(isName) && new Set(options).size === options.length
}

/** The custom field of a raw entry, or undefined. */
export function readField(raw: unknown): (FieldShape & { name: string }) | undefined {
  const read = readOr(CustomFieldValue, raw)
  const kind = read && FieldKind.valueFor(read.kind)
  if (!read || !kind || !isName(read.name)) return undefined
  const { name, options } = read
  return optionsOk(kind, options) ? { name, kind, options } : undefined
}

/** The role of `login` in the view of the document. No role is a member. */
export function roleIn(view: (map: 'roles', key: string) => unknown, login: string): TeamRole {
  const raw = view('roles', login)
  return (typeof raw === 'string' && TeamRole.valueFor(raw)) || TeamRole.Member
}

// The view of `checkChange`, with the map names as text, so this file needs no import of MAPS.
type View = (map: never, key: string) => JsonValue | undefined
const at = (view: View, map: string, key: string) =>
  (view as (m: string, k: string) => JsonValue | undefined)(map, key)

function checkType(raw: unknown): boolean {
  const read = readOr(IssueTypeValue, raw)
  return read !== undefined && isName(read.name)
}

function checkTemplate(raw: unknown, view: View): boolean {
  const read = readOr(TemplateValue, raw)
  if (!read || !isName(read.name) || read.title.length > 200) return false
  return (
    (read.type === null || at(view, 'types', read.type) !== undefined) &&
    Priority.valueFor(read.priority) !== undefined &&
    read.labels.every(label => label.length > 0)
  )
}

function checkRule(raw: unknown, view: View): boolean {
  const read = readOr(RuleValue, raw)
  if (!read || !isName(read.name)) return false
  const workflow = at(view, 'team', 'workflow')
  const states = Array.isArray(workflow)
    ? workflow.map(state => (state as { id?: unknown }).id)
    : DEFAULT_STATE_IDS
  if (!states.includes(read.state)) return false
  return ruleValueOk(RuleField.valueFor(read.field), read.value, view)
}

/** True when `raw` is a good entry of a map of the settings: types, fields, templates, rules. */
export function checkSetting(map: SettingMap, raw: unknown, view: View): boolean {
  switch (map) {
    case 'types':
      return checkType(raw)
    case 'fields':
      return readField(raw) !== undefined
    case 'templates':
      return checkTemplate(raw, view)
    case 'rules':
      return checkRule(raw, view)
  }
}

/** The IDs of the default workflow (schema.ts), for a team with no workflow key. */
const DEFAULT_STATE_IDS: readonly string[] = [
  'triage',
  'backlog',
  'todo',
  'started',
  'review',
  'done',
  'in-release',
  'live',
  'canceled',
]

/** True when the value of a rule fits its field. A priority and a label need a value. */
function ruleValueOk(field: RuleField | undefined, value: string | null, view: View): boolean {
  if (value === null) return field === RuleField.Assignee || field === RuleField.Type
  switch (field) {
    case RuleField.Assignee:
    case RuleField.Label:
      return value.length > 0
    case RuleField.Priority:
      return Priority.valueFor(value) !== undefined
    case RuleField.Type:
      return isId(value) && at(view, 'types', value) !== undefined
    default:
      return false
  }
}

export const SETTING_MAPS = ['types', 'fields', 'templates', 'rules'] as const
export type SettingMap = (typeof SETTING_MAPS)[number]
export const isSettingMap = (map: string): map is SettingMap =>
  (SETTING_MAPS as readonly string[]).includes(map)

/** The author of a setting entry, or undefined. */
export function settingAuthor(raw: unknown): string | undefined {
  return raw !== null && typeof raw === 'object' && typeof (raw as { by?: unknown }).by === 'string'
    ? (raw as { by: string }).by
    : undefined
}

/** One change of a parity map, with who sends it. `server` is true for the server. */
export interface ParityChange {
  map: string
  key: string
  after: JsonValue | undefined
  actor: { kind: ActorKind; id: string }
  server: boolean
}

/** The problem of a change of the parity maps, or null. */
export function checkParityChange(change: ParityChange, view: View): DocProblem | null {
  const { map, server } = change
  if (map === 'roles' || map === 'fired')
    return server ? checkServerEntry(change) : DocProblem.ServerOnly
  if (isSettingMap(map)) return checkSettingChange(map, change, view)
  return checkValueChange(change, view)
}

/** A role, or the mark of a rule that ran. */
function checkServerEntry({ map, key, after }: ParityChange): DocProblem | null {
  const isGood = map === 'roles' ? isRole : isFired(key) && isNumber
  if (!isGood) return DocProblem.BadValue
  return after === undefined || isGood(after) ? null : DocProblem.BadValue
}

const isRole = (raw: unknown) => typeof raw === 'string' && TeamRole.valueFor(raw) !== undefined
const isNumber = (raw: unknown) => typeof raw === 'number'

/** True for the key `<rule id>/<issue id>/<event id>`. */
function isFired(key: string): boolean {
  const [rule, issue, event, ...rest] = key.split('/')
  return isId(rule) && isId(issue) && Boolean(event) && rest.length === 0
}

/** A type, a field, a template or a rule: of the admins, in their own name. */
function checkSettingChange(map: SettingMap, change: ParityChange, view: View) {
  const { key, after, actor, server } = change
  if (!server && roleIn((m, k) => at(view, m, k), actor.id) !== TeamRole.Admin)
    return DocProblem.AdminOnly
  if (!isId(key)) return DocProblem.NotAnId
  if (after === undefined) return null
  if (!checkSetting(map, after, view)) return DocProblem.BadValue
  return server || settingAuthor(after) === actor.id ? null : DocProblem.NotYou
}

/** The value of a custom field on an issue: `<issue id>/<field id>`. */
function checkValueChange({ key, after }: ParityChange, view: View): DocProblem | null {
  const [issue, field, ...rest] = key.split('/')
  if (!isId(issue) || !isId(field)) return DocProblem.NotAnId
  if (rest.length > 0) return DocProblem.BadValue
  if (after === undefined) return null
  const shape = readField(at(view, 'fields', field))
  return shape && checkFieldValue(shape, after) ? null : DocProblem.BadValue
}

/* The readers ------------------------------------------------------------------------------ */

export interface IssueType {
  id: string
  name: string
}

export interface CustomField extends FieldShape {
  id: string
  name: string
}

export interface Template {
  id: string
  name: string
  type: string | null
  title: string
  priority: Priority
  labels: readonly string[]
}

export interface Rule {
  id: string
  name: string
  state: string
  field: RuleField
  value: string | null
  at: number
}

const byName = <T extends { name: string; id: string }>(a: T, b: T) =>
  a.name.localeCompare(b.name) || (a.id < b.id ? -1 : 1)

function entries<T>(doc: TeamDoc, map: SettingMap, read: (raw: unknown) => T | undefined) {
  return doc.doc
    .map(map)
    .entries()
    .flatMap(([id, raw]) => {
      const value =
        isId(id) &&
        checkSetting(map, raw, ((m: MapName, k: string) => doc.doc.map(m).get(k)) as View)
      const found = value ? read(raw) : undefined
      return found === undefined ? [] : [{ id, value: found }]
    })
}

/** The issue types of the team, by name. */
export function issueTypes(doc: TeamDoc): IssueType[] {
  return entries(doc, 'types', raw => readOr(IssueTypeValue, raw))
    .map(({ id, value }) => ({ id, name: value.name }))
    .sort(byName)
}

/** The custom fields of the team, by name. */
export function customFields(doc: TeamDoc): CustomField[] {
  return entries(doc, 'fields', readField)
    .map(({ id, value }) => ({
      id,
      name: value.name,
      kind: value.kind,
      options: [...value.options],
    }))
    .sort(byName)
}

/** The templates of the team, by name. */
export function templates(doc: TeamDoc): Template[] {
  return entries(doc, 'templates', raw => readOr(TemplateValue, raw))
    .map(({ id, value: t }) => ({
      id,
      name: t.name,
      type: t.type,
      title: t.title,
      priority: Priority.valueFor(t.priority)!,
      labels: [...t.labels],
    }))
    .sort(byName)
}

/** The rules of the team, by name. */
export function rules(doc: TeamDoc): Rule[] {
  return entries(doc, 'rules', raw => readOr(RuleValue, raw))
    .map(({ id, value: r }) => ({
      id,
      name: r.name,
      state: r.state,
      field: RuleField.valueFor(r.field)!,
      value: r.value,
      at: r.at,
    }))
    .sort(byName)
}

/** The values of the custom fields of an issue, by field ID. A bad value is not in the map. */
export function fieldValues(doc: TeamDoc, issue: string): Map<string, string | number> {
  const values = new Map<string, string | number>()
  const fields = doc.doc.map('fields')
  for (const [key, raw] of doc.doc.map('values').entries()) {
    const [id, field] = key.split('/')
    if (id !== issue || field === undefined) continue
    const shape = readField(fields.get(field))
    if (shape && checkFieldValue(shape, raw)) values.set(field, raw as string | number)
  }
  return values
}

/** The role of `login` in the team. No role is a member. */
export function roleOf(doc: TeamDoc, login: string): TeamRole {
  return roleIn((map, key) => doc.doc.map(map).get(key), login)
}

/* The filters of a view on custom fields --------------------------------------------------- */

/** The filters `<field id>=<value>` of a view, by field ID. */
export function fieldFilters(list: readonly string[]): Map<string, string[]> {
  const filters = new Map<string, string[]>()
  for (const item of list) {
    const at = item.indexOf('=')
    if (at <= 0) continue
    const field = item.slice(0, at)
    filters.set(field, [...(filters.get(field) ?? []), item.slice(at + 1)])
  }
  return filters
}

/** The rows whose custom fields have one of the values of each filter. */
export function filterByFields(
  doc: TeamDoc,
  rows: readonly IssueRow[],
  filters: ReadonlyMap<string, readonly string[]>,
): IssueRow[] {
  if (filters.size === 0) return [...rows]
  return rows.filter(row => {
    const values = fieldValues(doc, row.id)
    return [...filters].every(([field, wanted]) => {
      const value = values.get(field)
      return value !== undefined && wanted.includes(String(value))
    })
  })
}

/* The automation rules --------------------------------------------------------------------- */

/** The author of the writes of a rule: the server. */
const automation = (at: number): Author => ({
  actor: { kind: ActorKind.Server, id: 'kiln' },
  at,
  origin: 'kiln:server',
})

/**
 * Runs each rule for each change of state to its state after the rule was saved, one time for
 * each change (the map `fired`). The server runs it in the pass of the room. A rule sets no
 * state, so a rule does not start another rule. Gives the count of the rules that ran.
 */
export function runRules(doc: TeamDoc, at: number): number {
  const all = rules(doc)
  if (all.length === 0) return 0
  const fired = doc.doc.map('fired')
  const author = automation(at)
  let count = 0
  for (const change of doc.history()) {
    for (const rule of all) {
      const key = `${rule.id}/${change.issue}/${change.event}`
      if (change.to !== rule.state || change.at < rule.at || fired.get(key) !== undefined) continue
      const issue = doc.issue(change.issue)
      if (issue) doc.applyRule(issue, rule, author)
      doc.markFired(key, at)
      count++
    }
  }
  return count
}
