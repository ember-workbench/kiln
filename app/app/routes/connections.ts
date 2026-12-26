import Route from '@ember/routing/route'
import { service } from '@ember/service'
import type ConnectionsService from 'kiln/services/connections'

/**
 * The Connections settings (board Connections): each visit reads the installs of the Kiln GitHub
 * App again, because the user can change them on GitHub.
 */
export default class ConnectionsRoute extends Route {
  @service declare connections: ConnectionsService

  override model(): Promise<void> {
    return this.connections.load()
  }
}
