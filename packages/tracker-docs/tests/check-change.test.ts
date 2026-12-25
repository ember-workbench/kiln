// The check of one change of the team document (Kiln Tracker WI-11): each map, each refusal, and
// what each actor may write. The forms and the server use this check.
import { describe, expect, it } from 'vitest'
import type { JsonValue } from '@dovetail-ts/crdt'
import {
  ActorKind,
  checkChange,
  DocProblem,
  SERVER_ACTOR,
  type Actor,
  type MapName,
} from '@kiln/tracker-docs'

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const [A, B, TYPE, FIELD, RULE] = [id(1), id(2), id(3), id(4), id(5)]

const ana: Actor = { kind: ActorKind.Person, id: 'ana' }
const admin: Actor = { kind: ActorKind.Person, id: 'root' }
const guest: Actor = { kind: ActorKind.Person, id: 'gil' }
const agent: Actor = { kind: ActorKind.Agent, id: 'claude' }
const linear: Actor = { kind: ActorKind.Linear, id: 'linear' }
const github: Actor = { kind: ActorKind.GitHub, id: 'github' }

/** The document after the change, by `<map>/<key>`. */
const DOC: Record<string, JsonValue> = {
  'roles/root': 'admin',
  'roles/gil': 'guest',
  [`types/${TYPE}`]: { name: 'Bug', by: 'root', at: 1 },
  [`fields/${FIELD}`]: { name: 'Size', kind: 'number', options: [], by: 'root', at: 1 },
}

/** The problem of the change of `map/key` from `before` to `after`, by `actor`. */
function check(
  map: MapName,
  key: string,
  after: JsonValue | undefined,
  { actor = ana, before, doc = {} }: { actor?: Actor; before?: JsonValue; doc?: typeof DOC } = {},
) {
  const all = { ...DOC, ...doc }
  return checkChange({ map, key, before, after }, (m, k) => all[`${m}/${k}`], actor)
}

describe('the map team', () => {
  it('takes the settings that Kiln knows, and no other name', () => {
    expect(check('team', 'name', 'Kiln')).toBeNull()
    expect(check('team', 'name', undefined)).toBeNull()
    expect(check('team', 'name', '')).toBe(DocProblem.BadValue)
    expect(check('team', 'color', 'red')).toBe(DocProblem.BadValue)
  })

  it('refuses a name that each object has, such as constructor', () => {
    for (const key of ['constructor', 'toString', 'valueOf', 'hasOwnProperty'])
      expect(check('team', key, { a: 1 }), key).toBe(DocProblem.BadValue)
  })
})

const at = 1000
const own = { by: 'ana', at }

