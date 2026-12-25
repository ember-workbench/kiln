// The import of the work items of a plan into the team document (Kiln Tracker FR-14, WI-14).
// skillsaw tree build writes the work items of each PRD into links.json version 2. The import
// writes one issue for each work item, and one `blocks` relation for each blocker.
//
// The ID of each issue comes from the plan and the work item (a UUID version 5). So a second
// import changes the same issues, also when two peers import before they sync: FR-14 says that
// an import makes no copy.
import { checkEstimate, StateCategory, type EstimateInput } from '@kiln/tracker'
import { RelationKind } from './enums.ts'
import type { Author, Issue, TeamDoc } from './team-doc.ts'

/** A work item of a plan, as `workItemsOf` of `@kiln/stacks` gives it. */
export interface ImportItem {
  /** The ID of the work item in the plan, for example WI-14. */
  id: string
  title: string
  /** The team of the work item in the plan. The issue gets it as a label. */
  team: string | null
  estimate: { min: number | null; median: number; max: number | null } | null
  /** The IDs of the work items that block this one (data-depends). */
  blockers: readonly string[]
}

export interface PlanImport {
  /** The import ID: the repo and the plan, for example joegaudet/kiln/prd/2026-12-06-kiln-tracker. */
  id: string
  /** The title of the plan. Each new issue gets it as its project. */
  title: string
  items: readonly ImportItem[]
}

/** What an import did, by the IDs of the work items. */
export interface ImportReport {
  created: string[]
  changed: string[]
  same: string[]
  /** Work items of an earlier import that the plan does not have now. Their issues stay. */
  gone: string[]
  /** The `blocks` relations of the plan now. */
  blockers: number
  /** Blockers that are not work items of the plan. The import leaves them out. */
  outside: string[]
}

/** The namespace of the IDs of imported issues (a random UUID, fixed for Kiln). */
const NAMESPACE = 'b5a8f3a2-6f1d-4c7e-9a43-2d0c5e8b7f11'

const importOf = (plan: string, item: string) => `${plan}#${item}`

