import Component from '@glimmer/component'
import { service } from '@ember/service'
import type HostService from 'kiln/services/host'

/**
 * A link that opens in a browser, or its text when this build does not open it: the desktop app
 * opens only links to github.com (NFR-1). The links dialog offers a copy of the address.
 */
export default class LinkOut extends Component<{
  Args: { url: string | null; text: string }
  Element: HTMLElement
}> {
  @service declare host: HostService

  get opens(): boolean {
    return this.host.opensUrl(this.args.url)
  }

  <template>
    {{#if this.opens}}
      <a href={{@url}} target='_blank' rel='noopener noreferrer' ...attributes>{{@text}}</a>
    {{else}}
      <span ...attributes>{{@text}}</span>
    {{/if}}
  </template>
}
