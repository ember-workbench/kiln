// The words of projects, cycles, triage and the inbox (Kiln Tracker WI-22, FR-23). The numbers
// come from `@kiln/tracker-docs`.
import {
  ProjectHealth,
  ProjectStatus,
  type Cycle,
  type Load,
  type Milestone,
} from '@kiln/tracker-docs'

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

/** "5 issues · medians 18 points", or "No issues". */
export function projectLoad(count: number, medians: number): string {
  return count === 0 ? 'No issues' : `${issues(count)} · medians ${medians} points`
}

/** "medians 18 of 24 points", "medians 34 of 30 points · 4 points over" or "medians 12 points". */
export function medianWords(load: Load): string {
  if (load.capacity === null) return `medians ${load.medians} points`
  const over = load.over > 0 ? ` · ${load.over} points over` : ''
  return `medians ${load.medians} of ${load.capacity} points${over}`
}

/** The line of a cycle: "2026-12-01 to 2026-12-14 · 5 issues · medians 18 of 24 points". */
export function cycleLine(cycle: Cycle, load: Load): string {
  return `${cycle.start} to ${cycle.end} · ${issues(load.issues)} · ${medianWords(load)}`
}

/** The cycle of an issue in the panel, as the Issues board has it: "Cycle 4 · medians 18 of 24 points". */
export function panelCycle(name: string, load: Load, known: boolean): string {
  return known ? `${name} · ${medianWords(load)}` : name
}

export const milestoneLine = (milestone: Milestone): string =>
  `${milestone.name} · ${milestone.target ? `by ${milestone.target}` : 'no date'}`

/** "benchdog and joegaudet follow it.", or "Nobody follows it." */
export function followers(logins: readonly string[]): string {
  if (logins.length === 0) return 'Nobody follows it.'
  if (logins.length === 1) return `${logins[0]} follows it.`
  return `${logins.slice(0, -1).join(', ')} and ${logins.at(-1)} follow it.`
}
