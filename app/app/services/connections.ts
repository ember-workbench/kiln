import Service, { service } from '@ember/service'
import type Owner from '@ember/owner'
import { registerDestructor } from '@ember/destroyable'
import { tracked } from '@glimmer/tracking'
import { waitForPromise } from '@ember/test-waiters'
import { waitFor } from '@switchyard-ts/core'
import { machine } from '@switchyard-ts/ember'
import type { Connection } from '@kiln/github'
import {
  ConnectionsFlow,
  ConnectionsState,
  settledConnections,
  type ConnectionAbilities,
  type ConnectionTarget,
} from '@kiln/host'
import type HostService from 'kiln/services/host'

export { ConnectionsState } from '@kiln/host'

/**
 * The Connections settings (board Connections): the installs of the Kiln GitHub App, and the flow
 * of a remove in one Switchyard statechart (`ConnectionsFlow` of @kiln/host). After a disconnect
 * the app signs out. The demo keeps the user signed in until a reload.
 */
export default class ConnectionsService extends Service {
  @service declare host: HostService

  flow = machine(
    this,
    new ConnectionsFlow({
      rest: (method, path) => this.host.rest(method, path, {}),
      host: () => this.host.host,
    }),
  )

  // The page reads these copies of the machine. The machine lives in `@kiln/host`, so its fields
  // are not tracked, and each transition copies them here.
  @tracked state: ConnectionsState = this.flow.state
  @tracked connections: Connection[] = []
  @tracked dropped = 0
  @tracked abilities: ConnectionAbilities = this.flow.abilities
  @tracked target: ConnectionTarget | null = null
  @tracked done: ConnectionTarget | null = null
  @tracked error: string | null = null

  constructor(owner: Owner) {
    super(owner)
    const stop = this.flow.subscribe(flow => {
      const disconnected =
        flow.matches(ConnectionsState.Disconnected) && this.state !== ConnectionsState.Disconnected
      this.state = flow.state
      this.connections = flow.connections
      this.dropped = flow.dropped
      this.abilities = flow.abilities
      this.target = flow.target
      this.done = flow.done
      this.error = flow.error
      // The grant is gone: the tokens of Kiln do not work now. The demo has no sign-in.
      if (disconnected && !this.host.demo) void waitForPromise(this.host.signOut())
    })
    registerDestructor(this, stop)
  }

  /** Reads the connections again. A read or a remove that runs goes on. */
  load = (): Promise<void> => {
    if (this.flow.can.open) this.flow.open()
    return this.#settled()
  }

  ask = (target: ConnectionTarget): void => {
    if (this.flow.can.ask) this.flow.ask(target)
  }

  cancel = (): void => {
    if (this.flow.can.cancel) this.flow.cancel()
  }

  confirm = (): Promise<void> => {
    if (this.flow.can.confirm) this.flow.confirm()
    return this.#settled()
  }

  #settled(): Promise<void> {
    return waitForPromise(waitFor(this.flow, settledConnections).then(() => {}))
  }
}

declare module '@ember/service' {
  interface Registry {
    connections: ConnectionsService
  }
}
