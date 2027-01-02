import { ComponentHarness, Harness, role, testId } from '@harnessed-ts/core'

const flat = (text: string) => text.replace(/\s+/g, ' ').trim()

/** One connection of the list: its account, its links and its Remove button. */
@Harness({ host: testId('kiln-connection') })
export class ConnectionRowHarness extends ComponentHarness {
  /** The login of the account of the install. */
  async login(): Promise<string> {
    return (await this.self.attribute('data-login')) ?? ''
  }

  async settingsUrl(): Promise<string> {
    const link = this.elementBy(role('link', { name: /Change repositories on GitHub/ }))
    return (await link.attribute('href')) ?? ''
  }

  async canRemove(): Promise<boolean> {
    return (await this.elementBy(role('button', { name: 'Remove' })).count()) > 0
  }

  async remove(): Promise<void> {
    await this.elementBy(role('button', { name: 'Remove' })).click()
  }
}

/**
 * The Connections settings (board Connections, `#/settings/connections`): the installs of the
 * Kiln GitHub App, Add a connection, Change repositories on GitHub and Remove on each, and
 * Disconnect Kiln from GitHub.
 */
@Harness({ host: testId('kiln-connections') })
export class ConnectionsHarness extends ComponentHarness {
  /** Each connection: "joegaudet 3 repositories Personal account · Installed on 4 December 2026". */
  async connections(): Promise<string[]> {
    return (await this.elementBy(testId('kiln-connection-text')).texts()).map(flat)
  }

  /** The heading of the list, for example "2 connections". */
  async heading(): Promise<string> {
    return this.#text('kiln-connections-count')
  }

  /** The note when Kiln cannot remove a connection, or an empty text. */
  async note(): Promise<string> {
    return this.#text('kiln-connections-note')
  }

  /** The error of the read of the connections, or an empty text. */
  async error(): Promise<string> {
    return this.#text('kiln-connections-error')
  }

  /** The note of the last remove, for example "Removed the connection to ember-workbench.". */
  async notice(): Promise<string> {
    return this.#text('kiln-connections-notice')
  }

  /** True while Kiln reads the connections. */
  async loading(): Promise<boolean> {
    return (await this.elementBy(testId('kiln-connections-loading')).count()) > 0
  }

  /** True when the page has the link Add a connection. */
  async canAdd(): Promise<boolean> {
    return (await this.elementBy(role('link', { name: /Add a connection/ })).count()) > 0
  }

  /** The address of Add a connection. */
  async addUrl(): Promise<string> {
    return (
      (await this.elementBy(role('link', { name: /Add a connection/ })).attribute('href')) ?? ''
    )
  }

  /** The address of Change repositories on GitHub of one connection. */
  async settingsUrl(login: string): Promise<string> {
    return (await this.#row(login)).settingsUrl()
  }

  /** True when the connection has a Remove button. */
  async canRemove(login: string): Promise<boolean> {
    return (await this.#row(login)).canRemove()
  }

  /** Clicks Remove on one connection: the confirm opens. */
  async remove(login: string): Promise<void> {
    await (await this.#row(login)).remove()
  }

  /** True when the page has Disconnect Kiln. */
  async canDisconnect(): Promise<boolean> {
    return (await this.elementBy(role('button', { name: 'Disconnect Kiln' })).count()) > 0
  }

  /** Clicks Disconnect Kiln: the confirm opens. */
  async disconnect(): Promise<void> {
    await this.elementBy(role('button', { name: 'Disconnect Kiln' })).click()
  }

  /** Clicks Try again after a failed read. */
  async tryAgain(): Promise<void> {
    await this.elementBy(role('button', { name: 'Try again' })).click()
  }

  async #row(login: string): Promise<ConnectionRowHarness> {
    const [row] = await this.childHarness(ConnectionRowHarness).filter(
      async item => (await item.login()) === login,
    )
    if (!row) throw new Error(`The page has no connection ${login}`)
    return row
  }

  async #text(id: string): Promise<string> {
    const part = this.elementBy(testId(id))
    return (await part.count()) === 0 ? '' : flat(await part.text())
  }
}

/**
 * The confirm of a remove or of a disconnect: it names the account and says what stops working.
 * The dialog is in the portal of the app, so it is a root harness.
 */
@Harness({ host: testId('kiln-connection-confirm') })
export class ConnectionConfirmHarness extends ComponentHarness {
  async title(): Promise<string> {
    return flat(await this.elementBy(role('heading')).first().text())
  }

  /** What stops working. */
  async description(): Promise<string> {
    return flat(await this.elementBy(testId('kiln-connection-confirm-text')).text())
  }

  /** The error of the last try, or an empty text. */
  async error(): Promise<string> {
    const part = this.elementBy(testId('kiln-connection-confirm-error'))
    return (await part.count()) === 0 ? '' : flat(await part.text())
  }

  /** The name of the button that removes, for example "Remove ember-workbench". */
  async action(): Promise<string> {
    return flat(await this.elementBy(testId('kiln-connection-confirm-action')).text())
  }

  /** True while the Kiln server removes. */
  async busy(): Promise<boolean> {
    return (
      (await this.elementBy(testId('kiln-connection-confirm-action')).attribute('aria-busy')) ===
      'true'
    )
  }

  async confirm(): Promise<void> {
    await this.elementBy(testId('kiln-connection-confirm-action')).click()
  }

  async cancel(): Promise<void> {
    await this.elementBy(role('button', { name: 'Cancel' })).click()
  }
}
