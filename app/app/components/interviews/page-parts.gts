import type { TOC } from '@ember/component/template-only'
import { on } from '@ember/modifier'
import { LinkTo } from '@ember/routing'
import { Badge, Button, Item, ItemGroup, ToggleGroup } from '@ember-joinery/ember'
import type { InterviewKind } from 'kiln/enums'
import type { Feature, FeatureDocument } from 'kiln/services/interviews'

/** The state of a step of a feature. */
type StepState = 'done' | 'now' | 'later'

export interface Step {
  /** The kind of the interview of the step, or null for the Stack step. */
  kind: InterviewKind | null
  name: string
  number: number
  state: StepState
  /** False for a step with no interview yet. */
  open: boolean
  shown: boolean
}

export interface Tab {
  kind: InterviewKind
  name: string
  state: string
}

/** A document of a feature with its state: "Approved" or "Waits for you". */
interface DocumentRow {
  document: FeatureDocument
  state: string
}

const isDone = (step: Step): boolean => step.state === 'done'

/** A step of the feature: Idea, PRD, ADRs or Stack. */
export const StepButton: TOC<{ Args: { step: Step; onOpen: () => void } }> = <template>
  <Button
    @variant='ghost'
    class='kiln-feature-step'
    data-state={{@step.state}}
    aria-current={{if @step.shown 'step'}}
    disabled={{if @step.open false true}}
    data-test-kiln-feature-step
    {{on 'click' @onOpen}}
  >{{#if (isDone @step)}}<span
        class='kiln-feature-step-mark'
        aria-hidden='true'
      >✓</span>{{else}}<span class='kiln-feature-step-mark'>{{@step.number}}</span>{{/if}}
    {{@step.name}}
    <span class='kiln-feature-step-state'>({{@step.state}})</span></Button>
</template>

/** The Stack step: the documents and the interviews of the feature. */
export const FeatureSummary: TOC<{ Args: { feature: Feature; documents: DocumentRow[] } }> =
  <template>
    <section class='kiln-feature-summary' aria-labelledby='ft-h-docs'>
      <h1>{{@feature.text}}</h1>
      <p>The documents of the feature are in the repo. Open the stack of their pull request to
        review them.</p>
      <LinkTo @route='index' class='kiln-feature-stacks'>Open Stacks</LinkTo>
      <h2 id='ft-h-docs' class='kiln-interviews-eyebrow'>Documents</h2>
      {{! Joinery ItemGroup: a short list with no sort and no selection, so a Lattice grid adds
          nothing. }}
      <ItemGroup class='kiln-interviews-list'>
        {{#each @documents as |row|}}
          <Item role='listitem' data-test-kiln-feature-document as |i|>
            <i.Content>
              <i.Title><Badge @variant='outline'>{{row.document.kind.label}}</Badge>
                <span class='kiln-interview-folder'>{{row.document.path}}</span></i.Title>
            </i.Content>
            <i.Actions><Badge @variant='secondary'>{{row.state}}</Badge></i.Actions>
          </Item>
        {{/each}}
      </ItemGroup>
      <h2 class='kiln-interviews-eyebrow'>Sessions</h2>
      <ul class='kiln-feature-sessions'>
        {{#each @feature.sessions as |session|}}
          <li data-test-kiln-feature-session>{{session.kind.label}} interview</li>
        {{else}}
          <li class='kiln-muted'>The chats of this feature ended when Kiln closed.</li>
        {{/each}}
      </ul>
    </section>
  </template>

/** The documents of the feature in the inspector, a tab for each kind. */
export const FeatureDrafts: TOC<{
  Args: {
    tabs: Tab[]
    tab: string
    onPick: (value: string) => void
    shown: (DocumentRow & { doc: string })[]
  }
}> = <template>
  <div class='kiln-interview-draft' data-test-kiln-interview-draft>
    <ToggleGroup
      @type='single'
      @value={{@tab}}
      @onValueChange={{@onPick}}
      aria-label='Documents of the feature'
      class='kiln-feature-tabs'
      as |g|
    >
      {{#each @tabs as |tab|}}
        <g.Item @value={{tab.kind.value}} data-test-kiln-feature-tab>{{tab.name}}
          <span class='kiln-feature-tab-state'>{{tab.state}}</span></g.Item>
      {{/each}}
    </ToggleGroup>
    {{#each @shown as |row|}}
      <p class='kiln-interview-draft-head'>
        <span class='kiln-interview-folder' data-test-kiln-interview-draft-path>
          {{row.document.path}}</span>
        <Badge @variant='secondary'>{{row.state}}</Badge>
      </p>
      {{! No Joinery or Lattice part shows a document in a frame. An empty sandbox lets the
          page run no script, so the frame cannot size itself: the page scrolls inside it. }}
      <iframe
        class='kiln-interview-draft-frame'
        title={{row.document.path}}
        sandbox=''
        referrerpolicy='no-referrer'
        srcdoc={{row.doc}}
        data-test-kiln-interview-draft-frame
      ></iframe>
    {{else}}
      <p class='kiln-muted' data-test-kiln-interview-draft-note>Foreman has no page yet. The page
        shows here before Foreman writes it to the repo.</p>
    {{/each}}
  </div>
</template>
