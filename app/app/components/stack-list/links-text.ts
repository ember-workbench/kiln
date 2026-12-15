// The text of the links of a pull request (FR-7): the chips, the gap marks and the rows of the
// links dialog. The words of the gap marks come from the mock-up of the one-pager.
import { Gap, type PrLinks } from '@kiln/stacks'

export interface Chip {
  text: string
  /** The name for a screen reader. It starts with the text of the chip (WCAG 2.5.3). */
  label: string
  kind: 'issue' | 'item' | 'adr' | 'gap'
}

/** The chips of a pull request: the issue, the work items, the ADRs, then the gap mark. */
export function chipsOf(links: PrLinks): Chip[] {
  const chips: Chip[] = []
  if (links.issue)
    chips.push({
      text: links.issue.id,
      label: `${links.issue.id}, the issue. Show the links`,
      kind: 'issue',
    })
  for (const item of links.items)
    chips.push({
      text: item.id,
      label: `${item.id} of ${item.prd.title}. Show the links`,
      kind: 'item',
    })
  for (const adr of links.adrs)
    chips.push({ text: adr.label, label: `${adr.label} ${adr.title}. Show the links`, kind: 'adr' })
  if (links.gap)
    chips.push({
      text: links.gap.label,
      label: `${links.gap.label}. Show why`,
      kind: 'gap',
    })
  return chips
}

/** Why a pull request has a gap mark. */
export function gapText(gap: Gap, links: PrLinks, repo: string): string {
  if (gap === Gap.NoIssue)
    return 'This pull request names no issue. Linear links a pull request to an issue when the branch name or the title has the issue ID, or when the description has a magic word and the ID, for example Fixes LAT-42.'
  if (gap === Gap.NotInPlan)
    return `No work item of the knowledge base has the issue ${links.issue?.id ?? ''}.`
  return `${repo} has no knowledge base, so Kiln has no links file to read.`
}

/** The trackers that Kiln names by the host of a link. */
const TRACKERS: Record<string, string> = { 'linear.app': 'Linear', 'github.com': 'GitHub' }

/**
 * The text of the project link (board Main): "Lattice in Linear ↗" with the name of the project,
 * else the address.
 */
export function projectText(project: { url: string; name?: string | undefined }): string {
  if (!project.name) return project.url
  const host = new URL(project.url).hostname
  return `${project.name} in ${TRACKERS[host] ?? host} ↗`
}

/** "Project" or "Epic", from the tracker link of the plan. */
export const trackerWord = (project: { kind: string }) =>
  project.kind === 'epic' ? 'Epic' : 'Project'
