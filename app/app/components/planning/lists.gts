// The lists of the Planning page (Kiln Tracker WI-22, FR-23): Triage and the inbox.
import type { TOC } from '@ember/component/template-only'
import { on } from '@ember/modifier'
import { htmlSafe, type SafeString } from '@ember/template'
import { Badge, Button, Card } from '@ember-joinery/ember'
import { LatticeList } from '@ember-lattice/ember'
import type { IssueRow } from '@kiln/tracker-docs'

const ROW_HEIGHT = 48
const idOf = (item: { id: string }) => item.id
const eq = (a: unknown, b: unknown) => a === b
const listStyle = (count: number): SafeString =>
  htmlSafe(`block-size: ${Math.min(count, 10) * ROW_HEIGHT}px`)

/** A list item of the inbox: a move of another actor on an issue that the person follows. */
export interface InboxRow {
  id: string
  issue: string
  display: string
  title: string
  text: string
  unread: boolean
}

/** The issues that wait in triage. */
export const TriageList: TOC<{
  Args: {
    rows: IssueRow[]
    selection: ReadonlySet<string>
    onSelect: (selection: Set<string>) => void
  }
}> = <template>
  <Card class='kiln-issues-group' as |c|>
    <c.Header>
      <h2 class='kiln-issues-h2'>Triage
        <span class='kiln-muted'>Accept, decline or mark a duplicate.</span></h2>
    </c.Header>
    {{#if @rows.length}}
      <div class='kiln-issues-list' style={{listStyle @rows.length}}>
        <LatticeList
          @items={{@rows}}
          @label='Triage'
          @role='listbox'
          @getItemId={{idOf}}
          @estimateSize={{48}}
          @selection={{@selection}}
          @onSelectionChange={{@onSelect}}
          as |row|
        >
          <div class='kiln-issue-row' data-test-kiln-triage-issue data-test-kiln-planning-issue>
            <span class='kiln-issue-key'>{{row.display}}</span>
            <span class='kiln-issue-title'>{{row.title}}</span>
          </div>
        </LatticeList>
      </div>
    {{else}}
      <c.Content><p class='kiln-muted'>No issue waits in triage.</p></c.Content>
    {{/if}}
  </Card>
</template>

/** The moves on the issues that the person follows. */
export const InboxList: TOC<{
  Args: {
    rows: InboxRow[]
    unread: number
    onSelect: (selection: Set<string>) => void
    onRead: () => void
  }
}> = <template>
  <Card class='kiln-issues-group' as |c|>
    <c.Header class='kiln-planning-inbox-head'>
      <h2 class='kiln-issues-h2'>Inbox
        <span class='kiln-muted'>The moves on the issues that you follow.</span></h2>
      <Button @variant='outline' @size='sm' disabled={{eq @unread 0}} {{on 'click' @onRead}}>Mark
        all as read</Button>
    </c.Header>
    {{#if @rows.length}}
      <div class='kiln-issues-list' style={{listStyle @rows.length}}>
        <LatticeList
          @items={{@rows}}
          @label='Inbox'
          @role='listbox'
          @getItemId={{idOf}}
          @estimateSize={{48}}
          @onSelectionChange={{@onSelect}}
          as |item|
        >
          <div class='kiln-issue-row' data-test-kiln-inbox-item data-test-kiln-planning-issue>
            {{#if item.unread}}<Badge>Unread</Badge>{{/if}}
            <span class='kiln-issue-key'>{{item.display}}</span>
            <span class='kiln-issue-title'>{{item.title}}</span>
            <span class='kiln-muted'>{{item.text}}</span>
          </div>
        </LatticeList>
      </div>
    {{else}}
      <c.Content><p class='kiln-muted'>Nothing new on the issues that you follow.</p></c.Content>
    {{/if}}
  </Card>
</template>
