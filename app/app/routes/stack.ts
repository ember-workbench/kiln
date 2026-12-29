import Route from '@ember/routing/route'
import { service } from '@ember/service'
import type RouterService from '@ember/routing/router-service'
import { ChecksSignal } from '@kiln/stacks'
import type HostService from 'kiln/services/host'
import type StackListService from 'kiln/services/stack-list'

/** The repo and the number of a GitHub stack. */
export interface StackModel {
  repo: string
  number: number
}

interface Params {
  owner: string
  repo: string
  number: string
}

/**
 * One GitHub stack (FR-17 and FR-18 of the ladders and insights PRD). The page reads the list
 * when it has none, the links of the repo, and then the PRD page of each plan of the stack. With
 * no account, or with a number that is not a stack number, the page shows the list.
 */
export default class StackRoute extends Route<StackModel | null> {
  @service declare host: HostService
  @service declare router: RouterService
  @service('stack-list') declare stackList: StackListService

  override async model(raw: Record<string, unknown>): Promise<StackModel | null> {
    const params = raw as unknown as Params
    const number = Number(params.number)
    if (!this.host.ready || !Number.isInteger(number) || number < 1) {
      void this.router.replaceWith('index')
      return null
    }
    const repo = `${params.owner}/${params.repo}`
    // With no full list, the page waits for it: the first rows have no checks. A list of the cache
    // shows at once, and its update runs.
    if (this.stackList.updatedAt === null) await this.stackList.load()
    else if (!this.stackList.fresh) void this.stackList.load()
    await this.stackList.ensureLinks(repo)
    const group = this.stackList.stackOf(repo, number)
    if (group) {
      // The names of the failed checks of the Checks tile: one PR query for each failing pull request.
      for (const member of group.members)
        if (member.signals.checks === ChecksSignal.Fail)
          void this.stackList.readFailedChecks(member.pr)
      await this.stackList.readPlanPages(group)
    }
    return { repo, number }
  }
}