describe('who may write', () => {
  it('keeps the key, the backing and the aliases for the server', () => {
    expect(check('team', 'key', 'KLN')).toBe(DocProblem.ServerOnly)
    expect(check('team', 'backing', 'linear')).toBe(DocProblem.ServerOnly)
    expect(check('team', 'key', 'KLN', { actor: SERVER_ACTOR })).toBeNull()
    expect(check('aliases', 'ENG-1', A)).toBe(DocProblem.ServerOnly)
    expect(check('issues', `${A}/key`, 'KLN-1')).toBe(DocProblem.ServerOnly)
    expect(check('issues', `${A}/key`, 'KLN-1', { actor: linear })).toBeNull()
  })

  it('refuses each write to a Linear-backed team, but the estimate and the writes of the server', () => {
    const doc = { 'team/backing': 'linear' }
    expect(check('issues', `${A}/title`, 'x', { doc })).toBe(DocProblem.LinearBacked)
    expect(check('inbox', 'ana', 1, { doc })).toBe(DocProblem.LinearBacked)
    expect(check('issues', `${A}/title`, 'x', { doc, actor: github })).toBe(DocProblem.LinearBacked)
    expect(check('issues', `${A}/title`, 'x', { doc, actor: linear })).toBeNull()
    const time = { min: 1, median: 2, max: 3 }
    expect(check('issues', `${A}/time`, time, { doc })).toBeNull()
  })

  it('lets a guest mark the inbox and follow an issue, and nothing more', () => {
    expect(check('inbox', 'gil', 1, { actor: guest })).toBeNull()
    expect(check('subscriptions', `${A}/gil`, { at }, { actor: guest })).toBeNull()
    expect(check('issues', `${A}/title`, 'x', { actor: guest })).toBe(DocProblem.ReadOnly)
    expect(check('values', `${A}/${FIELD}`, 1, { actor: guest })).toBe(DocProblem.ReadOnly)
  })

  it('lets an agent take a free issue, let go of its own, and move its own issue only', () => {
    const doc = { [`issues/${A}/assignee`]: 'claude' }
    const state = `${A}/state`
    expect(check('issues', `${A}/assignee`, 'claude', { actor: agent })).toBeNull()
    expect(check('issues', `${A}/assignee`, null, { actor: agent, before: 'claude' })).toBeNull()
    for (const [before, after] of [
      ['ana', 'claude'],
      ['ana', null],
      [undefined, 'ana'],
    ] as const)
      expect(
        check('issues', `${A}/assignee`, after, {
          actor: agent,
          ...(before === undefined ? {} : { before }),
        }),
      ).toBe(DocProblem.AgentOnly)
    expect(check('issues', state, 'started', { actor: agent, doc, before: 'todo' })).toBeNull()
    expect(check('issues', state, 'done', { actor: agent, doc, before: 'todo' })).toBe(
      DocProblem.AgentDone,
    )
    for (const to of ['triage', 'backlog', 'todo', 'canceled', 'none'])
      expect(check('issues', state, to, { actor: agent, doc }), to).toBe(DocProblem.AgentOnly)
    expect(check('issues', state, undefined, { actor: agent, doc })).toBe(DocProblem.AgentOnly)
    expect(check('issues', state, 'started', { actor: agent })).toBe(DocProblem.AgentOnly)
    expect(check('issues', `${A}/title`, 'x', { actor: agent, doc })).toBe(DocProblem.AgentOnly)
    expect(check('relations', `${A}/blocks/${B}`, own, { actor: agent })).toBe(DocProblem.AgentOnly)
  })
})

describe('the map issues', () => {
  it('needs the ID of an issue and one field that Kiln knows', () => {
    expect(check('issues', 'KLN-1/title', 'x')).toBe(DocProblem.NotAnId)
    expect(check('issues', `${A}/color`, 'x')).toBe(DocProblem.BadValue)
    expect(check('issues', `${A}/title/x`, 'x')).toBe(DocProblem.BadValue)
    expect(check('issues', `${A}/constructor`, 'x')).toBe(DocProblem.BadValue)
    expect(check('issues', `${A}/title`, undefined)).toBeNull()
    expect(check('issues', `${A}/due`, '2026-12-24')).toBeNull()
    expect(check('issues', `${A}/due`, 'soon')).toBe(DocProblem.BadValue)
    expect(check('issues', `${A}/due`, null)).toBeNull()
  })

  it('keeps the author and the time of creation', () => {
    expect(check('issues', `${A}/createdBy`, 'ana')).toBeNull()
    expect(check('issues', `${A}/createdBy`, 'bo')).toBe(DocProblem.NotYou)
    expect(check('issues', `${A}/createdBy`, 'ana', { before: 'bo' })).toBe(DocProblem.Created)
    expect(check('issues', `${A}/createdAt`, 2, { before: 1 })).toBe(DocProblem.Created)
    expect(check('issues', `${A}/createdAt`, 1, { before: 1 })).toBeNull()
    expect(check('issues', `${A}/createdBy`, 'bo', { before: 'x', actor: linear })).toBeNull()
  })

  it('takes a type of the team only', () => {
    expect(check('issues', `${A}/type`, TYPE)).toBeNull()
    expect(check('issues', `${A}/type`, null)).toBeNull()
    expect(check('issues', `${A}/type`, B)).toBe(DocProblem.BadValue)
  })

  it('needs a full estimate to leave Triage, but not for a decline or for the server', () => {
    const state = `${A}/state`
    const doc = { [`issues/${A}/time`]: { min: 1, median: 2, max: 3 } }
    expect(check('issues', state, 'todo', { before: 'triage' })).toBe(DocProblem.Estimate)
    expect(check('issues', state, 'todo', { before: 'lost' })).toBe(DocProblem.Estimate)
    expect(check('issues', state, 'todo')).toBe(DocProblem.Estimate)
    expect(check('issues', state, 'todo', { before: 'triage', doc })).toBeNull()
    expect(check('issues', state, 'todo', { before: 'backlog' })).toBeNull()
    expect(check('issues', state, 'canceled', { before: 'triage' })).toBeNull()
    expect(check('issues', state, 'triage')).toBeNull()
    expect(check('issues', state, 'todo', { before: 'triage', actor: linear })).toBeNull()
    expect(check('issues', state, 'nowhere')).toBe(DocProblem.UnknownState)
    expect(check('issues', state, 'live', { before: 'done' })).toBe(DocProblem.ReleaseStage)
    expect(check('issues', state, 'live', { before: 'done', actor: github })).toBeNull()
  })

  it('reads the states of the workflow of the team', () => {
    const doc = { 'team/workflow': [{ id: 's1', name: 'Next', category: 'todo' }] }
    expect(check('issues', `${A}/state`, 's1', { doc, actor: linear })).toBeNull()
    expect(check('issues', `${A}/state`, 'todo', { doc, actor: linear })).toBe(
      DocProblem.UnknownState,
    )
  })
})

