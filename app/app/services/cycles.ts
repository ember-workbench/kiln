import Service, { service } from '@ember/service'
import type Owner from '@ember/owner'
import { registerDestructor } from '@ember/destroyable'
import { tracked } from '@glimmer/tracking'
import { waitForPromise } from '@ember/test-waiters'
import { waitFor } from '@switchyard-ts/core'
import { machine } from '@switchyard-ts/ember'
import type { CyclesAnswer } from '@kiln/flags/cycles'
import type { CyclesState } from '@kiln/flags/cycles-load'
import { CyclesLoad, settledOf } from '@kiln/flags/cycles-load'
import type HostService from 'kiln/services/host'

/**
 * The feature cycles (Kiln Tracker WI-32): the answer of GET /cycles of the Kiln server, for the
 * first team of the user.
 */
export default class CyclesService extends Service {
  @service declare host: HostService

  /** The load. It stops when the service goes. */
  machine = machine(this, new CyclesLoad(() => this.host.host?.kilnServer))

  // The page reads these copies of the machine. The machine lives in `@kiln/flags`, so its
  // fields are not tracked, and a transition copies them here.
  @tracked state: CyclesState = this.machine.state
  @tracked answer: CyclesAnswer | null = null
  @tracked error: string | null = null

  constructor(owner: Owner) {
    super(owner)
    const stop = this.machine.subscribe(load => {
      this.state = load.state
      this.answer = load.answer
      this.error = load.error
    })
    registerDestructor(this, stop)
  }

  load = (): Promise<void> => {
    this.machine.open()
    return waitForPromise(waitFor(this.machine, settledOf).then(() => {}))
  }
}

declare module '@ember/service' {
  interface Registry {
    cycles: CyclesService
  }
}
