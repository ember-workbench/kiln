import Service from '@ember/service'
import { tracked } from '@glimmer/tracking'
import { rangeCheck, type LiveRecord, type RangeCheck, type TeamHistory } from '@kiln/tracker'

/**
 * The history of each team from its Live issues (Kiln Tracker FR-24): the forecast of a plan
 * needs it. A team with no history gets no forecast, and the Plan tile shows the work items.
 * shortcut: Kiln reads no Live issues yet, so only the stories and the tests give a history; read
 * it from the tracker server when the tracker steps ship it.
 */
export default class TeamHistoryService extends Service {
  @tracked histories: ReadonlyMap<string, TeamHistory> = new Map()
  @tracked checks: ReadonlyMap<string, RangeCheck> = new Map()

  /** The history of the team, or null. */
  of = (team: string): TeamHistory | null => this.histories.get(team) ?? null

  /** The check of the ranges of the team (Kiln Tracker FR-25), or null. */
  checkOf = (team: string): RangeCheck | null => this.checks.get(team) ?? null

  /**
   * The history of a team. With its Live issues, the service also checks their ranges at the
   * median build time of one point of the history.
   */
  use(team: string, history: TeamHistory, live: readonly LiveRecord[] = []): void {
    this.histories = new Map(this.histories).set(team, history)
    if (live.length > 0)
      this.checks = new Map(this.checks).set(team, rangeCheck(live, history.perPoint.median))
  }
}

declare module '@ember/service' {
  interface Registry {
    'team-history': TeamHistoryService
  }
}