describe('the maps of relations, events, aliases and views', () => {
  it('checks a relation', () => {
    const key = `${A}/blocks/${B}`
    expect(check('relations', key, own)).toBeNull()
    expect(check('relations', key, undefined, { before: { by: 'bo', at } })).toBeNull()
    expect(check('relations', key, { by: 'bo', at })).toBe(DocProblem.NotYou)
    expect(check('relations', key, { by: 'bo', at }, { actor: SERVER_ACTOR })).toBeNull()
    expect(check('relations', key, { by: 'ana' })).toBe(DocProblem.BadValue)
    expect(check('relations', `${A}/blocks/KLN-2`, own)).toBe(DocProblem.NotAnId)
    for (const bad of [`${A}/likes/${B}`, `${A}/blocks/${A}`, `${key}/x`])
      expect(check('relations', bad, own), bad).toBe(DocProblem.BadValue)
  })

  it('checks a change of state', () => {
    const key = `${A}/e1`
    const event = { from: null, to: 'todo', at, actor: { kind: 'person', id: 'ana' } }
    expect(check('events', key, event)).toBeNull()
    expect(check('events', key, event, { before: event })).toBe(DocProblem.HistoryChanged)
    expect(check('events', key, undefined, { before: event })).toBe(DocProblem.HistoryChanged)
    expect(check('events', 'KLN-1/e1', event)).toBe(DocProblem.NotAnId)
    expect(check('events', `${A}/`, event)).toBe(DocProblem.BadValue)
    expect(check('events', `${key}/x`, event)).toBe(DocProblem.BadValue)
    expect(check('events', key, { ...event, at: 'x' })).toBe(DocProblem.BadValue)
    expect(check('events', key, { ...event, actor: { kind: 'robot', id: 'ana' } })).toBe(
      DocProblem.BadValue,
    )
    for (const actor of [
      { kind: 'person', id: 'bo' },
      { kind: 'github', id: 'ana' },
    ]) {
      expect(check('events', key, { ...event, actor })).toBe(DocProblem.NotYou)
      expect(check('events', key, { ...event, actor }, { actor: SERVER_ACTOR })).toBeNull()
    }
  })

  it('checks an alias of the server', () => {
    const server = { actor: SERVER_ACTOR }
    expect(check('aliases', 'ENG-1', A, server)).toBeNull()
    expect(check('aliases', 'o/r#7', A, server)).toBeNull()
    expect(check('aliases', 'ENG-1', undefined, server)).toBeNull()
    expect(check('aliases', 'not a key', A, server)).toBe(DocProblem.BadValue)
    expect(check('aliases', 'ENG-1', 'KLN-1', server)).toBe(DocProblem.NotAnId)
    expect(check('aliases', 'ENG-1', 7, server)).toBe(DocProblem.NotAnId)
  })

  it('checks a saved view: a view of a person is for that person only', () => {
    const view = {
      name: 'Mine',
      owner: 'ana' as string | null,
      layout: 'board',
      group: 'state',
      swimlanes: null as string | null,
      columns: ['state'],
      filters: { state: [], assignee: [], priority: [], project: [], cycle: [] },
      fields: [],
      ...own,
    }
    const team = { ...view, owner: null }
    expect(check('views', A, view)).toBeNull()
    expect(check('views', A, team)).toBeNull()
    expect(check('views', 'mine', view)).toBe(DocProblem.NotAnId)
    expect(check('views', A, { ...view, owner: 'bo' })).toBe(DocProblem.NotYou)
    expect(check('views', A, { ...view, by: 'bo' })).toBe(DocProblem.NotYou)
    expect(check('views', A, { ...view, by: 'bo' }, { actor: SERVER_ACTOR })).toBeNull()
    for (const after of [view, undefined]) {
      const before = { ...view, owner: 'bo', by: 'bo' }
      expect(check('views', A, after, { before })).toBe(DocProblem.NotYou)
      expect(check('views', A, after, { before, actor: SERVER_ACTOR })).toBeNull()
      expect(check('views', A, after, { before: { ...team, by: 'bo' } })).toBeNull()
      expect(check('views', A, after, { before: 'broken' })).toBeNull()
    }
    for (const bad of [
      { name: ' ' },
      { name: 'x'.repeat(81) },
      { layout: 'wall' },
      { group: 'color' },
      { swimlanes: 'color' },
      { swimlanes: 'state' },
      { columns: ['color'] },
      { at: 'x' },
    ])
      expect(check('views', A, { ...view, ...bad }), JSON.stringify(bad)).toBe(DocProblem.BadValue)
    expect(check('views', A, { ...view, swimlanes: 'priority' })).toBeNull()
  })
})

