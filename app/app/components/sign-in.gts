import Component from '@glimmer/component'
import { service } from '@ember/service'
import { on } from '@ember/modifier'
import { Alert, Button, Card, Spinner } from '@ember-joinery/ember'
import { HOSTED_SERVER, REVOKE_URL, SignInState } from '@kiln/web'
import type HostService from 'kiln/services/host'

/** The sign-in screen of the PWA (FR-3): one button, the server and the last message. */
export default class SignInScreen extends Component {
  @service declare host: HostService

  /** The machine moves to GitHub, or decides at the start: the button waits. */
  get busy(): boolean {
    const machine = this.host.signIn
    return (
      machine !== null &&
      !machine.matches(SignInState.SignedOut) &&
      !machine.matches(SignInState.Failed)
    )
  }

  get error(): string | null {
    return this.host.signIn?.error ?? null
  }

  get serverLabel(): string {
    const server = this.host.signIn?.server ?? HOSTED_SERVER
    return server === HOSTED_SERVER ? 'Hosted (Kiln)' : server
  }

  signIn = (): void => {
    this.host.signIn?.signIn()
  }

  <template>
    <section class='kiln-sign-in' data-test-kiln-sign-in>
      <Card class='kiln-sign-in-card' as |c|>
        <c.Header>
          <c.Title>
            <h1 class='kiln-sign-in-title' data-test-kiln-sign-in-title>Review stacks of pull
              requests</h1>
          </c.Title>
          <c.Description>The stack list, each pull request, and the documents of its plan.</c.Description>
        </c.Header>
        <c.Content class='kiln-sign-in-body'>
          {{#if this.error}}
            <Alert @variant='destructive' class='kiln-error' as |alert|>
              <alert.Description data-test-kiln-sign-in-error>{{this.error}}</alert.Description>
            </Alert>
          {{else if this.host.signedOut}}
            <Alert role='status' as |notice|>
              <notice.Description data-test-kiln-sign-in-notice>
                You signed out. Kiln deleted its tokens on this device. To remove the access of Kiln
                too,
                <a
                  href={{REVOKE_URL}}
                  target='_blank'
                  rel='noopener noreferrer'
                  data-test-kiln-sign-in-revoke
                >revoke the Kiln app on GitHub</a>.
              </notice.Description>
            </Alert>
          {{/if}}
          <Button
            class='kiln-sign-in-button'
            disabled={{this.busy}}
            aria-busy={{if this.busy 'true' 'false'}}
            {{on 'click' this.signIn}}
          >
            {{#if this.busy}}
              <Spinner @label='Kiln signs you in' />
            {{/if}}
            Sign in with GitHub
          </Button>
          <p class='kiln-muted'>Kiln signs in through the Kiln GitHub App. GitHub asks you to
            approve it one time.</p>
        </c.Content>
        <c.Footer>
          <p class='kiln-muted' data-test-kiln-sign-in-server>Server: {{this.serverLabel}}</p>
        </c.Footer>
      </Card>
    </section>
  </template>
}
