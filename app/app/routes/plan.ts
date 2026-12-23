import Route from '@ember/routing/route'
import { service } from '@ember/service'
import type RouterService from '@ember/routing/router-service'
import type HostService from 'kiln/services/host'
import type StackListService from 'kiln/services/stack-list'

/** The repo and the key of a plan in its knowledge base: prd/<folder>. */
export interface PlanModel {
  repo: string
  key: string
}

interface Params {
  owner: string
  repo: string
  key: string
}

/**
 * The Plan page of one plan (FR-19 of the ladders and insights PRD). The page reads the list when
 * it has none, the links of the repo, and then the PRD page of the plan. With no account, the
 * page shows the list.
 */
export default class PlanRoute extends Route<PlanModel | null> {
  @service declare host: HostService
  @service declare router: RouterService
  @service('stack-list') declare stackList: StackListService

  override async model(raw: Record<string, unknown>): Promise<PlanModel | null> {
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
    await this.stackList.readPrdPage(repo, params.key)
    return { repo, key: params.key }
  }
}
