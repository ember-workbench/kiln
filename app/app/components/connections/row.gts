import Component from '@glimmer/component'
import { on } from '@ember/modifier'
import { fn } from '@ember/helper'
import { asButton, Avatar, Badge, Button, Item } from '@ember-joinery/ember'
import type { Connection } from '@kiln/github'
import LinkOut from 'kiln/components/stack-list/link-out'
import { installedOn, kindText, reposText } from 'kiln/components/connections/text'

/**
 * One connection of the list (board Connections): the avatar, the account, the repositories and
 * the date of the install, then Change repositories on GitHub and Remove. The avatar shows the
 * first letter, as the board does: the demo calls no network for an image.
 */
export default class ConnectionRow extends Component<{
  Args: {
    connection: Connection
    /** Shows Remove. With no private key on the Kiln server, the page has no Remove. */
    canRemove: boolean
    onRemove: (connection: Connection) => void
  }
}> {
  get initial(): string {
    return this.args.connection.login.charAt(0).toUpperCase()
  }

  get repos(): string {
    return reposText(this.args.connection)
  }

  get kind(): string {
    return kindText(this.args.connection)
  }

  get date(): string {
    return installedOn(this.args.connection.installedAt)
  }

  <template>
    <Item
      role='listitem'
      class='kiln-connection'
      data-login={{@connection.login}}
      data-test-kiln-connection
      as |i|
    >
      <i.Media>
        <Avatar @size='lg' class='kiln-connection-avatar' data-kind={{@connection.kind}} as |a|>
          <a.Fallback aria-hidden='true'>{{this.initial}}</a.Fallback>
        </Avatar>
      </i.Media>
      <i.Content class='kiln-connection-content' data-test-kiln-connection-text>
        <i.Title class='kiln-connection-title'><b>{{@connection.login}}</b>
          <Badge @variant='outline' class='kiln-connection-repos'>{{this.repos}}</Badge></i.Title>
        <i.Description class='kiln-connection-meta'>{{this.kind}}
          · Installed on
          {{this.date}}</i.Description>
      </i.Content>
      <i.Actions class='kiln-connection-actions'>
        <LinkOut
          @url={{@connection.settingsUrl}}
          @text='Change repositories on GitHub ↗'
          {{asButton variant='outline'}}
        />
        {{#if @canRemove}}
          <Button
            @variant='outline'
            class='kiln-connection-remove'
            {{on 'click' (fn @onRemove @connection)}}
          >Remove</Button>
        {{/if}}
      </i.Actions>
    </Item>
  </template>
}
