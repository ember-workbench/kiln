import { ComponentHarness, Harness, role, testId } from '@harnessed-ts/core'

const joined = (text: string) => text.replace(/\s+/g, ' ').trim()

/** The sign-in screen of the PWA (FR-3): the button, the server line and the messages. */
@Harness({ host: testId('kiln-sign-in') })
export class SignInHarness extends ComponentHarness {
  /** The title of the card. */
  async title(): Promise<string> {
    return this.#text('kiln-sign-in-title')
  }

  /** The server line, for example "Server: Hosted (Kiln)". */
  async server(): Promise<string> {
    return this.#text('kiln-sign-in-server')
  }

  /** The error of the last sign-in, or "". */
  async error(): Promise<string> {
    return this.#text('kiln-sign-in-error')
  }

  /** The text after a sign-out, or "". */
  async notice(): Promise<string> {
    return this.#text('kiln-sign-in-notice')
  }

  /** The link to the page of GitHub where the user revokes the app, or "". */
  async revokeUrl(): Promise<string> {
    const link = this.elementBy(testId('kiln-sign-in-revoke'))
    return (await link.count()) === 0 ? '' : ((await link.attribute('href')) ?? '')
  }

  /** True while Kiln signs in: the button is busy. */
  async busy(): Promise<boolean> {
    return (await this.#button().attribute('aria-busy')) === 'true'
  }

  /** Clicks Sign in with GitHub. */
  async signIn(): Promise<void> {
    await this.#button().click()
  }

  #button() {
    return this.elementBy(role('button', { name: /Sign in with GitHub/ }))
  }

  async #text(id: string): Promise<string> {
    const part = this.elementBy(testId(id))
    return (await part.count()) === 0 ? '' : joined(await part.text())
  }
}

/** The open account menu: the note of the demo of the site and its links (the boards have no banner). */
@Harness({ host: testId('kiln-account-content') })
export class AccountMenuContentHarness extends ComponentHarness {
  /** The note of the demo of the site, or an empty text in the app. */
  async demoNote(): Promise<string> {
    const note = this.elementBy(testId('kiln-demo-note'))
    return (await note.count()) === 0 ? '' : joined(await note.text())
  }

  /** The GitHub points that remain (NFR-6), for example "4,988 GitHub points left". */
  async points(): Promise<string> {
    const points = this.elementBy(testId('kiln-points'))
    return (await points.count()) === 0 ? '' : joined(await points.text())
  }

  /** Selects an item of the open menu, for example "Connections". */
  async choose(name: string): Promise<void> {
    await this.elementBy(role('menuitem', { name })).click()
  }

  /** The URL of a link item of the open menu, for example "About Kiln". */
  async linkUrl(name: string): Promise<string> {
    return (await this.elementBy(role('menuitem', { name })).attribute('href')) ?? ''
  }
}
