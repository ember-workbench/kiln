import Service, { service } from '@ember/service'
import { tracked } from '@glimmer/tracking'
import { loadServerLivery, pickLivery, type Livery, type LiveryPart } from '@kiln/stacks'
import type { Host } from '@kiln/host'
import type StackListService from 'kiln/services/stack-list'

/**
 * The livery of the app (FR-7 of the three-pane PRD, ADR-0009): the team livery of the Kiln
 * server, then the livery block of the repo, then the Kiln look. `LiveryStyle` puts it on the
 * page: the CSS variables and the window title. The sidebar shows its name and its logo.
 */
export default class LiveryService extends Service {
  @service('stack-list') declare stackList: StackListService

  /** The values of the team livery of the Kiln server that Kiln could read. */
  @tracked server: LiveryPart = {}

  /**
   * The livery block of the repo: the first repo of the list that has one.
   * shortcut: one livery for all repos of the list; use the repo of the page if a person asks.
   */
  get repo(): LiveryPart {
    for (const links of this.stackList.repoLinks.values())
      if (links.state !== 'error' && links.livery) return links.livery
    return {}
  }

  /** The livery that the app shows. */
  get livery(): Livery {
    return pickLivery(this.server, this.repo)
  }

  /** Reads the team livery of the Kiln server. With no server, or no livery, nothing changes. */
  loadFrom = async (host: Host): Promise<void> => {
    this.server = await loadServerLivery(host.kilnServer)
  }
}

declare module '@ember/service' {
  interface Registry {
    livery: LiveryService
  }
}
