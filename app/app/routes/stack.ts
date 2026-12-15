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
    // A list of the cache is not fresh: the page reads the list of GitHub first.
    if (!this.stackList.fresh) await this.stackList.load()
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
