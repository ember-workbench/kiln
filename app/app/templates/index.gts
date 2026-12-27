import Component from '@glimmer/component'
import type { TOC } from '@ember/component/template-only'
import { service } from '@ember/service'
import { Empty } from '@ember-joinery/ember'
import GhSignIn from 'kiln/components/gh-sign-in'
import Offline from 'kiln/components/offline'
import SignInScreen from 'kiln/components/sign-in'
import ShellToolbar from 'kiln/components/shell/toolbar'
import StackList from 'kiln/components/stack-list/index'
import type IndexController from 'kiln/controllers/index'
import type ShellService from 'kiln/services/shell'
import type StackListService from 'kiln/services/stack-list'

/** A page with no account has no toolbar. On a phone it needs the row with the drawer (FR-24). */
class PhoneBar extends Component {
  @service declare shell: ShellService

  <template>
    {{#if this.shell.phone}}
      <ShellToolbar>Kiln</ShellToolbar>
    {{/if}}
  </template>
}

/**
 * The Created list. With no account, the PWA shows its sign-in screen, and the desktop shows the
 * command of the gh sign-in (WI-1: FR-2 and FR-3). With no network, the PWA says so (FR-4). The check is live: a
 * refused refresh shows the sign-in at once.
 */
const IndexTemplate: TOC<{
  Args: { model: StackListService | null; controller: IndexController }
}> = <template>
  {{#unless @controller.host.ready}}
    <PhoneBar />
  {{/unless}}
  {{#if @controller.host.ready}}
    {{#if @model}}
      <StackList
        @state={{@model}}
        @view={{@controller.shown}}
        @onViewChange={{@controller.setView}}
      />
    {{/if}}
  {{else if @controller.offline}}
    <Offline />
  {{else if @controller.host.signIn}}
    <SignInScreen />
  {{else if @controller.host.platform}}
    <GhSignIn />
  {{else}}
    <section class='kiln-list'>
      <h1 class='kiln-title' data-test-kiln-title>Stacks</h1>
      <Empty class='kiln-empty' as |e|>
        <e.Header>
          <e.Title>Kiln has no account yet</e.Title>
          <e.Description>Sign in to see your stacks.</e.Description>
        </e.Header>
      </Empty>
    </section>
  {{/if}}
</template>

export default IndexTemplate
