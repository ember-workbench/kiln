// The reads of projects, initiatives, cycles, triage, subscriptions, attachments and the inbox
// (Kiln Tracker WI-22, FR-23). Pure reads of a team document. The app gives the words.
import { StateCategory } from '@kiln/tracker'
import { ActorKind, ProjectHealth, ProjectStatus } from './enums.ts'
import {
  AttachmentValue,
  ENTITY_FIELDS,
  MilestoneValue,
  ProjectUpdateValue,
  readOwned,
  readOr,
  readSubscription,
  type Actor,
  type EntityMap,
  type MapName,
} from './schema.ts'
import type { StateChange, TeamDoc } from './team-doc.ts'
import { issueRows, type IssueRow } from './views.ts'

export interface Milestone {
  id: string
  name: string
  target: string | null
  by: string
  at: number
}

export interface ProjectUpdate {
  id: string
  health: ProjectHealth
  body: string
  by: string
  at: number
}

export interface Project {
  id: string
  name: string
  lead: string | null
  status: ProjectStatus
  initiative: string | null
  /** The repos of GitHub with the code of the project, as owner/name. */
  repos: string[]
  createdAt: number
  createdBy: string
  /** The milestones, by target date, then by name. A milestone with no date goes last. */
  milestones: Milestone[]
  /** The updates, the newest first. */
  updates: ProjectUpdate[]
}

export interface Initiative {
  id: string
  name: string
  createdAt: number
  createdBy: string
}

export interface Cycle {
  id: string
  name: string
  start: string
  end: string
  capacity: number | null
  createdAt: number
  createdBy: string
}

export interface Attachment {
  id: string
  title: string
  url: string
  by: string
  at: number
}

/** The entities of a map with each field that reads. An entity with no name is not in the list. */
function entities(doc: TeamDoc, map: EntityMap): Record<string, unknown>[] {
  const fields: Record<string, (raw: unknown) => boolean> = ENTITY_FIELDS[map]
  const byId = new Map<string, Record<string, unknown>>()
  for (const [key, raw] of doc.doc.map(map).entries()) {
    const [id = '', field = ''] = key.split('/')
    if (!Object.hasOwn(fields, field) || !fields[field]!(raw)) continue
    byId.set(id, { ...(byId.get(id) ?? { id }), [field]: raw })
  }
  return [...byId.values()].filter(e => 'name' in e && 'createdAt' in e && 'createdBy' in e)
}

/** The entries `<parent>/<id>` of a map with an author, read with `read`. */
function owned<T>(
  doc: TeamDoc,
  map: MapName,
  parent: string,
  read: (raw: unknown) => T | undefined,
) {
  return doc.doc
    .map(map)
    .entries()
    .flatMap(([key, raw]) => {
      const [of = '', id = ''] = key.split('/')
      const value = of === parent && readOwned(map, raw) ? read(raw) : undefined
      return value ? [{ value, id }] : []
    })
}

const byName = (a: { name: string }, b: { name: string }) => (a.name < b.name ? -1 : 1)

/** The projects of the team, by name (FR-23). */
export function projects(doc: TeamDoc): Project[] {
  return entities(doc, 'projects')
    .map(e => {
      const id = e['id'] as string
      const milestones = owned(doc, 'milestones', id, raw => readOr(MilestoneValue, raw)).map(
        ({ id, value: m }) => ({ id, name: m.name, target: m.target, by: m.by, at: m.at }),
      )
      milestones.sort((a, b) =>
        a.target === b.target
          ? byName(a, b)
          : a.target === null
            ? 1
            : b.target === null || a.target < b.target
              ? -1
              : 1,
      )
      const updates = owned(doc, 'updates', id, raw => readOr(ProjectUpdateValue, raw))
        .map(({ id, value: u }) => ({
          id,
          health: ProjectHealth.valueFor(u.health)!,
          body: u.body,
          by: u.by,
          at: u.at,
        }))
        .sort((a, b) => b.at - a.at)
      return {
        lead: null,
        initiative: null,
        repos: [] as string[],
        ...e,
        status: ProjectStatus.valueFor((e['status'] as string) ?? '') ?? ProjectStatus.Planned,
        milestones,
        updates,
      } as Project
    })
    .sort(byName)
}

/** The names of the projects that take new issues: each one that is not completed or canceled. */
export const openProjectNames = (doc: TeamDoc): string[] =>
  projects(doc)
    .filter(({ status }) => status !== ProjectStatus.Completed && status !== ProjectStatus.Canceled)
    .map(project => project.name)

