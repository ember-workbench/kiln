// The words of projects, cycles, triage and the inbox (Kiln Tracker WI-22, FR-23). The numbers
// come from `@kiln/tracker-docs`.
import {
  isRepos,
  ProjectHealth,
  ProjectStatus,
  type Cycle,
  type Load,
  type Milestone,
} from '@kiln/tracker-docs'
import { shortDays } from '../issues/short-days.ts'

export const STATUS_NAMES: ReadonlyMap<ProjectStatus, string> = new Map<ProjectStatus, string>([
  [ProjectStatus.Planned, 'Planned'],
  [ProjectStatus.Started, 'Started'],
  [ProjectStatus.Paused, 'Paused'],
  [ProjectStatus.Completed, 'Completed'],
  [ProjectStatus.Canceled, 'Canceled'],
])

export const HEALTH_NAMES: ReadonlyMap<ProjectHealth, string> = new Map<ProjectHealth, string>([
  [ProjectHealth.OnTrack, 'On track'],
  [ProjectHealth.AtRisk, 'At risk'],
  [ProjectHealth.OffTrack, 'Off track'],
])

/** The tone of each health, with the colours of the design brief. */
export const HEALTH_TONES: ReadonlyMap<ProjectHealth, string> = new Map<ProjectHealth, string>([
  [ProjectHealth.OnTrack, 'ok'],
  [ProjectHealth.AtRisk, 'warn'],
  [ProjectHealth.OffTrack, 'fail'],
])

const issues = (count: number) =>
  count === 0 ? 'No issues' : count === 1 ? '1 issue' : `${count} issues`

/** "5 issues · likely 18 days", or "No issues". */
export function projectLoad(count: number, medians: number): string {
  return count === 0 ? 'No issues' : `${issues(count)} · likely ${shortDays(medians)} days`
}

/** "likely 18 of 24 days", "likely 34 of 30 days · 4 days over" or "likely 12 days". */
export function medianWords(load: Load): string {
  if (load.capacity === null) return `likely ${shortDays(load.medians)} days`
  const over = load.over > 0 ? ` · ${shortDays(load.over)} days over` : ''
  return `likely ${shortDays(load.medians)} of ${shortDays(load.capacity)} days${over}`
}

/** The line of a cycle: "2026-12-01 to 2026-12-14 · 5 issues · likely 18 of 24 days". */
export function cycleLine(cycle: Cycle, load: Load): string {
  return `${cycle.start} to ${cycle.end} · ${issues(load.issues)} · ${medianWords(load)}`
}

export const milestoneLine = (milestone: Milestone): string =>
  `${milestone.name} · ${milestone.target ? `by ${milestone.target}` : 'no date'}`

/** "benchdog and joegaudet follow it.", or "Nobody follows it." */
export function followers(logins: readonly string[]): string {
  if (logins.length === 0) return 'Nobody follows it.'
  if (logins.length === 1) return `${logins[0]} follows it.`
  return `${logins.slice(0, -1).join(', ')} and ${logins.at(-1)} follow it.`
}

export const REPOS_WORDS = 'Give each repo as owner/name, for example acme/app.'

/**
 * The repos that a person typed, with a comma or a space between two of them. A person can paste
 * the address of a repo of GitHub. Null when one is not a repo.
 */
export function readRepos(text: string): string[] | null {
  const repos = text
    .split(/[\s,]+/)
    .filter(Boolean)
    .map(repo => repo.replace(/^https:\/\/github\.com\//, '').replace(/(\.git|\/)$/, ''))
  const once = [...new Set(repos)]
  return isRepos(once) ? once : null
}
