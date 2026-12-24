import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import { service } from '@ember/service'
import { on } from '@ember/modifier'
import { fn } from '@ember/helper'
import { LinkTo } from '@ember/routing'
import { Badge, Breadcrumb, Button, Item, ItemGroup, ToggleGroup } from '@ember-joinery/ember'
import InterviewChat from 'kiln/components/interviews/chat'
import { scriptless } from 'kiln/components/polish-report'
import ShellInspector from 'kiln/components/shell/inspector'
import ShellToolbar from 'kiln/components/shell/toolbar'
import { InterviewKind } from 'kiln/enums'
import type { default as InterviewsService, Feature } from 'kiln/services/interviews'

/** The state of a step of a feature. */
type StepState = 'done' | 'now' | 'later'

interface Step {
  /** The kind of the interview of the step, or null for the Stack step. */
  kind: InterviewKind | null
  name: string
  number: number
  state: StepState
  /** False for a step with no interview yet. */
  open: boolean
  shown: boolean
}

interface Tab {
  kind: InterviewKind
  name: string
  state: string
}

const NAMES = new Map<InterviewKind, string>([
  [InterviewKind.Idea, 'Idea'],
  [InterviewKind.Prd, 'PRD'],
  [InterviewKind.Adr, 'ADRs'],
])

/**
 * The page of one feature (design A of the plan "Kiln, pared down"): the steps Idea, PRD, ADRs
 * and Stack, the interview of the open step, and the documents of the feature in the inspector.
 * A document is a page that Foreman asks to write, so the user reads it before the approval. An
 * agent wrote it, so it is untrusted HTML: Kiln shows it in a frame with an empty `sandbox`, with
 * no script.
 */
export default class InterviewPage extends Component<{ Args: { interview: Feature } }> {
  @service declare interviews: InterviewsService

  /**
   * The tab that the user chose, and its feature: another feature has its own tab. With none, the
   * tab follows the last document.
   */
  @tracked chosen: { feature: Feature; kind: InterviewKind } | null = null
  @tracked busy = false

  get feature(): Feature {
    return this.args.interview
  }

  get steps(): Step[] {
    const { feature } = this
    const steps: Step[] = InterviewKind.values.map((kind, index) => {
      const done = feature.done(kind)
      const started = feature.current === kind || feature.documentsOf(kind).length > 0
      return {
        kind,
        name: NAMES.get(kind) ?? kind.label,
        number: index + 1,
        state: done ? 'done' : started ? 'now' : 'later',
        open: feature.sessionOf(kind) !== null,
        shown: feature.step === kind,
      }
    })
    return [
      ...steps,
      {
        kind: null,
        name: 'Stack',
        number: steps.length + 1,
        state: feature.ready ? 'now' : 'later',
        open: feature.ready,
        shown: feature.step === null,
      },
    ]
  }

  /** The chat of the open step, or null at the Stack step. */
  get chat() {
    const { step } = this.feature
    return step === null ? null : (this.feature.sessionOf(step)?.chat ?? null)
  }

  get next(): string | null {
    const kind = this.feature.next
    return kind === null ? null : `Start the ${kind.label} interview`
  }

  get tabs(): Tab[] {
    return InterviewKind.values.map(kind => {
      const documents = this.feature.documentsOf(kind)
      const approved = documents.filter(document => document.approved).length
      const state =
        documents.length === 0
          ? 'Not started'
          : approved < documents.length
            ? 'Waits for you'
            : kind === InterviewKind.Adr
              ? `${approved} of ${documents.length}`
              : 'Approved'
      return { kind, name: NAMES.get(kind) ?? kind.label, state }
    })
  }

  get tab(): InterviewKind {
    const { feature, chosen } = this
    if (chosen?.feature === feature) return chosen.kind
    return feature.draft?.kind ?? feature.current
  }

  get shown() {
    return this.feature.documentsOf(this.tab).map(document => ({
      document,
      doc: scriptless(document.html),
      state: document.approved ? 'Approved' : 'Waits for you',
    }))
  }

  get documents() {
    return this.feature.documents.map(document => ({
      document,
      state: document.approved ? 'Approved' : 'Waits for you',
    }))
  }