describe('the maps of projects, cycles, milestones, updates and links (FR-23)', () => {
  it('checks a field of a project, an initiative and a cycle', () => {
    expect(check('projects', `${A}/status`, 'started')).toBeNull()
    expect(check('projects', `${A}/status`, 'late')).toBe(DocProblem.BadValue)
    expect(check('projects', 'KLN/name', 'x')).toBe(DocProblem.NotAnId)
    expect(check('projects', `${A}/color`, 'x')).toBe(DocProblem.BadValue)
    expect(check('projects', `${A}/constructor`, 'x')).toBe(DocProblem.BadValue)
    expect(check('projects', `${A}/name/x`, 'x')).toBe(DocProblem.BadValue)
    expect(check('projects', `${A}/lead`, undefined, { before: 'ana' })).toBeNull()
    expect(check('initiatives', `${A}/status`, 'started')).toBe(DocProblem.BadValue)
  })

  it('keeps the name and the creation, also from a delete', () => {
    for (const after of ['New', undefined])
      expect(check('projects', `${A}/name`, after, { before: 'Old' })).toBe(DocProblem.Fixed)
    expect(check('projects', `${A}/name`, 'Old', { before: 'Old' })).toBeNull()
    expect(check('projects', `${A}/name`, 'New', { before: 'Old', actor: linear })).toBeNull()
    expect(check('projects', `${A}/createdBy`, 'bo')).toBe(DocProblem.NotYou)
    expect(check('projects', `${A}/createdBy`, 'ana')).toBeNull()
  })

  it('refuses a cycle that ends before it starts', () => {
    const doc = { [`cycles/${A}/start`]: '2026-12-10', [`cycles/${A}/end`]: '2026-12-20' }
    expect(check('cycles', `${A}/end`, '2026-12-09', { doc })).toBe(DocProblem.BadValue)
    expect(check('cycles', `${A}/start`, '2026-12-21', { doc })).toBe(DocProblem.BadValue)
    expect(check('cycles', `${A}/end`, '2026-12-10', { doc })).toBeNull()
    expect(check('cycles', `${A}/end`, '2026-12-09')).toBeNull()
    expect(check('cycles', `${A}/capacity`, 0)).toBe(DocProblem.BadValue)
    expect(check('cycles', `${A}/capacity`, 5)).toBeNull()
  })

  it('checks a milestone, which each member changes', () => {
    const key = `${A}/${B}`
    const milestone = { name: 'Beta', target: '2026-12-24' as string | null, ...own }
    expect(check('milestones', key, milestone, { before: { ...milestone, by: 'bo' } })).toBeNull()
    expect(check('milestones', key, { ...milestone, target: null })).toBeNull()
    expect(check('milestones', key, undefined, { before: { ...milestone, by: 'bo' } })).toBeNull()
    expect(check('milestones', key, { ...milestone, by: 'bo' })).toBe(DocProblem.NotYou)
    for (const bad of [{ name: '' }, { target: 'soon' }, { at: 'x' }])
      expect(check('milestones', key, { ...milestone, ...bad })).toBe(DocProblem.BadValue)
    expect(check('milestones', `KLN/${B}`, milestone)).toBe(DocProblem.NotAnId)
    expect(check('milestones', `${A}/x`, milestone)).toBe(DocProblem.NotAnId)
    expect(check('milestones', `${key}/x`, milestone)).toBe(DocProblem.BadValue)
  })

  it('checks an update and a link, which only their author changes', () => {
    const key = `${A}/${B}`
    const update = { health: 'on-track', body: 'Good', ...own }
    const link = { title: 'Spec', url: 'https://example.com/a', ...own }
    for (const [map, value] of [
      ['updates', update],
      ['attachments', link],
    ] as const) {
      const before = { ...value, by: 'bo' }
      expect(check(map, key, value)).toBeNull()
      expect(check(map, key, value, { before })).toBe(DocProblem.NotYou)
      expect(check(map, key, undefined, { before })).toBe(DocProblem.NotYou)
      expect(check(map, key, before)).toBe(DocProblem.NotYou)
      expect(check(map, key, before, { before, actor: SERVER_ACTOR })).toBeNull()
    }
    for (const bad of [{ health: 'fine' }, { body: ' ' }, { body: 'x'.repeat(2001) }, { at: 'x' }])
      expect(check('updates', key, { ...update, ...bad })).toBe(DocProblem.BadValue)
    for (const bad of [
      { title: ' ' },
      { title: 'x'.repeat(201) },
      { url: 'http://example.com' },
      { url: 'javascript:alert(1)' },
      { url: 'no url' },
      { at: 'x' },
    ])
      expect(check('attachments', key, { ...link, ...bad })).toBe(DocProblem.BadValue)
  })

  it('checks a subscription and the read mark of the inbox', () => {
    expect(check('subscriptions', `${A}/ana`, { at })).toBeNull()
    expect(check('subscriptions', `${A}/ana`, undefined)).toBeNull()
    expect(check('subscriptions', `${A}/ana`, { at: 'x' })).toBe(DocProblem.BadValue)
    expect(check('subscriptions', `${A}/bo`, { at })).toBe(DocProblem.NotYou)
    expect(check('subscriptions', 'KLN-1/ana', { at })).toBe(DocProblem.NotAnId)
    expect(check('subscriptions', `${A}/`, { at })).toBe(DocProblem.BadValue)
    expect(check('subscriptions', `${A}/ana/x`, { at })).toBe(DocProblem.BadValue)
    expect(check('inbox', 'ana', at)).toBeNull()
    expect(check('inbox', 'ana', undefined)).toBeNull()
    expect(check('inbox', 'ana', 'x')).toBe(DocProblem.BadValue)
    expect(check('inbox', 'bo', at)).toBe(DocProblem.NotYou)
  })
})

