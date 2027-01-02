import type { TOC } from '@ember/component/template-only'
import Component from '@glimmer/component'
import { service } from '@ember/service'
import { on } from '@ember/modifier'
import { asButton, Breadcrumb, Button, ItemGroup, Spinner } from '@ember-joinery/ember'
import { ADD_CONNECTION_URL, type Connection } from '@kiln/github'
import ConnectionConfirm from 'kiln/components/connections/confirm'
import ConnectionRow from 'kiln/components/connections/row'
import { countText, doneText, noteOf } from 'kiln/components/connections/text'
import ShellToolbar from 'kiln/components/shell/toolbar'
import LinkOut from 'kiln/components/stack-list/link-out'
import type ConnectionsService from 'kiln/services/connections'
import { ConnectionsState } from 'kiln/services/connections'
import type HostService from 'kiln/services/host'

/** The installs that the user can see, and the note of the last remove. */
const ConnectionList: TOC<{
  Args: {
    count: string
    list: Connection[]
    canRemove: boolean
    onRemove: (connection: Connection) => void
    dropped: string | null
    notice: string | null
  }
}> = <template>
  <section class='kiln-connections-group' aria-labelledby='cn-h-list'>
    <h2
      id='cn-h-list'
      class='kiln-connections-eyebrow'
      data-test-kiln-connections-count
    >{{@count}}</h2>
    {{#if @list.length}}
      {{! Joinery ItemGroup: a short list with no sort and no selection, so a Lattice
                grid adds nothing. }}
      <ItemGroup class='kiln-connections-list'>
        {{#each @list as |connection|}}
          <ConnectionRow
            @connection={{connection}}
            @canRemove={{@canRemove}}
            @onRemove={{@onRemove}}
          />
        {{/each}}
      </ItemGroup>
    {{else}}
      <p class='kiln-connections-none'>Kiln has no connection now. Add a connection to read the
        repositories of an account.</p>
    {{/if}}
    {{#if @dropped}}
      <p class='kiln-connections-help'>{{@dropped}}</p>
    {{/if}}
    {{#if @notice}}
      <p
        class='kiln-connections-notice'
        role='status'
        data-test-kiln-connections-notice
      >{{@notice}}</p>
    {{/if}}
  </section>
</template>

const Disconnect: TOC<{ Args: { onDisconnect: () => void } }> = <template>
  <section class='kiln-connections-disconnect' aria-labelledby='cn-h-disconnect'>
    <div class='kiln-connections-disconnect-words'>
      <h2 id='cn-h-disconnect'>Disconnect Kiln from GitHub</h2>
      <p>GitHub removes the permission of Kiln to act for you, and Kiln signs you out. The
        connections stay: the other people of each account keep Kiln.</p>
    </div>
    <Button
      @variant='destructive'
      class='kiln-connections-danger'
      {{on 'click' @onDisconnect}}
    >Disconnect Kiln</Button>
  </section>
</template>

/**
 * The Connections settings (board Connections): the installs of the Kiln GitHub App that the
 * user can see, Add a connection, and on each one Change repositories on GitHub and Remove. At
 * the end, Disconnect Kiln from GitHub. Each remove asks for a confirm. GitHub lets only a
 * personal token remove one repository, so Kiln links to the settings page of the install.
 */
export default class Connections extends Component {
  @service declare connections: ConnectionsService
  @service declare host: HostService

  /** A host app can use a different GitHub App: then it gives the page, or Kiln has no link. */
  get addUrl(): string | null {
    const { app } = this.host
    return app === null ? ADD_CONNECTION_URL : (app.installUrl ?? null)
  }

  get loading(): boolean {
    const { state } = this.connections
    return state === ConnectionsState.Idle || state === ConnectionsState.Loading
  }

  get failed(): boolean {
    return this.connections.state === ConnectionsState.Failed
  }

  get list(): Connection[] {
    return this.connections.connections
  }

  get count(): string {
    return countText(this.list.length)
  }

  get dropped(): string | null {
    const { dropped } = this.connections
    if (dropped === 0) return null
    return dropped === 1
      ? 'Kiln cannot read 1 connection, such as an install on an enterprise.'
      : `Kiln cannot read ${dropped} connections, such as an install on an enterprise.`
  }

  get disconnected(): boolean {
    return this.connections.state === ConnectionsState.Disconnected
  }

  get canRemove(): boolean {
    return this.connections.abilities.remove && !this.disconnected
  }

  get canDisconnect(): boolean {
    return this.connections.abilities.disconnect && !this.disconnected
  }

  get note(): string | null {
    return noteOf(this.connections.abilities)
  }

  get notice(): string | null {
    const { done } = this.connections
    return done === null ? null : doneText(done, this.host.demo !== null)
  }

  get busy(): boolean {
    return this.connections.state === ConnectionsState.Removing
  }

  get error(): string {
    return `Kiln cannot read the connections of the Kiln GitHub App. ${this.connections.error ?? ''}`.trim()
  }

  remove = (connection: Connection): void => {
    this.connections.ask({ kind: 'remove', connection })
  }

  disconnect = (): void => {
    this.connections.ask({ kind: 'disconnect' })
  }

  confirm = (): void => {
    void this.connections.confirm()
  }

  tryAgain = (): void => {
    void this.connections.load()
  }

  <template>
    <div class='kiln-page kiln-connections-page' data-test-kiln-connections>
      <ShellToolbar>
        <:default><Breadcrumb class='kiln-crumbs' as |b|>
            <b.List>
              <b.Item>Settings</b.Item>
              <b.Separator>/</b.Separator>
              <b.Item><b.Page data-test-kiln-title>Connections</b.Page></b.Item>
            </b.List>
          </Breadcrumb></:default>
        <:actions>
          {{#if this.addUrl}}
            <LinkOut @url={{this.addUrl}} @text='Add a connection ↗' {{asButton}} />
          {{/if}}
        </:actions>
      </ShellToolbar>

      <div class='kiln-connections-frame'>
        <section class='kiln-connections'>
          <div class='kiln-connections-head'>
            <h1>Connections</h1>
            <p>Kiln reads only the repositories where the Kiln GitHub App is installed. Each
              connection is one install on your account or on an organization.</p>
          </div>

          {{#if this.loading}}
            <p class='kiln-connections-loading' aria-busy='true' data-test-kiln-connections-loading>
              <Spinner />
              Kiln reads the connections.</p>
          {{else if this.failed}}
            <div class='kiln-connections-error' role='alert'>
              <p data-test-kiln-connections-error>{{this.error}}</p>
              <Button @variant='outline' {{on 'click' this.tryAgain}}>Try again</Button>
            </div>
          {{else}}
            {{#if this.note}}
              <p class='kiln-connections-note' role='note' data-test-kiln-connections-note>
                {{this.note}}</p>
            {{/if}}

            <ConnectionList
              @count={{this.count}}
              @list={{this.list}}
              @canRemove={{this.canRemove}}
              @onRemove={{this.remove}}
              @dropped={{this.dropped}}
              @notice={{this.notice}}
            />

            {{#if this.canDisconnect}}
              <Disconnect @onDisconnect={{this.disconnect}} />
            {{/if}}
          {{/if}}
        </section>
      </div>
    </div>

    <ConnectionConfirm
      @target={{this.connections.target}}
      @login={{this.host.account}}
      @busy={{this.busy}}
      @error={{this.connections.error}}
      @onConfirm={{this.confirm}}
      @onCancel={{this.connections.cancel}}
    />
  </template>
}
