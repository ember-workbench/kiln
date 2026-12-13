// The recorded report pages of the polish rounds of #144 of ember-workbench/harnessed: the page that the
// skillsaw polish-once skill writes with `skillsaw quality report --record` and commits to the
// quality folder of the knowledge base (`report=repo`). The real generator of skillsaw 0.6.0 made
// them (report-pages.ts). Kiln shows the page in a sandboxed frame (FR-16): the page is data, not
// code, so its scripts do not run there.
import { REPORT_PAGES } from './report-pages.ts'

/** The numbers of the recorded report pages: one for each round of #144. */
export const HARNESSED_REPORT_ROUNDS = [1, 2, 3]

/** The report page of a round of #144 of ember-workbench/harnessed, as skillsaw wrote it. */
export function harnessedReportPage(round: number): string {
  const page = REPORT_PAGES[round - 1]
  if (page === undefined) throw new Error(`#144 has no round ${round}`)
  return page
}
