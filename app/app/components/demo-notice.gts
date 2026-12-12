import Component from '@glimmer/component'
import { service } from '@ember/service'
import { Alert, Button } from '@ember-joinery/ember'
import type HostService from 'kiln/services/host'

/**
 * The notice of the demo of the site (`/kiln/demo/`): the page shows recorded data, and Open Kiln
 * goes to the app, where the user signs in. The app has no notice.
 */
export default class DemoNotice extends Component {
  @service declare host: HostService

  <template>
    {{#if this.host.demo}}
      <Alert role='status' class='kiln-demo' data-test-kiln-demo as |alert|>
        {{! The title and the text in one box: the links go beside it, or under it when the
          notice is narrow. }}
        <div class='kiln-demo-text'>
          <alert.Title data-test-kiln-demo-title>This is a demo of Kiln</alert.Title>
          <alert.Description data-test-kiln-demo-description>
            It shows the recorded pull requests of one stack, and a plan with sample estimates. It
            does not call GitHub.
          </alert.Description>
        </div>
        <alert.Action>
          <div class='kiln-demo-links'>
            <Button @as='a' @variant='outline' @size='sm' href={{this.host.demo.siteUrl}}>
              About Kiln
            </Button>
            <Button @as='a' @size='sm' href={{this.host.demo.appUrl}}>Open Kiln</Button>
          </div>
        </alert.Action>
      </Alert>
    {{/if}}
  </template>
}
