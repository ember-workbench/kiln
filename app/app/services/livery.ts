import Service, { service } from '@ember/service'
import { tracked } from '@glimmer/tracking'
import { toast } from '@ember-joinery/ember'
import {
  LIVERY_PATH,
  loadTeamLivery,
  pickLivery,
  readLivery,
  type Livery,
  type LiveryPart,
} from '@kiln/stacks'
import type { Host } from '@kiln/host'
import type HostService from 'kiln/services/host'
import type StackListService from 'kiln/services/stack-list'

/** A livery that the White label screen shows before a save (TP-8). */
export interface LiveryDraft {
  livery: Livery
  /** Show "Built on Kiln" at the bottom of the sidebar. */
  builtOnKiln: boolean
}

/**
 * The livery of the app (FR-7 of the three-pane PRD, ADR-0009): the team livery of the Kiln
 * server, then the livery block of the repo, then the Kiln look. `LiveryStyle` puts it on the
 * page: the CSS variables and the window title. The sidebar shows its name and its logo. The
 * White label screen shows a draft on the whole app, and saves it for the team (FR-8).
 */
export default class LiveryService extends Service {
  @service('stack-list') declare stackList: StackListService
  @service('host') declare hosts: HostService

  /** The values of the team livery of the Kiln server that Kiln could read. */
  @tracked server: LiveryPart = {}
  /** The draft of the White label screen, or null. */
  @tracked draft: LiveryDraft | null = null
  /** The saved choice of "Built on Kiln". */
  @tracked savedBuiltOnKiln = true

  /**
   * The livery block of the repo: the first repo of the list that has one.
   * shortcut: one livery for all repos of the list; use the repo of the page if a person asks.
   */
  get repo(): LiveryPart {
    for (const links of this.stackList.repoLinks.values())
      if (links.state !== 'error' && links.livery) return links.livery
    return {}
  }

  /** The livery of the sources, with no draft. */
  get saved(): Livery {
    return pickLivery(this.server, this.repo)
  }

  /** The livery that the app shows: the draft, else the saved livery. */
  get livery(): Livery {
    return this.draft?.livery ?? this.saved
  }

  get builtOnKiln(): boolean {
    return this.draft?.builtOnKiln ?? this.savedBuiltOnKiln
  }

  /** The read of the team livery. The White label screen waits for it before it fills its form. */
  loading: Promise<void> = Promise.resolve()

  /** Reads the team livery of the Kiln server. With no server, or no livery, nothing changes. */
  loadFrom = (host: Host): Promise<void> =>
    (this.loading = (async () => {
      const { livery, builtOnKiln } = await loadTeamLivery(host.kilnServer)
      this.server = livery
      if (builtOnKiln !== null) this.savedBuiltOnKiln = builtOnKiln
    })())

  /** Shows a draft on the whole app, or the saved livery again with null. */
  preview = (draft: LiveryDraft | null): void => {
    this.draft = draft
  }

  /**
   * Saves the livery for the team: PUT /team/livery of the Kiln server. The app keeps it at once.
   * A build with no server (the desktop) keeps it until a reload. The demo has a recorded answer.
   */
  save = async ({ livery, builtOnKiln }: LiveryDraft): Promise<void> => {
    const { name, accent, accentDark, paper, logo } = livery
    const body = {
      name,
      accent,
      ...(accentDark === null ? {} : { accentDark }),
      paper,
      ...(logo === null ? {} : { logo }),
      builtOnKiln,
    }
    const server = this.hosts.host?.kilnServer
    if (server) {
      const status = await server.request('PUT', LIVERY_PATH, body).then(
        answer => answer.status,
        () => 0,
      )
      if (status !== 200) {
        toast.error('The Kiln server did not save the livery. Try again.')
        return
      }
    }
    this.server = readLivery(body)
    this.savedBuiltOnKiln = builtOnKiln
    this.draft = null
    if (!server)
      toast('Saved. Kiln keeps this livery until a reload: this build has no Kiln server.')
    else if (this.hosts.demo) toast('Saved. The demo keeps this livery until a reload.')
    else toast('Saved the livery for the team.')
  }
}

declare module '@ember/service' {
  interface Registry {
    livery: LiveryService
  }
}
