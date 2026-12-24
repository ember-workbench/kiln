import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import { service } from '@ember/service'
import { on } from '@ember/modifier'
import { fn } from '@ember/helper'
import { LinkTo } from '@ember/routing'
import { Breadcrumb, Button } from '@ember-joinery/ember'
import InterviewChat from 'kiln/components/interviews/chat'
import { scriptless } from 'kiln/components/polish-report'
import { FeatureDrafts, FeatureSummary, StepButton, type Step, type Tab } from './page-parts.gts'
import ShellInspector from 'kiln/components/shell/inspector'
import ShellToolbar from 'kiln/components/shell/toolbar'
import { InterviewKind } from 'kiln/enums'
import type { default as InterviewsService, Feature } from 'kiln/services/interviews'

const NAMES = new Map<InterviewKind, string>([
  [InterviewKind.Idea, 'Idea'],
  [InterviewKind.Prd, 'PRD'],
  [InterviewKind.Adr, 'ADRs'],
])

/** The words of a tab: how many of its documents the user approved. */
function tabState(kind: InterviewKind, count: number, approved: number): string {
  if (count === 0) return 'Not started'
  if (approved < count) return 'Waits for you'
  return kind === InterviewKind.Adr ? `${approved} of ${count}` : 'Approved'
}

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
      const state = tabState(kind, documents.length, approved)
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
              <StepButton @step={{step}} @onOpen={{fn this.openStep step}} />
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
        <FeatureSummary @feature={{this.feature}} @documents={{this.documents}} />
      {{/if}}
    </div>
    <ShellInspector @label='The page so far' @width={{420}}>
      <FeatureDrafts
        @tabs={{this.tabs}}
        @tab={{this.tab.value}}
        @onPick={{this.pickTab}}
        @shown={{this.shown}}
      />
    </ShellInspector>
  </template>
}
