import Route from '@ember/routing/route'
import { service } from '@ember/service'
import type RouterService from '@ember/routing/router-service'
import type HostService from 'kiln/services/host'
import type PreferencesService from 'kiln/services/preferences'
import type StackListService from 'kiln/services/stack-list'

/** The repo of the Coder insights screen, as owner/name. */
export interface InsightsModel {
  repo: string
}

interface Params {
  owner: string
  repo: string
}

/**
 * The Coder insights screen of one repo (FR-23 of the ladders and insights PRD). The route reads
 * the list when it has none, the links of the repo and the live state of its recorded open
 * insight pull requests. Then it marks the insight pull requests
 * as seen, so the stack list shows no badge for them (FR-25). With no account, it shows the list.
 */
export default class InsightsRoute extends Route<InsightsModel | null> {
  @service declare host: HostService
  @service declare router: RouterService
  @service declare preferences: PreferencesService
  @service('stack-list') declare stackList: StackListService

  override async model(raw: Record<string, unknown>): Promise<InsightsModel | null> {
    if (!this.host.ready) {
      void this.router.replaceWith('index')
      return null
    }
    const params = raw as unknown as Params
    const repo = `${params.owner}/${params.repo}`
    // With no list, the page waits for it. A list of the cache shows at once, and its update runs.
    if (this.stackList.list === null) await this.stackList.load()
    else if (!this.stackList.fresh) void this.stackList.load()
    await this.stackList.ensureLinks(repo)
    await this.stackList.readInsightStates(repo)
    this.preferences.markInsightsSeen(
      this.stackList.insightsOf(repo).flatMap(row => (row.pr ? [row.pr] : [])),
    )
    return { repo }
  }
}
