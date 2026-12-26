import type { TOC } from '@ember/component/template-only'
import Component from '@glimmer/component'
import { service } from '@ember/service'
import { LinkTo } from '@ember/routing'
import { Tab } from 'kiln/enums'
import { prModels } from 'kiln/components/stack-list/text'
import { TimelineKind, ago, type PrFrame, type TimelineItem } from '@kiln/pr'
import type ClockService from 'kiln/services/clock'
import { safeHtmlOf } from 'kiln/modifiers/safe-html'

/** The text after the name of the person, as one sentence: "joegaudet restacked onto #224". */
const lineOf = (item: TimelineItem): string =>
  item.text.charAt(0).toLowerCase() + item.text.slice(1)
const isCommit = (item: TimelineItem) => item.kind === TimelineKind.Commit
const isCheck = (item: TimelineItem) => item.kind === TimelineKind.Check
const checksOf = (frame: PrFrame) => prModels(frame.pr, Tab.Checks)

const actorOf = (item: TimelineItem) => item.actor ?? 'ghost'

/** An event of the timeline: a commit, a failed check, or the words of a person. */
const TimelineRow: TOC<{
  Args: { item: TimelineItem; ago: string; checks: ReturnType<typeof prModels> }
}> = <template>
  <li class='kiln-timeline-item' data-kind={{@item.kind.value}} data-test-kiln-timeline-item>
    <p class='kiln-timeline-line'>
      {{#if (isCheck @item)}}
        {{! Board Main: "✕ test (chrome) failed on 2290000 6 h ago · See the log". }}
        <span data-test-kiln-timeline-line><span class='kiln-timeline-fail'><span
              aria-hidden='true'
            >✕</span>
            {{@item.text}}</span>
          failed on
          <code>{{@item.short}}</code></span>
      {{else}}
        <span data-test-kiln-timeline-line><b>{{actorOf @item}}</b>
          {{#if (isCommit @item)}}pushed
            <code>{{@item.short}}</code>
            {{@item.text}}{{else}}{{lineOf @item}}{{/if}}</span>
      {{/if}}
      <time class='kiln-muted' datetime={{@item.at}} data-test-kiln-timeline-time>{{@ago}}</time>
      {{#if (isCheck @item)}}
        <span aria-hidden='true'>·</span>
        <LinkTo @route='pr' @models={{@checks}} class='kiln-timeline-log'>See the log</LinkTo>
      {{/if}}
    </p>
    {{#if @item.html}}
      <div
        class='kiln-prose kiln-timeline-body'
        data-test-kiln-timeline-body
        data-test-kiln-html
        {{safeHtmlOf @item.html}}
      ></div>
    {{/if}}
  </li>
</template>

/**
 * The Conversation tab (FR-10): the description and the timeline. The labels and the assignees
 * are in the Details tab of the inspector (board Main).
 * The description and the bodies are GitHub HTML, so they go through the filter of `safeHtml`.
 */
export default class Conversation extends Component<{
  Args: { frame: PrFrame; phone?: boolean }
}> {
  @service declare clock: ClockService

  /** The time of the page when the tab renders. A refresh of the frame renders it again. */
  get now(): number {
    return this.clock.clock.now()
  }

  agoOf = (iso: string): string => ago(iso, this.now)

  /** The time of a row. On a phone it is at the end of the line, so it is short: "1 d" (FR-24). */
  timeOf = (iso: string): string =>
    this.args.phone ? this.agoOf(iso).replace(/ ago$/, '') : this.agoOf(iso)

  <template>
    <div class='kiln-conversation' data-test-kiln-conversation>
      <div class='kiln-conversation-main'>
        <section class='kiln-box' aria-labelledby='kiln-description-title'>
          <header class='kiln-box-head'>
            <h2 id='kiln-description-title' class='kiln-box-title'>Description</h2>
            <span class='kiln-muted'>{{@frame.pr.author}}
              opened it
              <time datetime={{@frame.createdAt}}>{{this.agoOf @frame.createdAt}}</time></span>
          </header>
          {{#if @frame.bodyHtml}}
            <div
              class='kiln-prose'
              data-test-kiln-pr-description
              data-test-kiln-html
              {{safeHtmlOf @frame.bodyHtml}}
            ></div>
          {{else}}
            <p class='kiln-muted' data-test-kiln-pr-description>No description.</p>
          {{/if}}
        </section>
        <h2 class='kiln-section-title'>Timeline</h2>
        <ol class='kiln-timeline'>
          {{#each @frame.timeline as |item|}}
            <TimelineRow @item={{item}} @ago={{this.timeOf item.at}} @checks={{checksOf @frame}} />
          {{/each}}
        </ol>
      </div>
    </div>
  </template>
}
