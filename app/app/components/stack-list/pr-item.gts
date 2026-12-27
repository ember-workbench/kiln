import type { TOC } from '@ember/component/template-only'
import { LinkTo } from '@ember/routing'
import { GroupKind, type Group, type Member } from '@kiln/stacks'
import CardHead from './card-head.gts'
import LadderStrip from './ladder-strip.gts'
import LinksChips from './links-chips.gts'
import Signal from './signal.gts'
import type { LaneNode } from './lane.ts'
import { positionOf, prModels } from './text.ts'

/** A single pull request has no position. */
const inStack = (group: Group) => group.kind !== GroupKind.Single

const PrCard: TOC<{ Args: { member: Member; group: Group; compact?: boolean | undefined } }> =
  <template>
    <article class='kiln-pr-card'>
      <div class='kiln-pr-head-row'>
        <h3 class='kiln-pr-heading-text'>
          <LinkTo
            @route='pr'
            @models={{prModels @member.pr}}
            class='kiln-pr-title'
            data-test-kiln-pr-title
          >{{@member.pr.title}}
            <span
              class='kiln-pr-number'
              data-test-kiln-pr-number
            >#{{@member.pr.number}}</span></LinkTo>
        </h3>
        {{! A lane row of the Graph keeps the four signals; a card has the header of board Main. }}
        {{#if @compact}}
          <span class='kiln-signals'>
            <Signal @member={{@member}} @kind='review' />
            <Signal @member={{@member}} @kind='checks' />
            <Signal @member={{@member}} @kind='restack' />
            <Signal @member={{@member}} @kind='state' />
          </span>
        {{else}}
          <CardHead @member={{@member}} />
        {{/if}}
      </div>
      <div class='kiln-pr-meta' data-test-kiln-pr-meta>
        {{! Board Graph A: a lane row writes the branch and the link words, as the Tree does. }}
        {{#if @compact}}
          <code class='kiln-lane-branch'>{{@member.pr.head}}</code><LinksChips
            @member={{@member}}
            @group={{@group}}
            @inGrid={{true}}
          />
        {{else}}
          <LinksChips @member={{@member}} @group={{@group}} />
        {{/if}}
      </div>
      {{! A lane row of the Graph is 56 px: it has no room for the ladder. }}
      {{#unless @compact}}
        <LadderStrip @member={{@member}} />
      {{/unless}}
    </article>
  </template>

/**
 * One pull request of a group, as a card of the design canvas: the position on the rail, the
 * title and number, the header of board Main (the four signals in a Graph lane), the link chips (FR-7) with the
 * requirements that the work items cover, and the polish ladder (FR-14, FR-15). The title opens
 * the PR frame (FR-9).
 * The rail marker is a plain span: the Joinery Badge is a chip, and the board draws a box.
 */
const PrItem: TOC<{
  Args: { member: Member; group: Group; compact?: boolean; current?: boolean; node?: LaneNode }
  Element: HTMLLIElement
}> = <template>
  <li
    class='kiln-pr {{unless (inStack @group) "kiln-pr-single"}}'
    data-green={{if @member.green 'true'}}
    data-test-kiln-pr
    ...attributes
  >
    {{! A row of a Graph lane draws its part of the lane: the line and the node (board Graph A). }}
    {{#if @node}}
      <span
        class='kiln-lane-mark'
        data-node={{@node.value}}
        aria-hidden='true'
        data-test-kiln-lane-node
      ></span>
    {{/if}}
    {{#if (inStack @group)}}
      {{! The stack page marks the pull request to review next in amber (board Main). }}
      <span class='kiln-pos' data-current={{if @current 'true'}} data-test-kiln-pos>{{positionOf
          @member
          @group
        }}</span>
    {{/if}}
    <PrCard @member={{@member}} @group={{@group}} @compact={{@compact}} />
  </li>
</template>

export default PrItem
