import Service, { service } from '@ember/service'
import type Owner from '@ember/owner'
import { registerDestructor } from '@ember/destroyable'
import { tracked } from '@glimmer/tracking'
import { waitForPromise } from '@ember/test-waiters'
import { waitFor } from '@switchyard-ts/core'
import { machine } from '@switchyard-ts/ember'
import type { FlagControl, OperateAnswer } from '@kiln/flags/operate'
import { OperateLoad, OperateState, settledOf } from '@kiln/flags/operate-load'
import type HostService from 'kiln/services/host'

export { OperateState } from '@kiln/flags/operate-load'

/**
 * Operate (Kiln Tracker FR-3, WI-6): the answer of GET /operate of the Kiln server, and the
 * controls of a Benchdog rollout. The server checks that the user is an owner; a 403 shows
 * "Owners only" and no flag.
 */
export default class OperateService extends Service {
  @service declare host: HostService

  /** The load. It stops when the service goes. */
  machine = machine(this, new OperateLoad(() => this.host.host?.kilnServer))

  // The page reads these copies of the machine. The machine lives in `@kiln/flags`, so its
  // fields are not tracked, and a transition copies them here.
  @tracked state: OperateState = this.machine.state
  @tracked answer: OperateAnswer | null = null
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

  /** True while a control runs. */
  get busy(): boolean {
    return this.state === OperateState.Running
  }

  load = (environment?: string): Promise<void> => {
    this.machine.open(environment)
    return waitForPromise(waitFor(this.machine, settledOf).then(() => {}))
  }

  run = (key: string, control: FlagControl): Promise<void> => {
    if (!this.machine.matches(OperateState.Ready)) return Promise.resolve()
    this.machine.run(key, control)
    return waitForPromise(waitFor(this.machine, settledOf).then(() => {}))
  }
}

declare module '@ember/service' {
  interface Registry {
    operate: OperateService
  }
}