/** The UUID version 5 (RFC 9562, section 5.5) of `name` in the namespace of Kiln. */
export async function uuid5(name: string): Promise<string> {
  const space = Uint8Array.from(NAMESPACE.replaceAll('-', '').match(/../g)!, h => parseInt(h, 16))
  const bytes = new Uint8Array([...space, ...new TextEncoder().encode(name)])
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-1', bytes)).slice(0, 16)
  hash[6] = (hash[6]! & 0x0f) | 0x50
  hash[8] = (hash[8]! & 0x3f) | 0x80
  const hex = [...hash].map(b => b.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

/** The issue ID of each work item of the plan `plan`, the same on each peer. */
export async function importIds(
  plan: string,
  items: readonly string[],
): Promise<Map<string, string>> {
  const ids = await Promise.all(items.map(item => uuid5(importOf(plan, item))))
  return new Map(items.map((item, i) => [item, ids[i]!]))
}

const sameEstimate = (a: ImportItem['estimate'], b: EstimateInput) =>
  a !== null &&
  a.min === (b.min ?? null) &&
  a.median === (b.median ?? null) &&
  a.max === (b.max ?? null)

/** One run of the import: the plan, the issue ID of each work item, and the report so far. */
interface ImportRun {
  team: TeamDoc
  plan: PlanImport
  author: Author
  ids: ReadonlyMap<string, string>
  report: ImportReport
}

/** The first state of Triage and of Backlog in the workflow of the team (FR-8). */
function firstStates(team: TeamDoc): { triage: string; backlog: string } {
  const { workflow } = team.team()
  const triage = (workflow.find(s => s.category === StateCategory.Triage) ?? workflow[0]!).id
  const backlog = workflow.find(s => s.category === StateCategory.Backlog)?.id ?? triage
  return { triage, backlog }
}

/** Writes the issue of a new work item. */
function createItem(
  { team, plan, author }: ImportRun,
  item: ImportItem,
  id: string,
  states: { triage: string; backlog: string },
): void {
  const full = item.estimate !== null && checkEstimate(item.estimate).length === 0
  team.createIssue(
    {
      id,
      title: item.title,
      ...(item.estimate ? { estimate: item.estimate } : {}),
      state: full ? states.backlog : states.triage,
    },
    author,
  )
  team.set(id, 'import', importOf(plan.id, item.id), author)
  team.set(id, 'project', plan.title, author)
  if (item.team) team.set(id, 'labels', [item.team], author)
}

/** Writes the title and the estimate of a work item that has an issue. True when one changed. */
function updateItem({ team, plan, author }: ImportRun, item: ImportItem, issue: Issue): boolean {
  let changed = false
  if (issue.title !== item.title) {
    team.set(issue.id, 'title', item.title, author)
    changed = true
  }
  if (item.estimate && !sameEstimate(item.estimate, issue.estimate)) {
    team.set(issue.id, 'time', { ...item.estimate }, author)
    changed = true
  }
  // An issue of the same work item that a person wrote before has no import ID.
  if (issue.import === null) team.set(issue.id, 'import', importOf(plan.id, item.id), author)
  return changed
}

/** The `blocks` relations of the plan, as `<from>/<to>`. The report names each outside blocker. */
function wantedBlocks({ plan, ids, report }: ImportRun): Set<string> {
  const want = new Set<string>()
  for (const item of plan.items)
    for (const blocker of item.blockers) {
      const from = ids.get(blocker)
      if (from !== undefined) want.add(`${from}/${ids.get(item.id)}`)
      else if (!report.outside.includes(blocker)) report.outside.push(blocker)
    }
  return want
}

/** The plan is the source of the `blocks` relations between its own issues, `mine`. */
function syncBlocks(
  { team, author }: ImportRun,
  want: Set<string>,
  mine: ReadonlyMap<string, string>,
): void {
  for (const relation of team.relations()) {
    if (relation.kind !== RelationKind.Blocks) continue
    const key = `${relation.from}/${relation.to}`
    if (want.delete(key)) continue
    if (mine.has(relation.from) && mine.has(relation.to))
      team.unrelate(relation.from, RelationKind.Blocks, relation.to, author)
  }
  for (const key of want) {
    const [from, to] = key.split('/') as [string, string]
    team.relate(from, RelationKind.Blocks, to, author)
  }
}

/**
 * Writes the work items of `plan` into the team document. A new work item becomes an issue in
 * Backlog, or in Triage when its estimate is not full. An issue
 * that exists gets the title and the estimate of the plan; its state, place and other fields stay.
 */
export async function importPlan(
  team: TeamDoc,
  plan: PlanImport,
  author: Author,
): Promise<ImportReport> {
  const items = plan.items.map(item => item.id)
  const ids = await importIds(plan.id, items)
  const report: ImportReport = {
    created: [],
    changed: [],
    same: [],
    gone: [],
    blockers: 0,
    outside: [],
  }
  const run: ImportRun = { team, plan, author, ids, report }
  const states = firstStates(team)
  for (const item of plan.items) {
    const id = ids.get(item.id)!
    const issue = team.issue(id)
    if (!issue) {
      createItem(run, item, id, states)
      report.created.push(item.id)
    } else (updateItem(run, item, issue) ? report.changed : report.same).push(item.id)
  }

  const want = wantedBlocks(run)
  report.blockers = want.size
  const mine = imported(team, plan.id)
  syncBlocks(run, want, mine)
  report.gone = [...mine.values()].filter(item => !items.includes(item))
  return report
}

/** The issues of the import `plan`, by issue ID, with the ID of the work item. */
function imported(team: TeamDoc, plan: string): Map<string, string> {
  const prefix = `${plan}#`
  return new Map(
    team
      .issues()
      .issues.filter(issue => issue.import?.startsWith(prefix))
      .map(issue => [issue.id, issue.import!.slice(prefix.length)]),
  )
}

/**
 * Deletes the issues of the import `plan`. An issue with a change of state in its history stays:
 * a person or an agent worked on it. Gives the work items of each list.
 */
export function deleteImport(
  team: TeamDoc,
  plan: string,
  author: Author,
): { deleted: string[]; kept: string[] } {
  const result = { deleted: [] as string[], kept: [] as string[] }
  for (const [id, item] of imported(team, plan)) {
    if (team.history(id).length > 0) {
      result.kept.push(item)
      continue
    }
    team.deleteIssue(id, author)
    result.deleted.push(item)
  }
  return result
}