/** The initiatives of the team, by name (FR-23). */
export const initiatives = (doc: TeamDoc): Initiative[] =>
  (entities(doc, 'initiatives') as unknown as Initiative[]).sort(byName)

/** The cycles of the team, by start, then by name (FR-23). */
export const cycles = (doc: TeamDoc): Cycle[] =>
  entities(doc, 'cycles')
    .filter(e => 'start' in e && 'end' in e)
    .map(e => ({ capacity: null, ...e }) as Cycle)
    .sort((a, b) => (a.start === b.start ? byName(a, b) : a.start < b.start ? -1 : 1))

export interface Load {
  /** The capacity of the cycle in points, or null when the cycle has none. */
  capacity: number | null
  /** The sum of the medians of the issues that are not canceled. */
  medians: number
  /** The points over the capacity, or 0. */
  over: number
  /** The issues that are not canceled. */
  issues: number
  /** The issues with no median: they add no points. */
  unestimated: number
}

/** The load of a cycle: its medians against its capacity (FR-23). The issues name the cycle. */
export function cycleLoad(doc: TeamDoc, name: string): Load {
  const rows = issueRows(doc).filter(
    row => row.cycle === name && row.category !== StateCategory.Canceled,
  )
  const medians = rows.reduce((sum, row) => sum + (row.estimate.median ?? 0), 0)
  const capacity = cycles(doc).find(cycle => cycle.name === name)?.capacity ?? null
  return {
    capacity,
    medians,
    over: capacity === null ? 0 : Math.max(0, medians - capacity),
    issues: rows.length,
    unestimated: rows.filter(row => row.estimate.median == null).length,
  }
}

/** The issues that wait in Triage, the newest first (FR-23). */
export const triageIssues = (doc: TeamDoc): IssueRow[] =>
  issueRows(doc)
    .filter(row => row.category === StateCategory.Triage)
    .sort((a, b) => b.createdAt - a.createdAt)

/** The followers of each issue: its author, its assignee and each subscriber. One read. */
function followers(doc: TeamDoc): Map<string, Set<string>> {
  const byIssue = new Map<string, Set<string>>()
  const add = (issue: string, login: string) =>
    byIssue.set(issue, (byIssue.get(issue) ?? new Set()).add(login))
  for (const issue of doc.issues().issues) {
    add(issue.id, issue.createdBy)
    if (issue.assignee) add(issue.id, issue.assignee)
  }
  for (const [key, raw] of doc.doc.map('subscriptions').entries()) {
    const [id = '', login = ''] = key.split('/')
    if (readSubscription(raw)) add(id, login)
  }
  return byIssue
}

/** The people who follow an issue, by login: its author, its assignee and each subscriber. */
export const subscribers = (doc: TeamDoc, issue: string): string[] =>
  [...(followers(doc).get(issue) ?? [])].sort()

/** True when the person has a subscription row: a follow as the author or the assignee is not one. */
export const subscribed = (doc: TeamDoc, issue: string, login: string): boolean =>
  readSubscription(doc.doc.map('subscriptions').get(`${issue}/${login}`)) !== undefined

/** The links of an issue, the oldest first (FR-23). */
export const attachments = (doc: TeamDoc, issue: string): Attachment[] =>
  owned(doc, 'attachments', issue, raw => readOr(AttachmentValue, raw))
    .map(({ id, value: a }) => ({ id, title: a.title, url: a.url, by: a.by, at: a.at }))
    .sort((a, b) => a.at - b.at)

export interface InboxItem extends StateChange {
  /** True when the move came after the read mark of the person. */
  unread: boolean
}

/** The inbox keeps the moves of this many days. */
export const INBOX_DAYS = 14

/**
 * The inbox of a person (FR-23): each move by another actor on an issue that the person
 * follows in the last 14 days, the newest first.
 */
export function inbox(doc: TeamDoc, login: string, now: number): InboxItem[] {
  const since = now - INBOX_DAYS * 86_400_000
  const read = doc.doc.map('inbox').get(login)
  const mark = typeof read === 'number' ? read : -Infinity
  const byIssue = followers(doc)
  const followed = (issue: string) => byIssue.get(issue)?.has(login) ?? false
  const self = (actor: Actor) => actor.kind === ActorKind.Person && actor.id === login
  return doc
    .history()
    .filter(change => change.at >= since && !self(change.actor) && followed(change.issue))
    .map(change => ({ ...change, unread: change.at > mark }))
    .reverse()
}