  openStep = (step: Step): void => {
    this.feature.step = step.kind
  }

  pickTab = (value: string): void => {
    const kind = InterviewKind.valueFor(value)
    if (kind) this.chosen = { feature: this.feature, kind }
  }

  startNext = async (): Promise<void> => {
    this.busy = true
    this.chosen = null
    try {
      await this.interviews.continue(this.feature)
    } finally {
      this.busy = false
    }
  }

  <template>
    <div class='kiln-page kiln-interview-page' data-test-kiln-interview>
      <ShellToolbar>
        <:default><Breadcrumb class='kiln-crumbs' as |b|>
            <b.List>
              <b.Item><LinkTo @route='interviews'>Interviews</LinkTo></b.Item>
              <b.Separator>/</b.Separator>
              <b.Item><b.Page data-test-kiln-title>{{this.feature.text}}</b.Page></b.Item>
            </b.List>
          </Breadcrumb></:default>
      </ShellToolbar>

      <nav class='kiln-feature-steps' aria-label='Steps of the feature'>
        <ol>
          {{#each this.steps as |step|}}
            <li>
              <Button
                @variant='ghost'
                class='kiln-feature-step'
                data-state={{step.state}}
                aria-current={{if step.shown 'step'}}
                disabled={{if step.open false true}}
                data-test-kiln-feature-step
                {{on 'click' (fn this.openStep step)}}
              >{{#if (isDone step)}}<span
                    class='kiln-feature-step-mark'
                    aria-hidden='true'
                  >✓</span>{{else}}<span
                    class='kiln-feature-step-mark'
                  >{{step.number}}</span>{{/if}}
                {{step.name}}
                <span class='kiln-feature-step-state'>({{step.state}})</span></Button>
            </li>
          {{/each}}
        </ol>
        {{#if this.next}}
          <Button
            disabled={{this.busy}}
            data-test-kiln-feature-next
            {{on 'click' this.startNext}}
          >{{this.next}}</Button>
        {{/if}}
      </nav>

      {{#if this.chat}}
        <InterviewChat @session={{this.chat}} />
      {{else}}
        <section class='kiln-feature-summary' aria-labelledby='ft-h-docs'>
          <h1>{{this.feature.text}}</h1>
          <p>The documents of the feature are in the repo. Open the stack of their pull request to
            review them.</p>
          <LinkTo @route='index' class='kiln-feature-stacks'>Open Stacks</LinkTo>
          <h2 id='ft-h-docs' class='kiln-interviews-eyebrow'>Documents</h2>
          {{! Joinery ItemGroup: a short list with no sort and no selection, so a Lattice grid adds
          nothing. }}
          <ItemGroup class='kiln-interviews-list'>
            {{#each this.documents as |row|}}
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
            {{#each this.feature.sessions as |session|}}
              <li data-test-kiln-feature-session>{{session.kind.label}} interview</li>
            {{else}}
              <li class='kiln-muted'>The chats of this feature ended when Kiln closed.</li>
            {{/each}}
          </ul>
        </section>
      {{/if}}
    </div>
    <ShellInspector @label='The page so far' @width={{420}}>
      <div class='kiln-interview-draft' data-test-kiln-interview-draft>
        <ToggleGroup
          @type='single'
          @value={{this.tab.value}}
          @onValueChange={{this.pickTab}}
          aria-label='Documents of the feature'
          class='kiln-feature-tabs'
          as |g|
        >
          {{#each this.tabs as |tab|}}
            <g.Item @value={{tab.kind.value}} data-test-kiln-feature-tab>{{tab.name}}
              <span class='kiln-feature-tab-state'>{{tab.state}}</span></g.Item>
          {{/each}}
        </ToggleGroup>
        {{#each this.shown as |row|}}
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
          <p class='kiln-muted' data-test-kiln-interview-draft-note>Foreman has no page yet. The
            page shows here before Foreman writes it to the repo.</p>
        {{/each}}
      </div>
    </ShellInspector>
  </template>
}

const isDone = (step: Step): boolean => step.state === 'done'
