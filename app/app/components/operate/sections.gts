// The parts of Operate (Kiln Tracker FR-3, WI-6), as the Operate design board has them. Each one
// is a template of its arguments: `index.gts` reads the services.
import type { TOC } from '@ember/component/template-only'
import { Badge, Collapsible, Empty, ToggleGroup } from '@ember-joinery/ember'
import { LatticeGrid } from '@ember-lattice/ember'
import {
  FlagSourceKind,
  FlagStatus,
  type OperateAnswer,
  type OperateAuditEntry,
  type OperateFiled,
  type OperateFlag,
  type OperateSource,
} from '@kiln/flags/operate'
import { OperateState } from 'kiln/services/operate'
import { sourceWord, stateWord, whoGetsIt } from './text.ts'

export const flagId = (flag: OperateFlag) => `${flag.source}:${flag.key}`
const flagKey = (flag: OperateFlag) => flag.key
const toneOf = (flag: OperateFlag) => (FlagStatus.valueFor(flag.status) ?? FlagStatus.Off).tone
const eq = (a: unknown, b: unknown) => a === b
const isWaffleSource = (source: OperateSource) => source.kind === FlagSourceKind.Waffle.value

/** A source with its words. */
export interface SourceItem {
  source: OperateSource
  name: string
  level: string
  detail: string
}

/** An issue that Benchdog filed, with its words and its tone. */
export interface FiledItem {
  issue: OperateFiled
  meta: string
  tone: string
}

/** An entry of the audit log, with its words. */
export interface AuditItem {
  entry: OperateAuditEntry
  text: string
  when: string
}

