import type { TOC } from '@ember/component/template-only'
import Component from '@glimmer/component'
import { service } from '@ember/service'
import type Owner from '@ember/owner'
import { tracked } from '@glimmer/tracking'
import { on } from '@ember/modifier'
import { waitForPromise } from '@ember/test-waiters'
import { machine, matches, SwitchyardAnnouncer } from '@switchyard-ts/ember'
import {
  Alert,
  Button,
  Empty,
  FieldSeparator,
  InputGroup,
  Kbd,
  Spinner,
} from '@ember-joinery/ember'
import { DeviceSignIn, DeviceSignInState } from '@kiln/host'
import { REVOKE_URL } from '@kiln/web'
import type ClipboardService from 'kiln/services/clipboard'
import type HostService from 'kiln/services/host'

/** The command that adds a github.com account to gh. */
export const GH_LOGIN = 'gh auth login'

/** The text of each step for a screen reader (the Switchyard announcer). */
const STEPS = {
  checking: 'Kiln lists the accounts of gh.',
  requesting: 'Kiln asks GitHub for a code.',
  waiting: 'Kiln shows the code. Enter it on GitHub.',
  signingIn: 'Kiln uses the account that you approved.',
  signedIn: 'You signed in.',
  failed: 'The sign-in stopped.',
}

/** The code of the device flow, which the user enters on GitHub (DEC-25). */
const DeviceCode: TOC<{
  Args: {
    code: NonNullable<DeviceSignIn['code']>
    status: string
    onCopy: () => Promise<void>
    onCancel: () => void
  }
}> = <template>
  <div class='kiln-device' data-test-kiln-device>
    <p class='kiln-muted'>Enter this code on GitHub:</p>
    {{! The user types the code on GitHub, so it is keyboard input: a Joinery Kbd. }}
    <Kbd class='kiln-device-code kiln-mono' data-test-kiln-device-code>
      {{@code.userCode}}
    </Kbd>
    <div class='kiln-device-actions'>
      <Button @as='a' href={{@code.verificationUri}} target='_blank' rel='noopener noreferrer'>Open
        GitHub to enter the code</Button>
      <Button @variant='outline' {{on 'click' @onCopy}}>Copy the code</Button>
      <Button @variant='ghost' {{on 'click' @onCancel}}>Cancel</Button>
    </div>
    <div class='kiln-device-wait'>
      <Spinner @label='Kiln waits for GitHub' />
      <p role='status' class='kiln-muted' data-test-kiln-device-status>
        {{@status}}
      </p>
    </div>
  </div>
</template>