describe('the maps of the settings, the values, the roles and the rules that ran (FR-29)', () => {
  const as = { actor: admin }
  const by = { by: 'root', at }

  it('lets an admin write a setting in the name of the admin, under an ID', () => {
    const type = { name: 'Bug', ...by }
    expect(check('types', A, type, as)).toBeNull()
    expect(check('types', A, type)).toBe(DocProblem.AdminOnly)
    expect(check('types', 'bug', type, as)).toBe(DocProblem.NotAnId)
    expect(check('types', A, undefined, as)).toBeNull()
    expect(check('types', A, { ...type, name: ' ' }, as)).toBe(DocProblem.BadValue)
    expect(check('types', A, 'bug', as)).toBe(DocProblem.BadValue)
    expect(check('types', A, { ...type, by: 'ana' }, as)).toBe(DocProblem.NotYou)
    expect(check('types', A, { ...type, by: 'ana' }, { actor: SERVER_ACTOR })).toBeNull()
  })

  it('checks a custom field', () => {
    const field = { name: 'Size', kind: 'select', options: ['S', 'M'], ...by }
    expect(check('fields', A, field, as)).toBeNull()
    expect(check('fields', A, { ...field, kind: 'text', options: [] }, as)).toBeNull()
    for (const bad of [
      { options: [] },
      { options: ['S', 'S'] },
      { options: ['S', ' '] },
      { kind: 'text' },
      { kind: 'color' },
      { name: '' },
    ])
      expect(check('fields', A, { ...field, ...bad }, as)).toBe(DocProblem.BadValue)
  })

  it('checks a template', () => {
    const template = {
      name: 'Bug',
      type: TYPE as string | null,
      title: 'Fix',
      priority: 'high',
      labels: ['bug'],
      ...by,
    }
    expect(check('templates', A, template, as)).toBeNull()
    expect(check('templates', A, { ...template, type: null }, as)).toBeNull()
    for (const bad of [
      { name: '' },
      { title: 'x'.repeat(201) },
      { type: B },
      { priority: 'max' },
      { labels: [''] },
      { at: 'x' },
    ])
      expect(check('templates', A, { ...template, ...bad }, as)).toBe(DocProblem.BadValue)
  })

  it('checks a rule: its state is in the workflow, and its value fits its field', () => {
    const rule = { name: 'R', state: 'done', field: 'label', value: 'x' as string | null, ...by }
    const good = (change: object, doc = {}) =>
      check('rules', A, { ...rule, ...change }, { ...as, doc }) === null
    expect(good({})).toBe(true)
    expect(good({ name: '' })).toBe(false)
    expect(good({ at: 'x' })).toBe(false)
    expect(good({ state: 'nowhere' })).toBe(false)
    const doc = { 'team/workflow': [{ id: 's1', name: 'Next', category: 'todo' }] }
    expect(good({ state: 's1' }, doc)).toBe(true)
    expect(good({}, doc)).toBe(false)
    expect(good({ value: null })).toBe(false)
    expect(good({ value: '' })).toBe(false)
    expect(good({ field: 'assignee', value: null })).toBe(true)
    expect(good({ field: 'assignee', value: '' })).toBe(false)
    expect(good({ field: 'priority', value: 'high' })).toBe(true)
    expect(good({ field: 'priority', value: 'max' })).toBe(false)
    expect(good({ field: 'priority', value: null })).toBe(false)
    expect(good({ field: 'type', value: TYPE })).toBe(true)
    expect(good({ field: 'type', value: null })).toBe(true)
    expect(good({ field: 'type', value: B })).toBe(false)
    expect(good({ field: 'type', value: 'bug' })).toBe(false)
    expect(good({ field: 'state', value: 'done' })).toBe(false)
  })

  it('checks the value of a custom field by its kind', () => {
    const value = (kind: string, raw: JsonValue, options: string[] = []) =>
      check('values', `${A}/${FIELD}`, raw, {
        doc: { [`fields/${FIELD}`]: { name: 'F', kind, options, ...by } },
      }) === null
    expect([value('number', 1.5), value('number', '1')]).toEqual([true, false])
    expect([value('date', '2026-12-24'), value('date', 'x'), value('date', '2026-13-01')]).toEqual([
      true,
      false,
      false,
    ])
    expect([value('select', 'S', ['S']), value('select', 'M', ['S'])]).toEqual([true, false])
    expect([
      value('url', 'https://a.example'),
      value('url', 'http://a.example'),
      value('url', 'x'),
      value('url', 7),
    ]).toEqual([true, false, false, false])
    expect([value('text', 'a'), value('text', ' '), value('text', 'x'.repeat(501))]).toEqual([
      true,
      false,
      false,
    ])
    expect(check('values', `${A}/${FIELD}`, undefined)).toBeNull()
    expect(check('values', `${A}/size`, 1)).toBe(DocProblem.NotAnId)
    expect(check('values', `KLN-1/${FIELD}`, 1)).toBe(DocProblem.NotAnId)
    expect(check('values', `${A}/${FIELD}/x`, 1)).toBe(DocProblem.BadValue)
    expect(check('values', `${A}/${B}`, 1)).toBe(DocProblem.BadValue)
  })

  it('takes a role and the mark of a rule from the server only', () => {
    const server = { actor: SERVER_ACTOR }
    const fired = `${RULE}/${A}/e1`
    expect(check('roles', 'ana', 'admin', as)).toBe(DocProblem.ServerOnly)
    expect(check('roles', 'ana', 'admin', server)).toBeNull()
    expect(check('roles', 'ana', undefined, server)).toBeNull()
    expect(check('roles', 'ana', 'king', server)).toBe(DocProblem.BadValue)
    expect(check('fired', fired, at, as)).toBe(DocProblem.ServerOnly)
    expect(check('fired', fired, at, server)).toBeNull()
    expect(check('fired', fired, undefined, server)).toBeNull()
    for (const [key, value] of [
      [fired, 'x'],
      [`x/${A}/e1`, at],
      [`${RULE}/x/e1`, at],
      [`${RULE}/${A}/`, at],
      [`${fired}/x`, at],
    ] as const)
      expect(check('fired', key, value, server), key).toBe(DocProblem.BadValue)
  })
})
