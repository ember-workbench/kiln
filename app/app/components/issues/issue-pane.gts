import type { TOC } from '@ember/component/template-only'
import { on } from '@ember/modifier'
import { Empty } from '@ember-joinery/ember'
import type { IssueRow } from '@kiln/tracker-docs'
import ShellInspector from 'kiln/components/shell/inspector'
import IssuePanel from './panel.gts'

/** The inspector with no issue open. */
const NoIssue: TOC<{ Args: object }> = <template>
  <ShellInspector @label='Issue' @width={{360}}>
    <div class='kiln-inspector-body'>
      <Empty class='kiln-issue-empty' as |e|>
        <e.Header>
          <e.Title>Open an issue</e.Title>
          <e.Description>Select a row or a card to see its estimate, its stages and its history.</e.Description>
        </e.Header>
      </Empty>
    </div>
  </ShellInspector>
</template>

/** The inspector of the issues. A click or a change in it selects the issue that it shows. */
const IssuePane: TOC<{ Args: { row: IssueRow | null; now: number; onClaim: () => void } }> =
  <template>
    {{#if @row}}
      <ShellInspector
        @label='Issue {{@row.display}}'
        @width={{360}}
        {{on 'click' @onClaim}}
        {{on 'change' @onClaim}}
      >
        <IssuePanel @row={{@row}} @now={{@now}} />
      </ShellInspector>
    {{else}}
      <NoIssue />
    {{/if}}
  </template>

export default IssuePane
