import Component from '@glimmer/component'
import { on } from '@ember/modifier'
import { AlertDialog, Button } from '@ember-joinery/ember'
import type { ConnectionTarget } from '@kiln/host'
import { confirmAction, confirmText, confirmTitle } from 'kiln/components/connections/text'

/**
 * The confirm of a remove or of a disconnect (board Connections): it names the account and says
 * what stops working. The flow holds the dialog open while the Kiln server removes, and after a
 * refused remove, with the error and Try again.
 */
export default class ConnectionConfirm extends Component<{
  Args: {
    /** What the confirm removes, or null: the dialog is closed. */
    target: ConnectionTarget | null
    /** The login of the user, for the text of a disconnect. */
    login: string | null
    busy: boolean
    error: string | null
    onConfirm: () => void
    onCancel: () => void
  }
}> {
  get open(): boolean {
    return this.args.target !== null
  }

  get title(): string {
    return this.args.target ? confirmTitle(this.args.target) : ''
  }

  get text(): string {
    return this.args.target ? confirmText(this.args.target, this.args.login) : ''
  }

  get action(): string {
    if (this.args.error !== null) return 'Try again'
    return this.args.target ? confirmAction(this.args.target) : ''
  }

  /** Escape and Cancel close the dialog: the flow goes back to the list. */
  openChange = (open: boolean): void => {
    if (!open) this.args.onCancel()
  }

  <template>
    <AlertDialog
      @name='connection-confirm'
      @open={{this.open}}
      @onOpenChange={{this.openChange}}
      as |d|
    >
      <d.Content data-test-kiln-connection-confirm>
        <d.Header>
          <d.Title>{{this.title}}</d.Title>
          <d.Description data-test-kiln-connection-confirm-text>{{this.text}}</d.Description>
        </d.Header>
        {{#if @error}}
          <p
            class='kiln-connection-confirm-error'
            role='alert'
            data-test-kiln-connection-confirm-error
          >{{@error}}</p>
        {{/if}}
        <d.Footer>
          <d.Cancel disabled={{@busy}}>Cancel</d.Cancel>
          {{! A plain Button, not d.Action: d.Action closes the dialog at once, and the dialog must
          stay open while the Kiln server removes, and show a refused remove. }}
          <Button
            @variant='destructive'
            class='kiln-connections-danger'
            disabled={{@busy}}
            aria-busy={{if @busy 'true' 'false'}}
            data-test-kiln-connection-confirm-action
            {{on 'click' @onConfirm}}
          >{{this.action}}</Button>
        </d.Footer>
      </d.Content>
    </AlertDialog>
  </template>
}