/** The environments of Benchdog, in the toolbar. */
export const Environments: TOC<{
  Args: { answer: OperateAnswer; onPick: (value: string | string[]) => void }
}> = <template>
  <ToggleGroup
    @type='single'
    @value={{@answer.environment}}
    @onValueChange={{@onPick}}
    @size='sm'
    aria-label='Environment'
    class='kiln-segmented'
    as |g|
  >
    {{#each @answer.environments as |environment|}}
      <g.Item @value={{environment}}>{{environment}}</g.Item>
    {{/each}}
  </ToggleGroup>
</template>

/** What Operate does, and the sources that Kiln only reads. */
export const Lead: TOC<{ Args: { readOnlyNames: string } }> = <template>
  <p class='kiln-operate-lead'>
    Benchdog holds a flag for each risky step of a plan. Kiln can step, halt and start a Benchdog
    rollout again.
    {{#if @readOnlyNames}}
      Kiln also reads the flags of
      {{@readOnlyNames}}, but it cannot change them.
    {{/if}}
  </p>
</template>

/** The cell "Flag": the key on one line. A click on the row selects it, and the row is tinted. */
const FlagCell: TOC<{ Args: { flag: OperateFlag; selected: boolean } }> = <template>
  <span
    class='kiln-operate-key'
    data-selected={{if @selected 'true' 'false'}}
    data-test-kiln-operate-flag-key
  >{{@flag.key}}</span>
</template>

/** The flags of each source, one clean line for each flag. */
export const FlagsGrid: TOC<{
  Args: {
    flags: readonly OperateFlag[]
    selectedId: string | null
    onActivate: (cell: { row: { original: unknown } }) => void
  }
}> = <template>
  <LatticeGrid
    @data={{@flags}}
    @getRowId={{flagId}}
    @label='The flags'
    @rowHeight={{44}}
    @onCellActivate={{@onActivate}}
    as |g|
  >
    <g.Column @id='flag' @label='Flag' @size={{240}} @flex={{1}} @value={{flagKey}}>
      <:cell as |c|><FlagCell
          @flag={{c.data}}
          @selected={{eq (flagId c.data) @selectedId}}
        /></:cell>
    </g.Column>
    <g.Column @id='source' @label='Source' @size={{200}} @flex={{1}} @value={{sourceWord}} />
    <g.Column @id='who' @label='Who gets it' @size={{200}} @flex={{1}} @value={{whoGetsIt}} />
    <g.Column @id='state' @label='State' @size={{140}} @value={{stateWord}}>
      <:cell as |c|>
        <Badge @variant='outline' class='kiln-tone' data-tone={{toneOf c.data}}>{{stateWord
            c.data
          }}</Badge>
      </:cell>
    </g.Column>
  </LatticeGrid>
</template>

const FiledIssue: TOC<{ Args: { item: FiledItem } }> = <template>
  <li data-test-kiln-operate-filed data-tone={{@item.tone}}>
    <span class='kiln-operate-key'>{{@item.issue.key}}</span>
    <span class='kiln-operate-filed-text'>
      <span class='kiln-operate-filed-title'>{{@item.issue.title}}</span>
      <span class='kiln-muted kiln-operate-small'>{{@item.meta}}</span>
    </span>
    <Badge
      @variant='outline'
      class='kiln-tone'
      data-tone={{@item.tone}}
    >{{@item.issue.state}}</Badge>
  </li>
</template>

/** The issues that Benchdog filed in the team OPS (FR-19). */
export const FiledIssues: TOC<{ Args: { filed: FiledItem[] } }> = <template>
  <section class='kiln-operate-more' aria-labelledby='kiln-operate-filed-title'>
    <h2 id='kiln-operate-filed-title' class='kiln-inspector-title'>Issues that Benchdog filed</h2>
    <p class='kiln-muted' data-test-kiln-operate-filed-count>{{@filed.length}} open</p>
    {{#if @filed.length}}
      <ul class='kiln-operate-filed' aria-label='Issues that Benchdog filed'>
        {{#each @filed as |item|}}
          <FiledIssue @item={{item}} />
        {{/each}}
      </ul>
    {{else}}
      <p class='kiln-muted' data-test-kiln-operate-filed-none>
        No open issue. Kiln files an issue in the team OPS for each halted rollout and each stale
        flag.
      </p>
    {{/if}}
  </section>
</template>

const AuditEntry: TOC<{ Args: { item: AuditItem } }> = <template>
  <li data-test-kiln-operate-audit>
    <Badge @variant='secondary' class='kiln-operate-action-name'>{{@item.entry.action}}</Badge>
    <span class='kiln-operate-audit-text'>{{@item.text}}</span>
    <span class='kiln-muted kiln-operate-small'>{{@item.entry.actor}}
      ·
      {{@item.when}}</span>
  </li>
</template>

/** The last entries of the audit log of Benchdog. */
export const AuditLog: TOC<{ Args: { entries: AuditItem[] } }> = <template>
  <section class='kiln-operate-more' aria-labelledby='kiln-operate-audit-title'>
    <h2 id='kiln-operate-audit-title' class='kiln-inspector-title'>Audit log</h2>
    {{#if @entries.length}}
      <ul class='kiln-operate-audit'>
        {{#each @entries as |item|}}
          <AuditEntry @item={{item}} />
        {{/each}}
      </ul>
    {{else}}
      <p class='kiln-muted'>No entry in this environment.</p>
    {{/if}}
    <p class='kiln-muted kiln-operate-small'>
      Each entry is in the hash chain of Benchdog, so nobody can change an old entry. The sink posts
      each entry to
      <code>/hooks/benchdog</code>
      with
      <code>x-benchdog-signature</code>.
    </p>
  </section>
</template>

/** The name, the state and the level of a source, and its line. */
const SourceHead: TOC<{ Args: { item: SourceItem } }> = <template>
  <span class='kiln-operate-source-name'>{{@item.name}}</span>
  <Badge
    @variant='outline'
    class='kiln-tone'
    data-tone={{if @item.source.connected 'ok' 'fail'}}
  >{{if @item.source.connected 'Connected' 'Not connected'}}</Badge>
  <Badge @variant='secondary'>{{@item.level}}</Badge>
  <span class='kiln-muted kiln-operate-source-detail'>{{@item.detail}}</span>
</template>

/** Waffle opens to the two ways to connect it. */
const WaffleSource: TOC<{ Args: { item: SourceItem } }> = <template>
  <Collapsible as |w|>
    <w.Trigger class='kiln-operate-source-head'>
      <SourceHead @item={{@item}} />
    </w.Trigger>
    <w.Content class='kiln-operate-ways'>
      <span class='kiln-label'>TWO WAYS TO CONNECT WAFFLE</span>
      <p><strong>1. SQL, with a read-only role.</strong>
        Give Kiln a database role that can only read
        <code>waffle_flag</code>,
        <code>waffle_switch</code>
        and
        <code>waffle_sample</code>.</p>
      <p><strong>2. The Kiln JSON view, with a token.</strong>
        Add the view to the Django URLs. Kiln sends the token in each request.</p>
    </w.Content>
  </Collapsible>
</template>

/** The read-only providers that the server does not have yet. */
const Providers: TOC<{ Args: { names: string[] } }> = <template>
  <span class='kiln-label'>CONNECT A PROVIDER</span>
  <ul class='kiln-operate-providers' aria-label='Providers that Kiln can read'>
    {{#each @names as |name|}}
      <li><Badge @variant='outline'>{{name}}</Badge></li>
    {{/each}}
  </ul>
  <p class='kiln-muted kiln-operate-small'>
    These providers are read only. Kiln shows each flag and its steps. It adds Live after 24 hours
    at 100%. It reports no halts. Set the keys of a provider on the Kiln server to connect it.
  </p>
</template>

/** The flag sources of the server, and the providers that it can read too. */
export const FlagSources: TOC<{ Args: { sources: SourceItem[]; providers: string[] } }> = <template>
  <section class='kiln-operate-more' aria-labelledby='kiln-operate-sources-title'>
    <h2 id='kiln-operate-sources-title' class='kiln-inspector-title'>Flag sources</h2>
    <p class='kiln-muted'>Kiln reads flags at three levels. A flag that gives each actor the same
      value for 30 days is stale.</p>
    <ul class='kiln-operate-sources'>
      {{#each @sources as |item|}}
        <li class='kiln-operate-source-row' data-test-kiln-operate-flag-source>
          {{#if (isWaffleSource item.source)}}
            <WaffleSource @item={{item}} />
          {{else}}
            <div class='kiln-operate-source-head'><SourceHead @item={{item}} /></div>
          {{/if}}
        </li>
      {{/each}}
    </ul>
    {{#if @providers.length}}
      <Providers @names={{@providers}} />
    {{/if}}
  </section>
</template>

/** The title and the text of Operate with no flag, for each state that has none. */
const EMPTY = new Map<OperateState, { title: string; text: string }>([
  [
    OperateState.OwnersOnly,
    {
      title: 'Owners only',
      text: 'Operate shows the flags of Kiln to its owners. Ask an owner to add your GitHub login.',
    },
  ],
  [
    OperateState.NoServer,
    {
      title: 'Kiln has no server',
      text: 'Operate reads the flags from the Kiln server. This build has no Kiln server.',
    },
  ],
  [
    OperateState.Failed,
    { title: 'The Kiln server did not answer', text: 'Open Operate again later.' },
  ],
])
export const emptyOf = (state: OperateState) => EMPTY.get(state)

export const OperateEmpty: TOC<{ Args: { state: OperateState } }> = <template>
  {{#let (emptyOf @state) as |empty|}}
    <Empty class='kiln-empty' data-test-kiln-operate-empty as |e|>
      <e.Header>
        <e.Title>{{empty.title}}</e.Title>
        <e.Description>{{empty.text}}</e.Description>
      </e.Header>
    </Empty>
  {{/let}}
</template>
