import type { TOC } from '@ember/component/template-only'
import { Alert, Empty, Icon } from '@ember-joinery/ember'
import { WifiOff } from 'lucide'
import RowsSkeleton from 'kiln/components/shell/rows-skeleton'

/** The notices over the issues: Linear, no network, and a refused edit. */
export const Notices: TOC<{
  Args: {
    linear: boolean
    offline: boolean
    offlineTitle: string
    offlineText: string
    error: string | null
  }
}> = <template>
  {{#if @linear}}
    <Alert class='kiln-issues-linear' data-test-kiln-issues-linear as |alert|>
      <alert.Title>Linear backs this team</alert.Title>
      <alert.Description>Kiln sends each edit to Linear first. The issues change when Linear has the
        edit.</alert.Description>
    </Alert>
  {{/if}}

  {{#if @offline}}
    <Alert class='kiln-issues-offline' data-test-kiln-issues-offline as |alert|>
      <Icon @icon={{WifiOff}} @size={{18}} />
      <alert.Title>{{@offlineTitle}}</alert.Title>
      <alert.Description>{{@offlineText}}</alert.Description>
    </Alert>
  {{/if}}

  {{#if @error}}
    <Alert @variant='destructive' class='kiln-error' as |alert|>
      <alert.Description data-test-kiln-issues-error>{{@error}}</alert.Description>
    </Alert>
  {{/if}}
</template>

/** The page with no team: it opens, the server does not answer, or the user is in no team. */
export const NoTeam: TOC<{ Args: { opening: Promise<void> | null; unreachable: boolean } }> =
  <template>
    {{#if @opening}}
      <RowsSkeleton @status='Kiln opens the issues of your team.' />
    {{else if @unreachable}}
      <Empty class='kiln-empty' data-test-kiln-issues-empty as |e|>
        <e.Header>
          <e.Title>The Kiln server does not answer</e.Title>
          <e.Description>Kiln cannot read your teams now. Open this page again to try again.</e.Description>
        </e.Header>
      </Empty>
    {{else}}
      <Empty class='kiln-empty' data-test-kiln-issues-empty as |e|>
        <e.Header>
          <e.Title>You are in no team</e.Title>
          <e.Description>The issues come from the team rooms of the Kiln server. Ask an owner to add
            your GitHub login to a team.</e.Description>
        </e.Header>
      </Empty>
    {{/if}}
  </template>
