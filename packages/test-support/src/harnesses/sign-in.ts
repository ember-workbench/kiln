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

  /** True when the sign-in button is visible. */
  async canSignIn(): Promise<boolean> {
    const button = this.#button()
    return (await button.count()) === 1 && (await button.isVisible())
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

/** The account menu of the PWA (FR-3): its trigger shows the login. */
@Harness({ host: testId('kiln-account-menu') })
export class AccountMenuHarness extends ComponentHarness {
  /** The login on the trigger. */
  async login(): Promise<string> {
    return joined(await this.elementBy(testId('kiln-account-login')).text())
  }
}