/** The command that adds an account to gh, and Check again (FR-2). */
const GhCommand: TOC<{
  Args: { checking: boolean; status: string; onCopy: () => Promise<void>; onCheck: () => void }
}> = <template>
  <InputGroup class='kiln-gh-command' as |g|>
    <g.Input
      @value={{GH_LOGIN}}
      readonly
      spellcheck='false'
      aria-label='The command to sign in to gh'
      class='kiln-mono'
    />
    <g.Addon @align='inline-end'>
      <g.Button aria-label='Copy the command' {{on 'click' @onCopy}}>Copy</g.Button>
    </g.Addon>
  </InputGroup>
  <Button
    @variant='outline'
    disabled={{@checking}}
    aria-busy={{if @checking 'true' 'false'}}
    {{on 'click' @onCheck}}
  >
    {{#if @checking}}
      <Spinner @label='Kiln lists the accounts of gh' />
    {{/if}}
    Check again
  </Button>
  <p role='status' class='kiln-muted' data-test-kiln-gh-sign-in-status>{{@status}}</p>
</template>

const AppSignIn: TOC<{ Args: { starting: boolean; label: string; onSignIn: () => void } }> =
  <template>
    <FieldSeparator>or</FieldSeparator>
    <Button
      disabled={{@starting}}
      aria-busy={{if @starting 'true' 'false'}}
      {{on 'click' @onSignIn}}
    >
      {{#if @starting}}
        <Spinner @label='Kiln asks GitHub for a code' />
      {{/if}}
      {{@label}}
    </Button>
  </template>

/**
 * The desktop app with no account (FR-2). The user runs `gh auth login` in a terminal, then
 * clicks Check again. Or the user signs in with the Kiln GitHub App by the device flow (DEC-25):
 * the screen shows the code, and the user enters it on the page of GitHub. The main process keeps
 * the device code and the tokens; the page gets the code and the login only (NFR-1). A Switchyard
 * machine holds the step (rebuild FR-9). It stops when the screen goes.
 */
export default class GhSignIn extends Component {
  @service declare host: HostService
  @service declare clipboard: ClipboardService

  /** The result of the last Copy of the command, or null after Check again. */
  @tracked copied: string | null = null
  /** The result of the last Copy of the code, or null for a new code. */
  @tracked copiedCode: string | null = null

  /** The step of the screen. */
  signIn: DeviceSignIn

  constructor(owner: Owner, args: object) {
    super(owner, args)
    this.signIn = machine(
      this,
      new DeviceSignIn({
        device: this.host.deviceSignIn,
        checkAccounts: () => this.host.checkAccounts(),
        signedIn: account => this.host.signedInWithApp(account),
        track: waitForPromise,
      }),
    )
  }

  steps = STEPS

  /** The text after Copy or Check again. */
  get status(): string {
    if (this.copied !== null) return this.copied
    return matches(this.signIn, DeviceSignInState.Idle) && this.signIn.noAccount
      ? 'gh has no github.com account yet.'
      : ''
  }

  /** The text of the sign-in with the app, for example after Copy the code. */
  get deviceStatus(): string {
    if (!matches(this.signIn, DeviceSignInState.Waiting)) return ''
    return this.copiedCode ?? 'Kiln waits until you approve the app on GitHub.'
  }

  get checking(): boolean {
    return matches(this.signIn, DeviceSignInState.Checking)
  }

  get starting(): boolean {
    return matches(this.signIn, DeviceSignInState.Requesting)
  }

  get code() {
    return matches(this.signIn, DeviceSignInState.Waiting) ? this.signIn.code : null
  }

  get error(): string | null {
    return matches(this.signIn, DeviceSignInState.Failed) ? this.signIn.error : null
  }

  /** After an error, the button of the app starts the sign-in again. */
  get appLabel(): string {
    return matches(this.signIn, DeviceSignInState.Failed)
      ? 'Start again'
      : 'Sign in with the Kiln GitHub App'
  }

  copy = (): Promise<void> =>
    waitForPromise(
      this.clipboard.write(GH_LOGIN).then(
        () => (this.copied = 'Kiln copied the command.'),
        () => (this.copied = 'Kiln could not copy the command. Select it, then copy it.'),
      ),
    ).then(() => {})

  checkAgain = (): void => {
    this.copied = null
    this.signIn.check()
  }

  signInWithApp = (): void => {
    this.copiedCode = null
    this.signIn.signInWithApp()
  }

  copyCode = (): Promise<void> => {
    const code = this.code
    if (code === null) return Promise.resolve()
    return waitForPromise(
      this.clipboard.write(code.userCode).then(
        () => (this.copiedCode = 'Kiln copied the code.'),
        () => (this.copiedCode = 'Kiln could not copy the code. Type it on GitHub.'),
      ),
    ).then(() => {})
  }

  cancel = (): void => {
    this.signIn.cancel()
  }

  <template>
    <section class='kiln-list' data-test-kiln-gh-sign-in>
      <SwitchyardAnnouncer @machine={{this.signIn}} @messages={{this.steps}} />
      <h1 class='kiln-title' data-test-kiln-gh-sign-in-title>Sign in to GitHub</h1>
      <Empty class='kiln-empty' as |e|>
        <e.Header>
          <e.Title>Kiln has no GitHub account</e.Title>
          <e.Description data-test-kiln-gh-sign-in-description>Sign in with gh auth login, or sign
            in with the Kiln GitHub App.</e.Description>
        </e.Header>
        <e.Content class='kiln-gh-sign-in-actions'>
          {{#if this.host.signedOut}}
            <Alert role='status' as |notice|>
              <notice.Description data-test-kiln-gh-sign-in-notice>
                You signed out. Kiln deleted its tokens on this computer. To remove the access of
                Kiln too,
                <a href={{REVOKE_URL}} target='_blank' rel='noopener noreferrer'>revoke the Kiln app
                  on GitHub</a>.
              </notice.Description>
            </Alert>
          {{/if}}
          {{#if this.error}}
            <Alert @variant='destructive' class='kiln-error' as |alert|>
              <alert.Description data-test-kiln-gh-sign-in-error>{{this.error}}</alert.Description>
            </Alert>
          {{/if}}
          {{#if this.code}}
            <DeviceCode
              @code={{this.code}}
              @status={{this.deviceStatus}}
              @onCopy={{this.copyCode}}
              @onCancel={{this.cancel}}
            />
          {{else}}
            <GhCommand
              @checking={{this.checking}}
              @status={{this.status}}
              @onCopy={{this.copy}}
              @onCheck={{this.checkAgain}}
            />
            {{#if this.host.deviceSignIn}}
              <AppSignIn
                @starting={{this.starting}}
                @label={{this.appLabel}}
                @onSignIn={{this.signInWithApp}}
              />
            {{/if}}
          {{/if}}
        </e.Content>
      </Empty>
    </section>
  </template>
}
