import type { TOC } from '@ember/component/template-only'
import { AppShell, TitleBar, Toaster } from '@ember-joinery/ember'
import AccountMenu from 'kiln/components/account-menu'
import AccountSwitch from 'kiln/components/account-switch'
import BarSearch from 'kiln/components/bar-search'
import DemoNotice from 'kiln/components/demo-notice'
import KilnNav from 'kiln/components/kiln-nav'
import RepoPicker from 'kiln/components/repo-picker'
import UpdatePrompt from 'kiln/components/update-prompt'
import WorkbenchFooter from 'kiln/components/lazy-footer'
import type ApplicationController from 'kiln/controllers/application'

// The Kiln gem of Ember Workbench (FR-20). It is in icons/, so the shell of the PWA keeps it offline.
// The base of Vite, not rootURL: the demo build has the base './' and the rootURL '/'.
const GEM = `${import.meta.env.BASE_URL}icons/kiln-gem.svg`

// The frame of Kiln: the Joinery AppShell, with a skip link to the content. The desktop window
// has no native title bar, so its header is a Joinery TitleBar: a drag region with room for the
// window controls (WI-1, NFR-1). The PWA has a plain bar. Both are the dark Workbench bar with the
// Kiln gem (FR-20). The Workbench footer is the last row of the shell in the PWA (FR-21). The desktop
// has no footer: its policy blocks the footer images from joegaudet.com, and its window blocks the links.
const ApplicationTemplate: TOC<{ Args: { controller: ApplicationController } }> = <template>
  <AppShell class='kiln-shell' data-test-kiln-shell as |shell|>
    {{#if @controller.host.titleBarControls}}
      {{! The TitleBar is the banner, so the region of the shell is a plain div. }}
      <shell.Header @as='div' @material={{false}} @scrollEdge='none' class='kiln-bar-frame'>
        <TitleBar
          @name='kiln'
          @controls={{@controller.host.titleBarControls}}
          class='kiln-title-bar'
          data-test-kiln-bar
          as |bar|
        >
          <bar.Leading>
            <span class='kiln-brand'><img
                class='kiln-gem'
                src={{GEM}}
                alt=''
                width='28'
                height='28'
                data-test-kiln-gem
              /><span data-test-kiln-brand>Kiln</span></span>
            <KilnNav />
          </bar.Leading>
          <bar.Trailing data-no-drag>
            {{#if @controller.host.ready}}
              <RepoPicker />
              <BarSearch />
            {{/if}}
            <AccountSwitch />
            <AccountMenu />
          </bar.Trailing>
        </TitleBar>
      </shell.Header>
    {{else}}
      <shell.Header class='kiln-bar' data-test-kiln-bar>
        <span class='kiln-brand'><img
            class='kiln-gem'
            src={{GEM}}
            alt=''
            width='28'
            height='28'
            data-test-kiln-gem
          /><span data-test-kiln-brand>Kiln</span></span>
        <KilnNav />
        {{! The tools of board Bar: the repo, the search and the account, at the end of the bar. }}
        {{#if @controller.host.ready}}
          <span class='kiln-bar-tools'>
            <RepoPicker />
            <BarSearch />
            <AccountSwitch />
            <AccountMenu />
          </span>
        {{else}}
          <AccountSwitch />
          <AccountMenu />
        {{/if}}
      </shell.Header>
    {{/if}}
    <shell.Main class='kiln-main'>
      <DemoNotice />
      <UpdatePrompt />
      {{outlet}}
    </shell.Main>
    {{#unless @controller.host.platform}}
      <WorkbenchFooter />
    {{/unless}}
  </AppShell>
  {{! The toasts of the app, for example "Copied" after "Run a round" (FR-27). }}
  <Toaster />
</template>

export default ApplicationTemplate
